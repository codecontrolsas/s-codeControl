'use client';

import { Button } from '@/shared/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog';
import { FilePenLine, Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { fetchTrainingInstructors, fetchTrainingRecordFields, updateTrainingRecordFields } from '../actions.server';
import type { TrainingInstructor } from '../shared/instructors';
import type { TrainingRecordData } from '../shared/record-fields';
import { TrainingRecordFields } from './TrainingRecordFields';

/**
 * Edición de los datos del acta, sin tocar el contenido de la capacitación.
 *
 * "Editar Capacitación" se oculta cuando hay intentos, porque cambiar lo que
 * los empleados ya rindieron exige una versión nueva. Los datos del acta no son
 * contenido: el capacitador, su firma, la eficacia y las nuevas acciones se
 * completan justamente después de dictarla.
 */
export function TrainingRecordEditDialog({ trainingId }: { trainingId: string }) {
  const [open, setOpen] = useState(false);
  // Null hasta que cargan los datos guardados: así no se puede pisar el acta
  // con un formulario vacío si la lectura falla.
  const [record, setRecord] = useState<TrainingRecordData | null>(null);
  const [instructors, setInstructors] = useState<TrainingInstructor[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const router = useRouter();

  const handleOpen = async () => {
    setIsLoading(true);
    try {
      const [savedRecord, savedInstructors] = await Promise.all([
        fetchTrainingRecordFields(trainingId),
        fetchTrainingInstructors(),
      ]);
      if (!savedRecord) {
        toast.error('No se pudieron cargar los datos del acta');
        return;
      }
      setRecord(savedRecord);
      setInstructors(savedInstructors);
      setOpen(true);
    } catch (error) {
      console.error('Error al cargar los datos del acta:', error);
      toast.error('No se pudieron cargar los datos del acta');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSave = async () => {
    if (!record) return;
    setIsSaving(true);
    try {
      const result = await updateTrainingRecordFields(trainingId, record);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success('Datos del acta actualizados');
      setOpen(false);
      router.refresh();
    } catch (error) {
      console.error('Error al guardar los datos del acta:', error);
      toast.error('No se pudieron guardar los datos del acta');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <Button type="button" variant="outline" onClick={handleOpen} disabled={isLoading}>
        {isLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FilePenLine className="mr-2 h-4 w-4" />}
        Editar datos del acta
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-[700px] max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Editar datos del acta</DialogTitle>
            <DialogDescription>
              Capacitador, firma y demás datos del registro. No modifica los materiales, la evaluación ni los intentos
              de los empleados.
            </DialogDescription>
          </DialogHeader>

          {record && (
            <TrainingRecordFields value={record} onChange={setRecord} instructors={instructors} showHseFields />
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={isSaving}>
              Cancelar
            </Button>
            <Button type="button" onClick={handleSave} disabled={isSaving || !record}>
              {isSaving ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Guardando...
                </>
              ) : (
                'Guardar cambios'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
