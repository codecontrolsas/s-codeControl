'use server';
import { prisma } from '@/shared/lib/prisma';
import { auth } from '@/auth';
import { cookies } from 'next/headers';
import { createHash, randomBytes } from 'crypto';
import { sendEmail } from '@/shared/actions/email';

export interface CompanyUserByCuil {
  company_id: string;
  confirmed_at: string;
  email: string;
  employee_created_at: string;
  employee_cuil: string;
  employee_id: string;
  first_name: string;
  last_name: string;
  last_sign_in_at: string;
  phone: string;
  raw_user_meta_data: Record<string, unknown>;
  user_created_at: string;
  user_cuil: string;
  user_id: string;
  user_updated_at: string;
}

type PortalRow = Omit<
  CompanyUserByCuil,
  'confirmed_at' | 'last_sign_in_at' | 'user_created_at' | 'user_updated_at' | 'employee_created_at'
> & {
  confirmed_at: Date | null;
  last_sign_in_at: Date | null;
  user_created_at: Date | null;
  user_updated_at: Date | null;
  employee_created_at: Date | null;
};

const iso = (value: Date | null) => (value ? value.toISOString() : '');

/** Usuarios del portal cuyo CUIL coincide con el de un empleado de la empresa actual. */
export const getPendingRequests = async (): Promise<CompanyUserByCuil[]> => {
  const cookiesStore = await cookies();
  const company_id = cookiesStore.get('actualComp')?.value;
  if (!company_id) return [];

  try {
    const rows = await prisma.$queryRaw<PortalRow[]>`
      SELECT
        p.id AS user_id,
        p.email,
        p.phone,
        p.email_verified_at AS confirmed_at,
        p.last_sign_in_at,
        p.created_at AS user_created_at,
        p.created_at AS user_updated_at,
        p.cuil AS user_cuil,
        e.id AS employee_id,
        e.cuil AS employee_cuil,
        e.company_id,
        e.firstname AS first_name,
        e.lastname AS last_name,
        e.created_at AS employee_created_at,
        p.metadata AS raw_user_meta_data
      FROM public.profile p
      JOIN public.employees e ON REPLACE(p.cuil, '-', '') = REPLACE(e.cuil, '-', '')
      WHERE p.cuil IS NOT NULL
        AND e.company_id = ${company_id}::uuid
    `;
    return rows.map((row) => ({
      ...row,
      confirmed_at: iso(row.confirmed_at),
      last_sign_in_at: iso(row.last_sign_in_at),
      user_created_at: iso(row.user_created_at),
      user_updated_at: iso(row.user_updated_at),
      employee_created_at: iso(row.employee_created_at),
    }));
  } catch (error) {
    console.error('Error fetching company users:', error);
    return [];
  }
};

async function setPortalVerified(userId: string, verified: boolean) {
  const session = await auth();
  if (!session?.user?.profileId) throw new Error('No autorizado');

  await prisma.$executeRaw`
    UPDATE public.profile
    SET metadata = metadata || ${JSON.stringify({ verified })}::jsonb
    WHERE id = ${userId}::uuid
  `;
  return { user: { id: userId } };
}

export const approveUserRequest = async (userId: string) => setPortalVerified(userId, true);

export const removeUserAccess = async (userId: string) => setPortalVerified(userId, false);

// Blanqueo de contraseña del portal (924). Usa el mismo mecanismo que la
// recuperación del propio portal (`auth_tokens`, tipo password_reset): el token
// se genera acá y el empleado elige la contraseña nueva en el portal.
const PORTAL_RESET_TTL_MS = 60 * 60 * 1000; // 1 hora
const PORTAL_RESET_COOLDOWN_MS = 60 * 1000; // un mail por minuto como máximo
const DEFAULT_PORTAL_URL = 'https://portal.codecontrol.com.ar';

const hashResetToken = (token: string) => createHash('sha256').update(token).digest('hex');
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * Envía al empleado el link para elegir una contraseña nueva del portal.
 * Solo para usuarios del portal que son empleados de la empresa actual.
 */
export async function sendPortalPasswordReset(userId: string): Promise<{ ok: boolean; error?: string; email?: string }> {
  const session = await auth();
  if (!session?.user?.profileId) return { ok: false, error: 'No autorizado' };

  const cookiesStore = await cookies();
  const companyId = cookiesStore.get('actualComp')?.value;
  if (!companyId) return { ok: false, error: 'No hay una empresa seleccionada' };

  const rows = await prisma.$queryRaw<{ id: string; email: string | null; fullname: string | null }[]>`
    SELECT p.id, p.email, p.fullname
    FROM public.profile p
    WHERE p.id = ${userId}::uuid
      AND p.cuil IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.employees e
        WHERE REPLACE(e.cuil, '-', '') = REPLACE(p.cuil, '-', '')
          AND e.company_id = ${companyId}::uuid
      )
    LIMIT 1
  `;
  const profile = rows[0];
  if (!profile) return { ok: false, error: 'El usuario no pertenece a esta empresa' };
  if (!profile.email) return { ok: false, error: 'El usuario no tiene un email cargado' };

  const recent = await prisma.auth_tokens.findFirst({
    where: {
      profile_id: profile.id,
      type: 'password_reset',
      created_at: { gt: new Date(Date.now() - PORTAL_RESET_COOLDOWN_MS) },
    },
    select: { id: true },
  });
  if (recent) return { ok: false, error: 'Ya se envió un correo hace menos de un minuto. Esperá y probá de nuevo.' };

  const token = randomBytes(32).toString('hex');
  await prisma.$transaction([
    prisma.auth_tokens.deleteMany({ where: { profile_id: profile.id, type: 'password_reset' } }),
    prisma.auth_tokens.create({
      data: {
        profile_id: profile.id,
        type: 'password_reset',
        token_hash: hashResetToken(token),
        expires_at: new Date(Date.now() + PORTAL_RESET_TTL_MS),
      },
    }),
  ]);

  const baseUrl = (process.env.PORTAL_URL || DEFAULT_PORTAL_URL).replace(/\/$/, '');
  const link = `${baseUrl}/reset-password?token=${token}`;
  const name = profile.fullname?.trim();
  const sent = await sendEmail({
    to: profile.email,
    subject: 'Elegí una contraseña nueva para el portal de empleados',
    text: `Hola${name ? ` ${name}` : ''}:\n\nTu empresa te envió un link para elegir una contraseña nueva del portal de empleados (vale 1 hora):\n${link}\n\nSi no lo esperabas, consultá con tu empresa.`,
    html: `<p>Hola${name ? ` ${escapeHtml(name)}` : ''}:</p>
<p>Tu empresa te envió un link para elegir una contraseña nueva del portal de empleados (vale 1 hora):</p>
<p><a href="${link}">Elegir una contraseña nueva</a></p>
<p>Si no lo esperabas, consultá con tu empresa.</p>`,
  });
  if (!sent.success) {
    await prisma.auth_tokens.deleteMany({ where: { profile_id: profile.id, type: 'password_reset' } });
    return { ok: false, error: 'No se pudo enviar el correo. Probá de nuevo en unos minutos.' };
  }
  return { ok: true, email: profile.email };
}
