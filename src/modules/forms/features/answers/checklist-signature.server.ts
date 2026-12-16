import 'server-only';

import { cookies, headers } from 'next/headers';

import { fetchCurrentUser } from '@/shared/actions/auth';
import { getEmbeddedImage } from '@/shared/lib/embedded-image.server';
import { prisma } from '@/shared/lib/prisma';
import { storageServer } from '@/shared/lib/storage-server';
import { calculateNameOFDocument } from '@/shared/lib/utils/storage-path';

/**
 * Firma de los checklists. No es un archivo 'use server' a propósito: estas
 * funciones confían en datos ya validados y no tienen que quedar expuestas como
 * endpoints.
 */

/** Mismo criterio que las firmas de capacitaciones: bucket `documents`, prefijo propio. */
const SIGNATURES_BUCKET = 'documents';
const SIGNATURES_PREFIX = 'checklist-signatures';

/** Tipo de documento del legajo donde vive la firma del empleado. */
export const SIGNATURE_DOCUMENT_TYPE = 'Firma';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Empleado que está firmando, o null si no se puede vincular a un legajo.
 *
 * Solo vale para quien entró por QR con su CUIL (cookie `empleado_id`). Si hay
 * una sesión con email manda la sesión: la cookie puede haber quedado de otra
 * persona que usó el mismo dispositivo. La cookie la escribe el navegador, así
 * que se exige que el empleado sea de la empresa del checklist.
 */
export async function resolveSigningEmployee(companyId: string) {
  if (await fetchCurrentUser()) return null;

  const employeeId = (await cookies()).get('empleado_id')?.value;
  if (!employeeId || !UUID_RE.test(employeeId)) return null;

  return prisma.employees.findFirst({
    where: { id: employeeId, company_id: companyId },
    select: {
      id: true,
      firstname: true,
      lastname: true,
      company: { select: { company_name: true, company_cuit: true } },
    },
  });
}

export type SigningEmployee = NonNullable<Awaited<ReturnType<typeof resolveSigningEmployee>>>;

export async function getSignatureRequestInfo() {
  const requestHeaders = await headers();
  return {
    signature_ip: requestHeaders.get('x-forwarded-for')?.split(',')[0]?.trim() || null,
    signature_user_agent: requestHeaders.get('user-agent')?.slice(0, 500) || null,
  };
}

const toPngBlob = (bytes: Uint8Array<ArrayBuffer>) => new Blob([bytes], { type: 'image/png' });

export async function uploadChecklistSignature(companyId: string, answerId: string, bytes: Uint8Array<ArrayBuffer>) {
  const path = `${SIGNATURES_PREFIX}/${companyId}/${answerId}.png`;
  await storageServer.upload(SIGNATURES_BUCKET, path, toPngBlob(bytes), { contentType: 'image/png' });
  return path;
}

export async function removeChecklistSignature(path: string) {
  await storageServer.remove(SIGNATURES_BUCKET, [path]).catch((error) => {
    console.error('No se pudo borrar la firma de un checklist que no se guardó:', error);
  });
}

/** Firma guardada en un checklist, lista para el PDF. */
export function getChecklistSignatureSrc(path: string): Promise<string> {
  return getEmbeddedImage(SIGNATURES_BUCKET, path);
}

/**
 * `document_types.name` es único en todo el sistema, no por empresa. Se usa el
 * tipo propio o el global; si el nombre es de otra empresa no hay dónde archivar.
 * `mandatory` va en false para no generar un pendiente por cada empleado.
 */
async function ensureSignatureDocumentType(companyId: string) {
  const existing = await prisma.document_types.findUnique({ where: { name: SIGNATURE_DOCUMENT_TYPE } });
  if (existing) {
    if (existing.company_id && existing.company_id !== companyId) {
      throw new Error(`El tipo de documento "${SIGNATURE_DOCUMENT_TYPE}" pertenece a otra empresa`);
    }
    if (!existing.is_active || existing.applies !== 'Persona') {
      throw new Error(`El tipo de documento "${SIGNATURE_DOCUMENT_TYPE}" está inactivo o no es de empleados`);
    }
    return existing;
  }

  return prisma.document_types.create({
    data: {
      name: SIGNATURE_DOCUMENT_TYPE,
      applies: 'Persona',
      multiresource: false,
      mandatory: false,
      explired: false,
      special: false,
      private: false,
      is_it_montlhy: false,
      company_id: companyId,
      description: 'Firma del empleado. Se carga sola con el primer checklist que firma.',
      conditions: [],
    },
  });
}

/**
 * Archiva la firma en el legajo si el empleado todavía no tiene una.
 *
 * Nunca reemplaza la existente: al QR se entra solo con el CUIL, así que quien
 * conozca uno ajeno podría pisar la firma de otra persona. Para cambiarla está
 * el reemplazo de documentos del legajo.
 *
 * No lanza: el checklist ya se guardó con su firma. Si falla, lo reintenta el
 * próximo checklist del mismo empleado.
 */
export async function archiveSignatureInEmployeeFile(
  employee: SigningEmployee,
  companyId: string,
  answerId: string,
  bytes: Uint8Array<ArrayBuffer>
) {
  try {
    const documentType = await ensureSignatureDocumentType(companyId);

    const documents = await prisma.documents_employees.findMany({
      where: {
        applies: employee.id,
        id_document_types: documentType.id,
        OR: [{ is_active: true }, { is_active: null }],
      },
      select: { id: true, document_path: true },
    });
    if (documents.some((document) => document.document_path)) return;

    // document_path es UNIQUE: el id de la respuesta evita que choquen homónimos.
    const path = calculateNameOFDocument(
      employee.company?.company_name ?? '',
      employee.company?.company_cuit ?? '',
      `${employee.firstname} ${employee.lastname}`,
      documentType.name,
      answerId,
      'png',
      'documentos-empleados'
    );
    await storageServer.upload('document_files', path, toPngBlob(bytes), { contentType: 'image/png' });

    // Sin usuario: la firma la cargó el empleado, no quien haya creado el pendiente.
    const data = { document_path: path, state: 'presentado' as const, created_at: new Date(), user_id: null };
    // Si el tipo se configuró como obligatorio ya existe la fila pendiente.
    const pending = documents[0];
    if (pending) {
      await prisma.documents_employees.update({ where: { id: pending.id }, data });
    } else {
      await prisma.documents_employees.create({
        data: { ...data, id_document_types: documentType.id, applies: employee.id, is_active: true },
      });
    }
  } catch (error) {
    console.error('El checklist se guardó, pero no se pudo archivar la firma en el legajo:', error);
  }
}
