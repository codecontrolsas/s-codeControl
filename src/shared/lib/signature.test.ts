import { describe, expect, it } from 'vitest';
import {
  hasEnoughInk,
  parseSignatureDataUrl,
  SIGNATURE_EXPORT_HEIGHT,
  SIGNATURE_EXPORT_WIDTH,
  SIGNATURE_MAX_BYTES,
} from './signature';

const pngHeader = (width: number, height: number) => {
  const bytes = new Uint8Array(33);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return bytes;
};
const toDataUrl = (bytes: Uint8Array) => `data:image/png;base64,${Buffer.from(bytes).toString('base64')}`;

describe('hasEnoughInk', () => {
  it('rechaza el recuadro vacío y un toque suelto', () => {
    expect(hasEnoughInk([])).toBe(false);
    expect(hasEnoughInk([[{ x: 0.5, y: 0.2 }]])).toBe(false);
    expect(hasEnoughInk([[{ x: 0.5, y: 0.2 }, { x: 0.51, y: 0.2 }]])).toBe(false);
  });

  it('suma el recorrido de todos los trazos', () => {
    const corto = [{ x: 0.1, y: 0.1 }, { x: 0.25, y: 0.1 }];
    expect(hasEnoughInk([corto])).toBe(false);
    expect(hasEnoughInk([corto, corto])).toBe(true);
  });
});

describe('parseSignatureDataUrl', () => {
  it('devuelve los bytes de un PNG con las medidas esperadas', () => {
    const png = pngHeader(SIGNATURE_EXPORT_WIDTH, SIGNATURE_EXPORT_HEIGHT);
    expect(parseSignatureDataUrl(toDataUrl(png))).toEqual({ bytes: png });
  });

  it('avisa que falta la firma cuando no llega nada', () => {
    for (const value of [undefined, null, '', 42]) {
      expect(parseSignatureDataUrl(value)).toEqual({ error: expect.stringContaining('Falta la firma') });
    }
  });

  it.each([
    ['otro formato', 'data:image/svg+xml;base64,PHN2Zz4='],
    ['base64 roto', 'data:image/png;base64,%%%'],
    ['contenido que no es PNG', toDataUrl(new Uint8Array(40))],
    ['medidas distintas', toDataUrl(pngHeader(20000, 20000))],
    ['archivo demasiado grande', toDataUrl(new Uint8Array(SIGNATURE_MAX_BYTES + 3))],
  ])('rechaza %s', (_caso, value) => {
    expect(parseSignatureDataUrl(value)).toEqual({ error: expect.stringContaining('no se pudo leer') });
  });
});
