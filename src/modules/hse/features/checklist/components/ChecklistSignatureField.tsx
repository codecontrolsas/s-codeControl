'use client';

import { Control, FieldPath, FieldValues } from 'react-hook-form';
import { z } from 'zod';

import { SignaturePad } from '@/shared/components/common/SignaturePad';
import { FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from '@/shared/components/ui/form';

const MISSING_SIGNATURE = 'Firmá en el recuadro para poder guardar';

/**
 * Regla del campo `firma`. Viaja en el formulario para que cuente como un campo
 * obligatorio más (contador de faltantes y "Ir al primero"), pero no se guarda
 * dentro de la respuesta: la server action la recibe aparte.
 */
export const checklistSignatureSchema = z
  .string({ required_error: MISSING_SIGNATURE })
  .min(1, { message: MISSING_SIGNATURE });

export function ChecklistSignatureField<TFieldValues extends FieldValues>({
  control,
}: {
  control: Control<TFieldValues>;
}) {
  return (
    <FormField
      control={control}
      name={'firma' as FieldPath<TFieldValues>}
      render={({ field }) => (
        <FormItem>
          <FormLabel>Firma del conductor</FormLabel>
          <FormControl>
            <SignaturePad onChange={field.onChange} />
          </FormControl>
          <FormDescription>Firmá con el dedo. Sale en el PDF de este checklist.</FormDescription>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}
