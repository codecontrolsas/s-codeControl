import 'server-only';

import { randomUUID } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { decryptSecret } from '@/shared/lib/crypto';
import { prisma } from '@/shared/lib/prisma';
import { storageServer } from '@/shared/lib/storage-server';
import { SIGNED_DOCUMENT_TYPES, signedDocumentError } from '../key-deliveries';
import { getKeysEditAccess } from './access';
import { buildKeyDeliveryForm } from './key-form-pdf';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

const toIsoDate = (date: Date) => date.toISOString().slice(0, 10);

/** La entrega pedida si es de la empresa activa y el usuario puede editar empleados; si no, la respuesta de error. */
async function findDelivery(id: string) {
  const access = await getKeysEditAccess();
  if (!access) return { error: fail('No autorizado', 403) };

  const delivery = UUID.test(id)
    ? await prisma.employee_key_deliveries.findFirst({
        where: { id, company_id: access.companyId },
        include: { employee: { select: { firstname: true, lastname: true, document_number: true, file: true } } },
      })
    : null;
  return delivery ? { delivery } : { error: fail('Entrega no encontrada', 404) };
}

function serveInline(body: BodyInit, contentType: string, fileName: string) {
  return new NextResponse(body, {
    headers: {
      'Content-Type': contentType,
      'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
    },
  });
}

/** Formulario con los datos del chofer, para imprimir y firmar. */
export async function getKeyDeliveryForm(id: string) {
  const { delivery, error } = await findDelivery(id);
  if (error) return error;

  try {
    const { employee } = delivery;
    const fullName = `${employee.lastname} ${employee.firstname}`.trim();
    const pdf = await buildKeyDeliveryForm(delivery.kind, {
      fullName,
      documentNumber: employee.document_number,
      file: employee.file,
      deliveredAt: toIsoDate(delivery.delivered_at),
      returnedAt: delivery.returned_at ? toIsoDate(delivery.returned_at) : null,
      code: delivery.pin_encrypted ? decryptSecret(delivery.pin_encrypted) : (delivery.key_number ?? ''),
    });
    return serveInline(new Uint8Array(pdf), 'application/pdf', `Llave de ${delivery.kind} - ${fullName}.pdf`);
  } catch (cause) {
    console.error('Error al generar el formulario de entrega de llave:', cause);
    return fail('No se pudo generar el formulario', 500);
  }
}

/** Constancia firmada que se subió a la entrega. */
export async function getSignedKeyDocument(id: string) {
  const { delivery, error } = await findDelivery(id);
  if (error) return error;
  const path = delivery.signed_document_path;
  if (!path) return fail('La entrega no tiene constancia firmada', 404);

  try {
    const blob = await storageServer.download('document_files', path);
    const extension = path.split('.').pop();
    const contentType = Object.keys(SIGNED_DOCUMENT_TYPES).find((type) => SIGNED_DOCUMENT_TYPES[type] === extension);
    const fullName = `${delivery.employee.lastname} ${delivery.employee.firstname}`.trim();
    return serveInline(
      blob,
      contentType ?? 'application/octet-stream',
      `Llave de ${delivery.kind} firmada - ${fullName}.${extension}`
    );
  } catch (cause) {
    console.error('Error al leer la constancia de la llave:', cause);
    return fail('No se pudo leer el archivo', 500);
  }
}

/** Sube la constancia firmada. Si ya había una, la reemplaza. */
export async function uploadSignedKeyDocument(id: string, req: NextRequest) {
  const { delivery, error } = await findDelivery(id);
  if (error) return error;

  const file = (await req.formData()).get('file');
  if (!(file instanceof File)) return fail('Falta el archivo', 400);
  const invalid = signedDocumentError(file);
  if (invalid) return fail(invalid, 400);

  const path = `llaves/${delivery.company_id}/${delivery.employee_id}/${randomUUID()}.${SIGNED_DOCUMENT_TYPES[file.type]}`;
  try {
    await storageServer.upload('document_files', path, file, { contentType: file.type });
  } catch (cause) {
    console.error('Error al subir la constancia de la llave:', cause);
    return fail('No se pudo subir el archivo', 500);
  }

  // Primero queda registrado el archivo nuevo; recién después se borra el que sobra.
  let obsolete = delivery.signed_document_path;
  let response: NextResponse = NextResponse.json({ ok: true });
  try {
    await prisma.employee_key_deliveries.update({
      where: { id: delivery.id },
      data: { signed_document_path: path, signed_document_at: new Date() },
    });
  } catch (cause) {
    console.error('Error al registrar la constancia de la llave:', cause);
    obsolete = path;
    response = fail('No se pudo guardar el archivo', 500);
  }
  if (obsolete) {
    await storageServer
      .remove('document_files', [obsolete])
      .catch((cause) => console.error('No se pudo borrar la constancia anterior:', cause));
  }
  return response;
}
