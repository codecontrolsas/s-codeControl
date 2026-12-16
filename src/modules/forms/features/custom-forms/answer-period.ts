import { endOfWeek, isSameDay, isWithinInterval, parseISO, startOfWeek } from 'date-fns';

/**
 * Indica si una respuesta cae en el día (o la semana, de lunes a domingo) de `date`.
 *
 * `fecha` es un día sin hora (`yyyy-MM-dd`). Con `new Date()` se tomaba como
 * medianoche UTC y en Argentina contaba para el día anterior; parseISO la lee en
 * la zona local, igual que los días que entrega el calendario.
 */
export function isAnswerInPeriod(
  fecha: string | null | undefined,
  date: Date,
  frequency: 'daily' | 'weekly'
): boolean {
  if (!fecha) return false;
  const answerDate = parseISO(fecha);
  if (frequency === 'daily') return isSameDay(answerDate, date);
  return isWithinInterval(answerDate, {
    start: startOfWeek(date, { weekStartsOn: 1 }),
    end: endOfWeek(date, { weekStartsOn: 1 }),
  });
}
