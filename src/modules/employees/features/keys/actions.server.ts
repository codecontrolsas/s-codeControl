'use server';

import { decryptSecret, encryptSecret } from '@/shared/lib/crypto';
import { prisma } from '@/shared/lib/prisma';
import { storageServer } from '@/shared/lib/storage-server';
import { keyDeliverySchema, type KeyDelivery, type KeyDeliveryValues, type KeyKind } from './key-deliveries';
import { getKeysAccess, getKeysEditAccess } from './server/access';

type Result<T = object> = ({ success: true } & T) | { success: false; error: string };

const NOT_ALLOWED = { success: false, error: 'No tenés permiso para modificar las llaves' } as const;
const NOT_FOUND = { success: false, error: 'La entrega ya no existe. Actualizá la página.' } as const;

const toIsoDate = (date: Date) => date.toISOString().slice(0, 10);
const fromIsoDate = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

/** Entregas de llaves de un empleado, la más reciente primero. */
export async function fetchEmployeeKeyDeliveries(employeeId: string): Promise<KeyDelivery[]> {
  const access = await getKeysAccess();
  if (!access) return [];

  const deliveries = await prisma.employee_key_deliveries.findMany({
    where: { employee_id: employeeId, company_id: access.companyId },
    orderBy: [{ delivered_at: 'desc' }, { created_at: 'desc' }],
  });

  return deliveries.map((delivery) => ({
    id: delivery.id,
    kind: delivery.kind,
    deliveredAt: toIsoDate(delivery.delivered_at),
    returnedAt: delivery.returned_at ? toIsoDate(delivery.returned_at) : null,
    keyNumber: delivery.key_number,
    hasPin: Boolean(delivery.pin_encrypted),
    hasSignedDocument: Boolean(delivery.signed_document_path),
  }));
}

const toColumns = (kind: KeyKind, values: KeyDeliveryValues) => ({
  delivered_at: fromIsoDate(values.deliveredAt),
  returned_at: values.returnedAt ? fromIsoDate(values.returnedAt) : null,
  ...(kind === 'combustible' ? { pin_encrypted: encryptSecret(values.code) } : { key_number: values.code }),
});

export async function createKeyDelivery(
  employeeId: string,
  kind: KeyKind,
  input: KeyDeliveryValues
): Promise<Result<{ id: string }>> {
  const access = await getKeysEditAccess();
  if (!access) return NOT_ALLOWED;

  const parsed = keyDeliverySchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  const employee = await prisma.employees.findFirst({
    where: { id: employeeId, company_id: access.companyId },
    select: { is_active: true },
  });
  if (!employee) return { success: false, error: 'Empleado no encontrado' };
  if (!employee.is_active) return { success: false, error: 'El empleado está dado de baja' };

  const { id } = await prisma.employee_key_deliveries.create({
    data: {
      ...toColumns(kind, parsed.data),
      kind,
      employee_id: employeeId,
      company_id: access.companyId,
      created_by: access.userId,
    },
    select: { id: true },
  });
  return { success: true, id };
}

export async function updateKeyDelivery(id: string, input: KeyDeliveryValues): Promise<Result> {
  const access = await getKeysEditAccess();
  if (!access) return NOT_ALLOWED;

  const parsed = keyDeliverySchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  const delivery = await prisma.employee_key_deliveries.findFirst({
    where: { id, company_id: access.companyId },
    select: { kind: true },
  });
  if (!delivery) return NOT_FOUND;

  await prisma.employee_key_deliveries.update({ where: { id }, data: toColumns(delivery.kind, parsed.data) });
  return { success: true };
}

/** Registra la devolución de la llave, sin tocar el resto de la entrega. */
export async function returnKeyDelivery(id: string, returnedAt: string): Promise<Result> {
  const access = await getKeysEditAccess();
  if (!access) return NOT_ALLOWED;

  const delivery = await prisma.employee_key_deliveries.findFirst({
    where: { id, company_id: access.companyId },
    select: { delivered_at: true },
  });
  if (!delivery) return NOT_FOUND;

  const parsed = keyDeliverySchema.safeParse({ deliveredAt: toIsoDate(delivery.delivered_at), code: '-', returnedAt });
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
  if (!parsed.data.returnedAt) return { success: false, error: 'Indicá la fecha de devolución' };

  await prisma.employee_key_deliveries.update({
    where: { id },
    data: { returned_at: fromIsoDate(parsed.data.returnedAt) },
  });
  return { success: true };
}

export async function deleteKeyDelivery(id: string): Promise<Result> {
  const access = await getKeysEditAccess();
  if (!access) return NOT_ALLOWED;

  const delivery = await prisma.employee_key_deliveries.findFirst({
    where: { id, company_id: access.companyId },
    select: { signed_document_path: true },
  });
  if (!delivery) return NOT_FOUND;

  await prisma.employee_key_deliveries.delete({ where: { id } });
  if (delivery.signed_document_path) {
    await storageServer
      .remove('document_files', [delivery.signed_document_path])
      .catch((error) => console.error('No se pudo borrar la constancia de la llave:', error));
  }
  return { success: true };
}

/** PIN de la llave de combustible. Solo para quien puede editar empleados. */
export async function revealKeyPin(id: string): Promise<Result<{ pin: string }>> {
  const access = await getKeysEditAccess();
  if (!access) return { success: false, error: 'No tenés permiso para ver el PIN' };

  const delivery = await prisma.employee_key_deliveries.findFirst({
    where: { id, company_id: access.companyId },
    select: { pin_encrypted: true },
  });
  if (!delivery?.pin_encrypted) return NOT_FOUND;

  try {
    return { success: true, pin: decryptSecret(delivery.pin_encrypted) };
  } catch (error) {
    console.error('No se pudo descifrar el PIN de la llave:', error);
    return { success: false, error: 'No se pudo leer el PIN guardado' };
  }
}
