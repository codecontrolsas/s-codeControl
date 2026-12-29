'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Fuel, Gauge, Plus, TriangleAlert, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/shared/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { Skeleton } from '@/shared/components/ui/skeleton';
import { fetchEmployeeKeyDeliveries } from '../actions.server';
import { KEY_KINDS, type KeyDelivery, type KeyKind } from '../key-deliveries';
import { KeyDeliveryDialog } from './KeyDeliveryDialog';
import { KeyDeliveryItem } from './KeyDeliveryItem';

const KIND_ICONS: Record<KeyKind, LucideIcon> = { combustible: Fuel, tacografo: Gauge };

interface EmployeeKeysTabProps {
  employeeId: string;
  isActive: boolean;
  canEdit: boolean;
}

/** Llaves de combustible y de tacógrafo entregadas al empleado (tickets 1017 y 1018). */
export function EmployeeKeysTab({ employeeId, isActive, canEdit }: EmployeeKeysTabProps) {
  const queryClient = useQueryClient();
  const queryKey = ['employee-keys', employeeId];
  const { data, isPending, isError, refetch } = useQuery({
    queryKey,
    queryFn: () => fetchEmployeeKeyDeliveries(employeeId),
  });

  if (isError) {
    return (
      <div role="alert" className="flex flex-col items-center gap-3 rounded-xl border py-10 text-center">
        <TriangleAlert className="size-8 text-muted-foreground" aria-hidden="true" />
        <p className="text-sm">No se pudieron cargar las llaves.</p>
        <Button type="button" variant="outline" onClick={() => refetch()}>
          Reintentar
        </Button>
      </div>
    );
  }

  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      {(Object.keys(KEY_KINDS) as KeyKind[]).map((kind) =>
        isPending ? (
          <Skeleton key={kind} className="h-56 rounded-xl" />
        ) : (
          <KeyKindCard
            key={kind}
            kind={kind}
            employeeId={employeeId}
            deliveries={data.filter((delivery) => delivery.kind === kind)}
            canEdit={canEdit}
            canCreate={canEdit && isActive}
            onChanged={() => queryClient.invalidateQueries({ queryKey })}
          />
        )
      )}
    </div>
  );
}

interface KeyKindCardProps {
  kind: KeyKind;
  employeeId: string;
  deliveries: KeyDelivery[];
  canEdit: boolean;
  canCreate: boolean;
  onChanged: () => Promise<void>;
}

function KeyKindCard({ kind, employeeId, deliveries, canEdit, canCreate, onChanged }: KeyKindCardProps) {
  const [isCreating, setIsCreating] = useState(false);
  const Icon = KIND_ICONS[kind];
  const { title } = KEY_KINDS[kind];
  const pending = deliveries.filter((delivery) => !delivery.returnedAt);

  const createButton = canCreate && (
    <Button
      type="button"
      size="sm"
      variant={deliveries.length ? 'outline' : 'default'}
      onClick={() => setIsCreating(true)}
      aria-label={`Registrar entrega: ${title.toLowerCase()}`}
    >
      <Plus className="mr-1.5 size-4" aria-hidden="true" />
      Registrar entrega
    </Button>
  );

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0 p-4 sm:px-5">
        <CardTitle className="flex items-center gap-2 text-base">
          <Icon className="size-5 text-muted-foreground" aria-hidden="true" />
          {title}
        </CardTitle>
        {deliveries.length > 0 && createButton}
      </CardHeader>
      <CardContent className="p-4 pt-0 sm:px-5">
        {deliveries.length > 0 ? (
          <ul className="divide-y border-t">
            {deliveries.map((delivery) => (
              <KeyDeliveryItem key={delivery.id} delivery={delivery} canEdit={canEdit} onChanged={onChanged} />
            ))}
          </ul>
        ) : (
          <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed px-4 py-8 text-center">
            <p className="text-pretty text-sm text-muted-foreground">Todavía no se le entregó esta llave.</p>
            {createButton}
          </div>
        )}
      </CardContent>

      {isCreating && (
        <KeyDeliveryDialog
          kind={kind}
          employeeId={employeeId}
          pendingDeliveries={pending}
          onClose={() => setIsCreating(false)}
          onSaved={onChanged}
        />
      )}
    </Card>
  );
}
