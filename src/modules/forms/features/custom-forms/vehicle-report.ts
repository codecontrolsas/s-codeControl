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

interface ReportChecklist {
  id: string;
  form_answers: { answer: unknown }[];
}

interface ReportPeriod {
  formId: string;
  domain: string | null;
  date: Date;
  frequency: 'daily' | 'weekly';
}

/**
 * Estado de un vehículo en un período para el formulario elegido, y quién lo hizo.
 * Si hubo más de un conductor en el período se muestran todos.
 */
export function getVehiclePeriodStatus(
  checklists: ReportChecklist[],
  { formId, domain, date, frequency }: ReportPeriod
): { completed: boolean; conductor: string | null } {
  const answers = (checklists.find((checklist) => checklist.id === formId)?.form_answers ?? [])
    .map(({ answer }) => answer as { fecha?: string; dominio?: string; chofer?: string } | null)
    .filter((answer) => !!domain && answer?.dominio === domain && isAnswerInPeriod(answer.fecha, date, frequency));
  const conductores = new Set(answers.map((answer) => answer?.chofer).filter(Boolean));

  return { completed: answers.length > 0, conductor: [...conductores].join(', ') || null };
}
