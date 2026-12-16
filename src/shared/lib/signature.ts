/**
 * Firma manuscrita: reglas compartidas entre el recuadro donde se dibuja
 * (cliente) y la server action que la guarda.
 */

/** Punto del trazo. Las dos coordenadas son relativas al ANCHO del recuadro. */
export type SignaturePoint = { x: number; y: number };
export type SignatureStroke = SignaturePoint[];

/** Proporción ancho/alto del recuadro: la misma del espacio de firma de los PDF. */
export const SIGNATURE_ASPECT_RATIO = 2;

/** Tamaño de la imagen exportada, independiente del dispositivo. */
export const SIGNATURE_EXPORT_WIDTH = 600;
export const SIGNATURE_EXPORT_HEIGHT = SIGNATURE_EXPORT_WIDTH / SIGNATURE_ASPECT_RATIO;

/** Una firma exportada pesa entre 5 y 30 KB; el tope solo frena abusos. */
export const SIGNATURE_MAX_BYTES = 300 * 1024;

/** Recorrido mínimo, en anchos de recuadro, para no aceptar un toque como firma. */
const MIN_INK_LENGTH = 0.25;

export function hasEnoughInk(strokes: SignatureStroke[]): boolean {
  let length = 0;
  for (const stroke of strokes) {
    for (let i = 1; i < stroke.length; i++) {
      length += Math.hypot(stroke[i].x - stroke[i - 1].x, stroke[i].y - stroke[i - 1].y);
    }
  }
  return length >= MIN_INK_LENGTH;
}

const DATA_URL_PREFIX = 'data:image/png;base64,';
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/**
 * Valida la firma que llega del navegador y devuelve los bytes del PNG.
 *
 * Se comprueban el contenido y las medidas, no solo el prefijo: la pantalla del
 * QR es pública y el archivo termina en un bucket de lectura pública.
 */
export function parseSignatureDataUrl(value: unknown): { bytes: Uint8Array<ArrayBuffer> } | { error: string } {
  if (typeof value !== 'string' || value.length === 0) {
    return { error: 'Falta la firma. Firmá en el recuadro antes de guardar.' };
  }

  const invalid = { error: 'La firma no se pudo leer. Borrala, firmá de nuevo y volvé a guardar.' };
  if (!value.startsWith(DATA_URL_PREFIX)) return invalid;
  // Base64 ocupa 4/3 del binario: se corta antes de decodificar.
  if (value.length > DATA_URL_PREFIX.length + Math.ceil(SIGNATURE_MAX_BYTES / 3) * 4) return invalid;

  let binary: string;
  try {
    binary = atob(value.slice(DATA_URL_PREFIX.length));
  } catch {
    return invalid;
  }

  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  if (bytes.length < 24 || !PNG_MAGIC.every((byte, i) => bytes[i] === byte)) return invalid;

  // Ancho y alto van en el encabezado IHDR, en los bytes 16 a 23.
  const header = new DataView(bytes.buffer);
  if (header.getUint32(16) !== SIGNATURE_EXPORT_WIDTH || header.getUint32(20) !== SIGNATURE_EXPORT_HEIGHT) {
    return invalid;
  }

  return { bytes };
}
