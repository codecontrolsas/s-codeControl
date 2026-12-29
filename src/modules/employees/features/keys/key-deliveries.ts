import { format } from 'date-fns';
import { z } from 'zod';
import type { employee_key_kind } from '@/generated/prisma/client';

export type KeyKind = employee_key_kind;

/**
 * Empresas que usan las llaves en el legajo, por CUIT. Los dos formularios son de
 * Transporte SP y Transportes Anay (llevan su membrete), así que al resto de las
 * empresas no se les ofrece. Codecontrol está para poder probarlo.
 */
const COMPANIES_WITH_KEYS = [
  '30714153974', // Transporte SP SRL
  '30711588473', // Transportes Anay SRL
  '30718578481', // Codecontrol SAS
];

export const companyUsesKeys = (cuit: string | null | undefined) =>
  COMPANIES_WITH_KEYS.includes((cuit ?? '').replace(/\D/g, ''));

export const KEY_KINDS: Record<KeyKind, { title: string; codeLabel: string; formName: string }> = {
  combustible: {
    title: 'Llave de combustible',
    codeLabel: 'Código PIN',
    formName: 'Registro de entrega de llave de combustible',
  },
  tacografo: {
    title: 'Llave de tacógrafo',
    codeLabel: 'Llave ID N°',
    formName: 'Acta de responsabilidad de conductor',
  },
};

/** Lo que ve la pantalla. El PIN no viaja en la lista: se pide aparte. */
export interface KeyDelivery {
  id: string;
  kind: KeyKind;
  /** yyyy-MM-dd */
  deliveredAt: string;
  returnedAt: string | null;
  keyNumber: string | null;
  hasPin: boolean;
  hasSignedDocument: boolean;
}

/** Hoy como yyyy-MM-dd en la hora de quien usa la app. */
export const todayIso = () => format(new Date(), 'yyyy-MM-dd');

/** yyyy-MM-dd a dd/MM/yyyy sin pasar por Date, que lo correría un día. */
export const formatIsoDate = (iso: string) => iso.split('-').reverse().join('/');

const isoDate = (message: string) =>
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, message)
    .refine((value) => value >= '2000-01-01', 'Revisá el año');

export const keyDeliverySchema = z
  .object({
    deliveredAt: isoDate('Indicá la fecha de entrega'),
    code: z.string().trim().min(1, 'Completá este dato').max(40, 'Máximo 40 caracteres'),
    returnedAt: z.union([z.literal(''), isoDate('Fecha inválida')]),
  })
  .refine((values) => !values.returnedAt || values.returnedAt >= values.deliveredAt, {
    path: ['returnedAt'],
    message: 'La devolución no puede ser anterior a la entrega',
  });

export type KeyDeliveryValues = z.infer<typeof keyDeliverySchema>;

export const SIGNED_DOCUMENT_TYPES: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
};
export const SIGNED_DOCUMENT_MAX_BYTES = 10 * 1024 * 1024;

/** Motivo por el que no se puede subir el archivo, o null si sirve. */
export function signedDocumentError(file: { type: string; size: number }): string | null {
  if (!SIGNED_DOCUMENT_TYPES[file.type]) return 'El archivo tiene que ser PDF, JPG o PNG';
  if (file.size === 0) return 'El archivo está vacío';
  if (file.size > SIGNED_DOCUMENT_MAX_BYTES) return 'El archivo no puede pesar más de 10 MB';
  return null;
}
