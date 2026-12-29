'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2 } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '@/shared/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/shared/components/ui/form';
import { Input } from '@/shared/components/ui/input';
import { returnKeyDelivery } from '../actions.server';
import { formatIsoDate, KEY_KINDS, todayIso, type KeyDelivery } from '../key-deliveries';

interface KeyReturnDialogProps {
  delivery: KeyDelivery;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

export function KeyReturnDialog({ delivery, onClose, onSaved }: KeyReturnDialogProps) {
  const schema = z.object({
    returnedAt: z
      .string()
      .min(1, 'Indicá la fecha de devolución')
      .refine((value) => value >= delivery.deliveredAt, 'La devolución no puede ser anterior a la entrega'),
  });
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { returnedAt: todayIso() },
  });
  const { isSubmitting } = form.formState;

  const onSubmit = async ({ returnedAt }: z.infer<typeof schema>) => {
    try {
      const result = await returnKeyDelivery(delivery.id, returnedAt);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      await onSaved();
      toast.success('Devolución registrada');
      onClose();
    } catch (error) {
      console.error('Error al registrar la devolución:', error);
      toast.error('No se pudo registrar la devolución');
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Registrar devolución</DialogTitle>
          <DialogDescription>
            {KEY_KINDS[delivery.kind].title} entregada el {formatIsoDate(delivery.deliveredAt)}.
            {delivery.kind === 'combustible' &&
              ' El formulario tiene un espacio para firmar la devolución: después podés reemplazar el archivo firmado.'}
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form
            className="space-y-4"
            noValidate
            onSubmit={(event) => {
              // El diálogo vive dentro del formulario del legajo: sin esto también se guardaría el empleado.
              event.stopPropagation();
              void form.handleSubmit(onSubmit)(event);
            }}
          >
            <FormField
              control={form.control}
              name="returnedAt"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Fecha de devolución</FormLabel>
                  <FormControl>
                    <Input type="date" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <DialogFooter className="gap-2 sm:space-x-0">
              <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
                Cancelar
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting && <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />}
                {isSubmitting ? 'Guardando...' : 'Guardar'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
