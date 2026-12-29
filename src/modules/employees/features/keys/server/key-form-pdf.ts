import 'server-only';

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { PDFDocument, StandardFonts, type PDFFont } from 'pdf-lib';
import { formatIsoDate, KEY_KINDS, type KeyKind } from '../key-deliveries';

export interface KeyFormData {
  fullName: string;
  documentNumber: string;
  /** N° de legajo */
  file: string;
  /** yyyy-MM-dd */
  deliveredAt: string;
  code: string;
  /** yyyy-MM-dd */
  returnedAt: string | null;
}

interface Stamp {
  text: string;
  /** Puntos desde la izquierda; con `width`, inicio del espacio donde se centra. */
  x: number;
  /** Línea de base, en puntos desde arriba de la hoja. */
  y: number;
  width?: number;
  maxWidth?: number;
  size?: number;
}

const TEMPLATES: Record<KeyKind, string> = {
  combustible: 'entrega-llave-combustible.pdf',
  tacografo: 'entrega-llave-tacografo.pdf',
};

/** Una fecha sobre los tres espacios "____ / ____ / ______" del formulario. */
const dateStamps = (iso: string, x: [number, number, number], y: number): Stamp[] => {
  const [year, month, day] = iso.split('-');
  return [
    { text: day, x: x[0], y, width: 21.9 },
    { text: month, x: x[1], y, width: 21.9 },
    { text: year, x: x[2], y, width: 32.9 },
  ];
};

const STAMPS: Record<KeyKind, (data: KeyFormData) => Stamp[]> = {
  combustible: (data) => [
    { text: data.fullName, x: 211, y: 193, maxWidth: 182 },
    { text: data.documentNumber, x: 146, y: 215.4, maxWidth: 246 },
    ...dateStamps(data.deliveredAt, [202.8, 234, 265.1], 237.8),
    { text: data.code, x: 343.9, y: 282.8, width: 82 },
    ...(data.returnedAt ? dateStamps(data.returnedAt, [116.2, 147.4, 178.5], 543.4) : []),
  ],
  tacografo: (data) => [
    { text: data.fullName, x: 194, y: 191.6, maxWidth: 330 },
    { text: data.file, x: 144, y: 202.5, maxWidth: 380 },
    { text: formatIsoDate(data.deliveredAt), x: 141, y: 213.5 },
    { text: data.code, x: 143, y: 649.5, width: 114 },
    { text: data.fullName, x: 103, y: 749, width: 95, size: 9 },
    { text: data.documentNumber, x: 208, y: 749, width: 106, size: 9 },
  ],
};

/** Las fuentes estándar del PDF solo tienen caracteres latinos: lo demás se reemplaza. */
function toPrintable(text: string, font: PDFFont): string {
  const supported = new Set(font.getCharacterSet());
  return Array.from(text.normalize('NFC'))
    .map((char) => (supported.has(char.codePointAt(0)!) ? char : '?'))
    .join('');
}

/**
 * Formulario de entrega listo para imprimir y firmar: es el PDF original de la empresa,
 * sin tocarle el texto, con los datos del chofer escritos encima de los espacios.
 */
export async function buildKeyDeliveryForm(kind: KeyKind, data: KeyFormData): Promise<Uint8Array> {
  const template = await readFile(path.join(process.cwd(), 'public', 'formularios', TEMPLATES[kind]));
  const document = await PDFDocument.load(template);
  const font = await document.embedFont(StandardFonts.Helvetica);
  const page = document.getPage(0);

  for (const stamp of STAMPS[kind](data)) {
    const text = toPrintable(stamp.text, font);
    const available = stamp.width ?? stamp.maxWidth;
    let size = stamp.size ?? 10.5;
    while (available && size > 6 && font.widthOfTextAtSize(text, size) > available) size -= 0.5;
    const offset = stamp.width ? (stamp.width - font.widthOfTextAtSize(text, size)) / 2 : 0;
    page.drawText(text, { x: stamp.x + offset, y: page.getHeight() - stamp.y, size, font });
  }

  document.setTitle(`${KEY_KINDS[kind].formName} - ${data.fullName}`, { showInWindowTitleBar: true });
  return document.save();
}
