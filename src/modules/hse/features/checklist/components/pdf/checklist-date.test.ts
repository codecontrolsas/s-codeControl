import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { formatChecklistDate } from './checklist-date';

describe('formatChecklistDate', () => {
  const originalTz = process.env.TZ;
  beforeAll(() => {
    process.env.TZ = 'America/Argentina/Buenos_Aires';
  });
  afterAll(() => {
    if (originalTz === undefined) delete process.env.TZ;
    else process.env.TZ = originalTz;
  });

  it('muestra el mismo día que se guardó, también en Argentina (UTC-3)', () => {
    // Sin esto la prueba pasaría siempre en un servidor en UTC.
    expect(new Date('2026-12-16').getDate()).toBe(15);
    expect(formatChecklistDate('2026-12-16')).toBe('16-12-2026');
    expect(formatChecklistDate('2027-01-01')).toBe('01-01-2027');
  });

  it('no falla si el checklist no tiene fecha', () => {
    expect(formatChecklistDate(undefined)).toBe('');
    expect(formatChecklistDate('')).toBe('');
  });
});
