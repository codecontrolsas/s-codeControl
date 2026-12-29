'use client';

import {
  Eye,
  EyeOff,
  FileCheck2,
  FileUp,
  Loader2,
  MoreHorizontal,
  Pencil,
  Printer,
  Trash2,
  Undo2,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/shared/components/ui/alert-dialog';
import { Badge } from '@/shared/components/ui/badge';
import { Button, buttonVariants } from '@/shared/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/shared/components/ui/dropdown-menu';
import { deleteKeyDelivery, revealKeyPin } from '../actions.server';
import {
  formatIsoDate,
  KEY_KINDS,
  SIGNED_DOCUMENT_TYPES,
  signedDocumentError,
  type KeyDelivery,
} from '../key-deliveries';
import { KeyDeliveryDialog } from './KeyDeliveryDialog';
import { KeyReturnDialog } from './KeyReturnDialog';

interface KeyDeliveryItemProps {
  delivery: KeyDelivery;
  canEdit: boolean;
  onChanged: () => Promise<void>;
}

export function KeyDeliveryItem({ delivery, canEdit, onChanged }: KeyDeliveryItemProps) {
  const [dialog, setDialog] = useState<'edit' | 'return' | 'delete' | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const baseUrl = `/api/employees/key-deliveries/${delivery.id}`;
  const deliveredAt = formatIsoDate(delivery.deliveredAt);

  const upload = async (file: File) => {
    const invalid = signedDocumentError(file);
    if (invalid) {
      toast.error(invalid);
      return;
    }
    setIsUploading(true);
    try {
      const body = new FormData();
      body.set('file', file);
      const response = await fetch(`${baseUrl}/signed`, { method: 'POST', body });
      if (!response.ok) {
        const { error } = await response.json().catch(() => ({ error: null }));
        toast.error(error ?? 'No se pudo subir el archivo');
        return;
      }
      await onChanged();
      toast.success('Formulario firmado guardado');
    } catch (error) {
      console.error('Error al subir la constancia:', error);
      toast.error('No se pudo subir el archivo');
    } finally {
      setIsUploading(false);
    }
  };

  const remove = async () => {
    setIsDeleting(true);
    try {
      const result = await deleteKeyDelivery(delivery.id);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      setDialog(null);
      toast.success('Entrega eliminada');
      await onChanged();
    } catch (error) {
      console.error('Error al eliminar la entrega:', error);
      toast.error('No se pudo eliminar la entrega');
    } finally {
      setIsDeleting(false);
    }
  };

  const uploadButton = (
    <Button type="button" size="sm" variant="outline" disabled={isUploading} onClick={() => fileInput.current?.click()}>
      {isUploading ? (
        <Loader2 className="mr-1.5 size-4 animate-spin" aria-hidden="true" />
      ) : (
        <FileUp className="mr-1.5 size-4" aria-hidden="true" />
      )}
      {isUploading ? 'Subiendo...' : 'Subir firmado'}
    </Button>
  );

  return (
    <li className="space-y-3 py-4 last:pb-0">
      <div className="flex items-start justify-between gap-3">
        <dl className="flex min-w-0 flex-wrap gap-x-6 sm:gap-x-8 gap-y-3">
          <Field label="Entregada">{deliveredAt}</Field>
          <Field label={KEY_KINDS[delivery.kind].codeLabel}>
            {delivery.hasPin ? <StoredPin deliveryId={delivery.id} canReveal={canEdit} /> : (delivery.keyNumber ?? '-')}
          </Field>
          <Field label="Estado">
            {delivery.returnedAt ? (
              <Badge variant="secondary" className="whitespace-nowrap">Devuelta el {formatIsoDate(delivery.returnedAt)}</Badge>
            ) : (
              <Badge variant="info">En su poder</Badge>
            )}
          </Field>
        </dl>
        {canEdit && (
          // modal={false}: un menú modal que abre un diálogo deja la página sin responder a los clics.
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="-mr-2 -mt-1 shrink-0"
                aria-label={`Más acciones de la entrega del ${deliveredAt}`}
              >
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => setDialog('edit')}>
                <Pencil className="mr-2 size-4" aria-hidden="true" />
                Editar
              </DropdownMenuItem>
              {delivery.hasSignedDocument && (
                <DropdownMenuItem disabled={isUploading} onSelect={() => fileInput.current?.click()}>
                  <FileUp className="mr-2 size-4" aria-hidden="true" />
                  Reemplazar el firmado
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem className="text-destructive" onSelect={() => setDialog('delete')}>
                <Trash2 className="mr-2 size-4" aria-hidden="true" />
                Eliminar
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      {!delivery.hasSignedDocument && (
        <p className="text-pretty text-sm text-amber-700 dark:text-amber-400">
          Falta el formulario firmado.{canEdit && ' Imprimilo, hacelo firmar y subilo.'}
        </p>
      )}

      {canEdit && (
        <div className="flex flex-wrap gap-2">
          {delivery.hasSignedDocument && (
            <DocumentLink href={`${baseUrl}/signed`}>
              <FileCheck2 className="mr-1.5 size-4" aria-hidden="true" />
              Ver firmado
            </DocumentLink>
          )}
          <DocumentLink href={`${baseUrl}/form`}>
            <Printer className="mr-1.5 size-4" aria-hidden="true" />
            Imprimir formulario
          </DocumentLink>
          {!delivery.hasSignedDocument && uploadButton}
          {!delivery.returnedAt && (
            <Button type="button" size="sm" variant="outline" onClick={() => setDialog('return')}>
              <Undo2 className="mr-1.5 size-4" aria-hidden="true" />
              Registrar devolución
            </Button>
          )}
          <input
            ref={fileInput}
            type="file"
            className="hidden"
            accept={Object.keys(SIGNED_DOCUMENT_TYPES).join(',')}
            aria-label={`Formulario firmado de la entrega del ${deliveredAt}`}
            onChange={(event) => {
              const file = event.target.files?.[0];
              // Se limpia para que elegir otra vez el mismo archivo vuelva a disparar el cambio.
              event.target.value = '';
              if (file) void upload(file);
            }}
          />
        </div>
      )}

      {dialog === 'edit' && (
        <KeyDeliveryDialog
          kind={delivery.kind}
          delivery={delivery}
          onClose={() => setDialog(null)}
          onSaved={onChanged}
        />
      )}
      {dialog === 'return' && (
        <KeyReturnDialog delivery={delivery} onClose={() => setDialog(null)} onSaved={onChanged} />
      )}
      <AlertDialog open={dialog === 'delete'} onOpenChange={(open) => !open && !isDeleting && setDialog(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar la entrega del {deliveredAt}?</AlertDialogTitle>
            <AlertDialogDescription>
              {delivery.hasSignedDocument
                ? 'Se borra también el formulario firmado. No se puede deshacer.'
                : 'No se puede deshacer.'}{' '}
              Si el empleado devolvió la llave, usá &quot;Registrar devolución&quot; para conservar el historial.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel type="button" disabled={isDeleting}>
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              type="button"
              className={buttonVariants({ variant: 'destructive' })}
              disabled={isDeleting}
              onClick={(event) => {
                event.preventDefault();
                void remove();
              }}
            >
              {isDeleting ? 'Eliminando...' : 'Eliminar'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </li>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 flex min-h-6 items-center break-words text-sm font-medium tabular-nums">{children}</dd>
    </div>
  );
}

function DocumentLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Button asChild size="sm" variant="outline">
      <a href={href} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    </Button>
  );
}

function StoredPin({ deliveryId, canReveal }: { deliveryId: string; canReveal: boolean }) {
  const [pin, setPin] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const toggle = async () => {
    if (pin !== null) {
      setPin(null);
      return;
    }
    setIsLoading(true);
    try {
      const result = await revealKeyPin(deliveryId);
      if (result.success) setPin(result.pin);
      else toast.error(result.error);
    } catch (error) {
      console.error('Error al leer el PIN:', error);
      toast.error('No se pudo leer el PIN');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <>
      {pin ?? (
        <>
          <span aria-hidden="true">••••</span>
          <span className="sr-only">Guardado, oculto</span>
        </>
      )}
      {canReveal && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="-my-1 ml-1 size-7 text-muted-foreground"
          disabled={isLoading}
          onClick={toggle}
          aria-label={pin === null ? 'Mostrar PIN' : 'Ocultar PIN'}
        >
          {isLoading ? (
            <Loader2 className="size-4 animate-spin" />
          ) : pin === null ? (
            <Eye className="size-4" />
          ) : (
            <EyeOff className="size-4" />
          )}
        </Button>
      )}
    </>
  );
}
