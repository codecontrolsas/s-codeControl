import { formatDateUTC } from '@/shared/lib/utils/formatters';

/**
 * Fecha del checklist (`yyyy-MM-dd`) como dd-MM-yyyy, para el PDF y su nombre de
 * archivo. Es un día sin hora: pasarla por la zona local mostraba el día anterior.
 */
export function formatChecklistDate(fecha: string | null | undefined): string {
  return fecha ? formatDateUTC(fecha).replace(/\//g, '-') : '';
}
