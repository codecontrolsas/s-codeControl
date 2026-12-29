import 'server-only';

import { cache } from 'react';
import { can } from '@/shared/lib/permissions';
import { prisma } from '@/shared/lib/prisma';
import { getSession } from '@/shared/lib/session';
import { companyUsesKeys } from '../key-deliveries';

export interface KeysAccess {
  companyId: string;
  userId: string;
  /** Cargar, imprimir, ver el PIN y la constancia. Sin esto solo se ven las fechas. */
  canEdit: boolean;
}

/** Permisos del usuario sobre las llaves en la empresa activa, o null si no corresponde mostrarlas. */
export const getKeysAccess = cache(async (): Promise<KeysAccess | null> => {
  const session = await getSession();
  if (!session.user || !session.company) return null;

  const [company, canView, canEdit] = await Promise.all([
    prisma.company.findUnique({ where: { id: session.company.id }, select: { company_cuit: true } }),
    can('empleados.view'),
    can('empleados.update'),
  ]);
  if (!companyUsesKeys(company?.company_cuit) || !canView) return null;

  return { companyId: session.company.id, userId: session.user.id, canEdit };
});

/** Igual que getKeysAccess, pero null también para quien no puede editar empleados. */
export async function getKeysEditAccess(): Promise<KeysAccess | null> {
  const access = await getKeysAccess();
  return access?.canEdit ? access : null;
}
