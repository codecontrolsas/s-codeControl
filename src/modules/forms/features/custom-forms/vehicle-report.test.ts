import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { getVehiclePeriodStatus, isAnswerInPeriod } from './vehicle-report';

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

describe('getVehiclePeriodStatus', () => {
  const respuesta = (dominio: string, fecha: string, chofer?: string) => ({ answer: { dominio, fecha, chofer } });
  const checklists = [
    { id: 'hys-01', form_answers: [respuesta('AA111AA', '2026-12-15', 'ANA')] },
    {
      id: 'hys-04',
      form_answers: [
        respuesta('BB222BB', '2026-12-10', 'BRUNO'),
        respuesta('AA111AA', '2026-12-16', 'CARLA'),
        respuesta('AA111AA', '2026-12-17', 'DIEGO'),
        respuesta('AA111AA', '2026-12-17', 'ELENA'),
        respuesta('AA111AA', '2026-12-17', 'DIEGO'),
      ],
    },
  ];
  const estado = (formId: string, d: number, domain: string | null = 'AA111AA') =>
    getVehiclePeriodStatus(checklists, { formId, domain, date: dia(d), frequency: 'daily' });

  it('solo cuenta los checklists del formulario elegido', () => {
    expect(estado('hys-01', 15)).toEqual({ completed: true, conductor: 'ANA' });
    expect(estado('hys-04', 15)).toEqual({ completed: false, conductor: null });
    expect(estado('hys-01', 16)).toEqual({ completed: false, conductor: null });
  });

  it('muestra a quien hizo ese checklist, no al primero del formulario', () => {
    expect(estado('hys-04', 16)).toEqual({ completed: true, conductor: 'CARLA' });
  });

  it('muestra a todos, sin repetir, si hubo más de un conductor', () => {
    expect(estado('hys-04', 17).conductor).toBe('DIEGO, ELENA');
  });

  it('no relaciona un vehículo sin dominio con respuestas sin dominio', () => {
    const sinDominio = [{ id: 'hys-04', form_answers: [{ answer: { dominio: null, fecha: '2026-12-16' } }, { answer: null }] }];
    expect(
      getVehiclePeriodStatus(sinDominio, { formId: 'hys-04', domain: null, date: dia(16), frequency: 'daily' }).completed
    ).toBe(false);
  });
});
