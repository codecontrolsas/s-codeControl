'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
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
import { createKeyDelivery, revealKeyPin, updateKeyDelivery } from '../actions.server';
import {
  formatIsoDate,
  KEY_KINDS,
  keyDeliverySchema,
  todayIso,
  type KeyDelivery,
  type KeyDeliveryValues,
  type KeyKind,
} from '../key-deliveries';

type KeyDeliveryDialogProps = {
  kind: KeyKind;
  onClose: () => void;
  onSaved: () => Promise<void>;
} & (
  | { delivery: KeyDelivery; employeeId?: never; pendingDeliveries?: never }
  | { delivery?: never; employeeId: string; pendingDeliveries: KeyDelivery[] }
);

/** Alta y edición de una entrega de llave. Se monta al abrirse, así siempre arranca con los datos guardados. */
export function KeyDeliveryDialog(props: KeyDeliveryDialogProps) {
  const { kind, delivery, onClose } = props;
  const needsPin = Boolean(delivery?.hasPin);
  // El PIN no viene en la lista: al editar se pide para precargarlo.
  const pin = useQuery({
    queryKey: ['employee-key-pin', delivery?.id],
    queryFn: async () => {
      const result = await revealKeyPin(delivery!.id);
      if (!result.success) throw new Error(result.error);
      return result.pin;
    },
    enabled: needsPin,
    staleTime: 0,
    gcTime: 0,
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{delivery ? 'Editar entrega' : 'Registrar entrega'}</DialogTitle>
          <DialogDescription>
            {delivery
              ? `${KEY_KINDS[kind].title}. Si cambiás algo, volvé a imprimir el formulario.`
              : `${KEY_KINDS[kind].title}. Al guardar vas a poder imprimir el formulario con estos datos.`}
          </DialogDescription>
        </DialogHeader>
        {pin.isError ? (
          <p role="alert" className="text-sm text-destructive">
            {pin.error.message}
          </p>
        ) : needsPin && !pin.isSuccess ? (
          <div className="flex justify-center py-10" role="status">
            <Loader2 className="size-5 animate-spin text-muted-foreground" aria-hidden="true" />
            <span className="sr-only">Cargando...</span>
          </div>
        ) : (
          <KeyDeliveryForm {...props} code={pin.data ?? delivery?.keyNumber ?? ''} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function KeyDeliveryForm({
  kind,
  delivery,
  employeeId,
  pendingDeliveries,
  code,
  onClose,
  onSaved,
}: KeyDeliveryDialogProps & { code: string }) {
  const form = useForm<KeyDeliveryValues>({
    resolver: zodResolver(keyDeliverySchema),
    defaultValues: {
      deliveredAt: delivery?.deliveredAt ?? todayIso(),
      code,
      returnedAt: delivery?.returnedAt ?? '',
    },
  });
  const { isSubmitting } = form.formState;

  const onSubmit = async (values: KeyDeliveryValues) => {
    try {
      const result = delivery
        ? await updateKeyDelivery(delivery.id, values)
        : await createKeyDelivery(employeeId, kind, values);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      await onSaved();
      toast.success(delivery ? 'Entrega actualizada' : 'Entrega registrada. Ya podés imprimir el formulario.');
      onClose();
    } catch (error) {
      console.error('Error al guardar la entrega de llave:', error);
      toast.error('No se pudo guardar la entrega');
    }
  };

  return (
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
        {pendingDeliveries && pendingDeliveries.length > 0 && (
          <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-pretty text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
            Ya tiene una llave sin devolver, entregada el {formatIsoDate(pendingDeliveries[0].deliveredAt)}. Si guardás,
            le quedan las dos. Si la devolvió, registrá primero la devolución.
          </p>
        )}
        <FormField
          control={form.control}
          name="deliveredAt"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Fecha de entrega</FormLabel>
              <FormControl>
                <Input type="date" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="code"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{KEY_KINDS[kind].codeLabel}</FormLabel>
              <FormControl>
                <Input autoComplete="off" maxLength={40} {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        {delivery?.returnedAt && (
          <FormField
            control={form.control}
            name="returnedAt"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Fecha de devolución</FormLabel>
                <FormControl>
                  <Input type="date" {...field} />
                </FormControl>
                <p className="text-[0.8rem] text-muted-foreground">Dejala vacía si todavía no la devolvió.</p>
                <FormMessage />
              </FormItem>
            )}
          />
        )}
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
  );
}
