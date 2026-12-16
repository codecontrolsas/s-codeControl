import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { isAnswerInPeriod } from './answer-period';

// El calendario del reporte entrega días a medianoche local.
const dia = (d: number) => new Date(2026, 11, d);

describe('isAnswerInPeriod', () => {
  const originalTz = process.env.TZ;
  beforeAll(() => {
    process.env.TZ = 'America/Argentina/Buenos_Aires';
  });
  afterAll(() => {
    if (originalTz === undefined) delete process.env.TZ;
    else process.env.TZ = originalTz;
  });

  it('cuenta el checklist diario en el día en que se hizo', () => {
    // Sin esto la prueba pasaría siempre en un servidor en UTC.
    expect(new Date('2026-12-16').getDate()).toBe(15);
    expect(isAnswerInPeriod('2026-12-16', dia(16), 'daily')).toBe(true);
    expect(isAnswerInPeriod('2026-12-16', dia(15), 'daily')).toBe(false);
    expect(isAnswerInPeriod('2026-12-16', dia(17), 'daily')).toBe(false);
  });

  it('cuenta el semanal de lunes a domingo, con los dos extremos', () => {
    // Semana del lunes 14 al domingo 20 de diciembre de 2026.
    expect(isAnswerInPeriod('2026-12-14', dia(14), 'weekly')).toBe(true);
    expect(isAnswerInPeriod('2026-12-20', dia(14), 'weekly')).toBe(true);
    expect(isAnswerInPeriod('2026-12-14', dia(7), 'weekly')).toBe(false);
    expect(isAnswerInPeriod('2026-12-21', dia(14), 'weekly')).toBe(false);
  });

  it('ignora las respuestas sin fecha o con una fecha inválida', () => {
    for (const fecha of [undefined, null, '', 'sin fecha']) {
      expect(isAnswerInPeriod(fecha, dia(16), 'daily')).toBe(false);
      expect(isAnswerInPeriod(fecha, dia(14), 'weekly')).toBe(false);
    }
  });
});
