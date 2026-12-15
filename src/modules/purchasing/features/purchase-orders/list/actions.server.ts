'use server';

import { prisma } from '@/shared/lib/prisma';
import { getActionContext } from '@/shared/lib/server-action-context';
import { requirePermission } from '@/shared/lib/permissions';
import { createNotification } from '@/shared/services/notifications';
import { fetchCurrentUser } from '@/shared/actions/auth';
import type { DataTableSearchParams } from '@/shared/components/data-table/types';
import {
  parseSearchParams,
  stateToPrismaParams,
  buildFiltersWhere,
  buildTextFiltersWhere,
  buildDateRangeFiltersWhere,
} from '@/shared/components/data-table/helpers';
import { recalcInvoicingStatus } from '@/shared/lib/recalc-invoicing-status';
import {
  buildPurchaseOrderLines,
  EDITABLE_PURCHASE_ORDER_STATUSES,
  isPurchaseOrderEditable,
} from '@/modules/purchasing/shared/purchase-order-edit';
import { purchaseOrderSchema } from '@/modules/purchasing/shared/validators';
import { revalidatePath } from 'next/cache';
import type { z } from 'zod';

// ============================================================
// QUERIES
// ============================================================

export async function getPurchaseOrdersPaginated(searchParams: DataTableSearchParams) {
  const { companyId } = await getActionContext();
  if (!companyId) return { data: [], total: 0 };

  try {
    const state = parseSearchParams(searchParams);
    const { skip, take } = stateToPrismaParams(state);

    const where: Record<string, unknown> = { company_id: companyId };

    if (state.search) {
      where.OR = [
        { full_number: { contains: state.search, mode: 'insensitive' } },
        { supplier: { business_name: { contains: state.search, mode: 'insensitive' } } },
      ];
    }

    const filtersWhere = buildFiltersWhere(state.filters, { status: 'status', invoicing_status: 'invoicing_status' });
    Object.assign(where, filtersWhere);

    const textWhere = buildTextFiltersWhere(state.filters, ['full_number']);
    Object.assign(where, textWhere);

    const supplierFilter = state.filters.supplier?.[0];
    if (supplierFilter) {
      where.supplier = { business_name: { contains: supplierFilter, mode: 'insensitive' } };
    }

    const dateWhere = buildDateRangeFiltersWhere(state.filters, ['issue_date']);
    Object.assign(where, dateWhere);

    const [data, total] = await Promise.all([
      prisma.purchase_orders.findMany({
        where: where as any,
        include: { supplier: { select: { business_name: true, tax_id: true } } },
        skip,
        take,
        orderBy: { created_at: 'desc' },
      }),
      prisma.purchase_orders.count({ where: where as any }),
    ]);

    const formatted = data.map((po) => ({
      ...po,
      exchange_rate: Number(po.exchange_rate),
      subtotal: Number(po.subtotal),
      vat_amount: Number(po.vat_amount),
      total: Number(po.total),
    }));

    return { data: formatted, total };
  } catch (error) {
    console.error('Error fetching purchase orders:', error);
    return { data: [], total: 0 };
  }
}

export async function getPurchaseOrderFacets(): Promise<Record<string, { value: string; count: number }[]>> {
  const { companyId } = await getActionContext();
  if (!companyId) return {};

  try {
    const [statusGroups, invGroups] = await Promise.all([
      prisma.purchase_orders.groupBy({ by: ['status'], where: { company_id: companyId }, _count: true }),
      prisma.purchase_orders.groupBy({ by: ['invoicing_status'], where: { company_id: companyId }, _count: true }),
    ]);

    return {
      status: statusGroups.map((g) => ({ value: g.status, count: g._count })),
      invoicing_status: invGroups.map((g) => ({ value: g.invoicing_status, count: g._count })),
    };
  } catch (error) {
    console.error('Error fetching PO facets:', error);
    return {};
  }
}

export async function getPurchaseOrderById(id: string) {
  const order = await prisma.purchase_orders.findUnique({
    where: { id },
    include: {
      supplier: true,
      lines: { include: { product: { select: { code: true, name: true, unit_of_measure: true } } } },
      installments: true,
      receiving_notes: { select: { id: true, full_number: true, status: true, reception_date: true } },
    },
  });

  if (!order) return null;

  // Merge facturas: FK legacy + derivadas por líneas (multi-OC)
  const linkedInvoices = await getInvoicesByOrderId(id);

  return {
    ...order,
    exchange_rate: Number(order.exchange_rate),
    subtotal: Number(order.subtotal),
    vat_amount: Number(order.vat_amount),
    total: Number(order.total),
    supplier: order.supplier
      ? { ...order.supplier, credit_limit: order.supplier.credit_limit ? Number(order.supplier.credit_limit) : null }
      : null,
    lines: order.lines.map((l) => ({
      ...l,
      quantity: Number(l.quantity),
      unit_cost: Number(l.unit_cost),
      vat_rate: Number(l.vat_rate),
      vat_amount: Number(l.vat_amount),
      subtotal: Number(l.subtotal),
      total: Number(l.total),
      received_qty: Number(l.received_qty),
      invoiced_qty: Number(l.invoiced_qty),
    })),
    purchase_invoices: linkedInvoices,
  };
}

export async function getPurchaseOrderLinesForReceiving(orderId: string) {
  const lines = await prisma.purchase_order_lines.findMany({
    where: { order_id: orderId },
    include: { product: { select: { id: true, code: true, name: true, unit_of_measure: true, track_stock: true } } },
  });

  return lines
    .filter((l) => l.product?.track_stock)
    .map((l) => ({
      ...l,
      quantity: Number(l.quantity),
      received_qty: Number(l.received_qty),
      pending_qty: Number(l.quantity) - Number(l.received_qty),
      unit_cost: Number(l.unit_cost),
      vat_rate: Number(l.vat_rate),
      vat_amount: Number(l.vat_amount),
      subtotal: Number(l.subtotal),
      total: Number(l.total),
      invoiced_qty: Number(l.invoiced_qty),
    }))
    .filter((l) => l.pending_qty > 0);
}

export async function getOrdersForReceiving(supplierId: string) {
  const { companyId } = await getActionContext();
  if (!companyId) return [];

  const orders = await prisma.purchase_orders.findMany({
    where: {
      company_id: companyId,
      supplier_id: supplierId,
      status: { in: ['APPROVED', 'PARTIALLY_RECEIVED'] },
    },
    select: { id: true, full_number: true, total: true, currency: true, issue_date: true },
    orderBy: { created_at: 'desc' },
  });

  return orders.map((o) => ({ ...o, total: Number(o.total) }));
}

export async function getOrdersForInvoicing(supplierId: string) {
  const { companyId } = await getActionContext();
  if (!companyId) return [];

  const orders = await prisma.purchase_orders.findMany({
    where: {
      company_id: companyId,
      supplier_id: supplierId,
      status: { in: ['APPROVED', 'PARTIALLY_RECEIVED', 'COMPLETED'] },
      invoicing_status: { in: ['NOT_INVOICED', 'PARTIALLY_INVOICED'] },
    },
    select: {
      id: true,
      full_number: true,
      total: true,
      currency: true,
      exchange_rate: true,
      issue_date: true,
      status: true,
      invoicing_status: true,
    },
    orderBy: { created_at: 'desc' },
  });

  return orders.map((o) => ({ ...o, total: Number(o.total), exchange_rate: Number(o.exchange_rate) }));
}

export async function getPurchaseOrderLinesForInvoicing(orderId: string) {
  const lines = await prisma.purchase_order_lines.findMany({
    where: { order_id: orderId },
    include: { product: { select: { id: true, code: true, name: true } } },
  });

  return lines
    .map((l) => ({
      ...l,
      quantity: Number(l.quantity),
      invoiced_qty: Number(l.invoiced_qty),
      pending_qty: Number(l.quantity) - Number(l.invoiced_qty),
      unit_cost: Number(l.unit_cost),
      vat_rate: Number(l.vat_rate),
      vat_amount: Number(l.vat_amount),
      subtotal: Number(l.subtotal),
      total: Number(l.total),
      received_qty: Number(l.received_qty),
    }))
    .filter((l) => l.pending_qty > 0);
}

export async function getPurchaseOrderLinesForInvoicingBulk(orderIds: string[]) {
  if (orderIds.length === 0) return [];

  const lines = await prisma.purchase_order_lines.findMany({
    where: { order_id: { in: orderIds } },
    include: {
      product: { select: { id: true, code: true, name: true } },
      order: { select: { id: true, full_number: true, currency: true } },
    },
  });

  return lines
    .map((l) => ({
      ...l,
      quantity: Number(l.quantity),
      invoiced_qty: Number(l.invoiced_qty),
      pending_qty: Number(l.quantity) - Number(l.invoiced_qty),
      unit_cost: Number(l.unit_cost),
      vat_rate: Number(l.vat_rate),
      vat_amount: Number(l.vat_amount),
      subtotal: Number(l.subtotal),
      total: Number(l.total),
      order_id: l.order_id,
      order_full_number: l.order?.full_number ?? '',
      order_currency: l.order?.currency ?? 'ARS',
    }))
    .filter((l) => l.pending_qty > 0);
}

/**
 * Devuelve las facturas asociadas a una OC, uniendo:
 *  - Las que tienen la FK legacy `purchase_order_id = orderId`
 *  - Las multi-OC que tienen líneas con `purchase_order_line.order_id = orderId`
 */
export async function getInvoicesByOrderId(orderId: string) {
  const invoices = await prisma.purchase_invoices.findMany({
    where: {
      OR: [
        { purchase_order_id: orderId },
        { lines: { some: { purchase_order_line: { order_id: orderId } } } },
      ],
    },
    select: { id: true, full_number: true, status: true, total: true, currency: true },
    orderBy: { created_at: 'desc' },
  });

  return invoices.map((inv) => ({ ...inv, total: Number(inv.total) }));
}

// ============================================================
// MUTATIONS
// ============================================================

export async function createPurchaseOrder(data: {
  supplier_id: string;
  issue_date: string;
  expected_delivery_date?: string;
  payment_conditions?: string;
  delivery_address?: string;
  delivery_notes?: string;
  notes?: string;
  currency?: 'ARS' | 'USD';
  exchange_rate?: number;
  lines: { product_id?: string; description: string; quantity: number; unit_cost: number; vat_rate: number }[];
}) {
  const { companyId } = await getActionContext();
  if (!companyId) throw new Error('No company selected');

  try {
    await requirePermission('compras.create');
    const currency = data.currency ?? 'ARS';
    const exchangeRate = currency === 'ARS' ? 1 : Number(data.exchange_rate);
    if (currency !== 'ARS' && !(exchangeRate > 1)) {
      return { data: null, error: 'Ingresá el tipo de cambio de la orden' };
    }
    // Auto-generate number
    const lastOrder = await prisma.purchase_orders.findFirst({
      where: { company_id: companyId },
      orderBy: { number: 'desc' },
      select: { number: true },
    });
    const nextNumber = (lastOrder?.number || 0) + 1;
    const fullNumber = `OC-${String(nextNumber).padStart(5, '0')}`;

    const { lines, subtotal, vatAmount, total } = buildPurchaseOrderLines(data.lines);

    const order = await prisma.purchase_orders.create({
      data: {
        company_id: companyId,
        supplier_id: data.supplier_id,
        number: nextNumber,
        full_number: fullNumber,
        issue_date: new Date(data.issue_date),
        expected_delivery_date: data.expected_delivery_date ? new Date(data.expected_delivery_date) : null,
        payment_conditions: data.payment_conditions || null,
        delivery_address: data.delivery_address || null,
        delivery_notes: data.delivery_notes || null,
        notes: data.notes || null,
        currency,
        exchange_rate: exchangeRate,
        subtotal,
        vat_amount: vatAmount,
        total,
        lines: { create: lines },
      },
    });

    revalidatePath('/dashboard/purchasing');
    return { data: order, error: null };
  } catch (error) {
    console.error('Error creating purchase order:', error);
    return { data: null, error: String(error) };
  }
}

/** Comprobantes imputados a la OC: atan su proveedor y su moneda. */
async function countOrderImputations(orderId: string) {
  const [invoices, expenses] = await Promise.all([
    prisma.purchase_invoices.count({ where: { purchase_order_id: orderId, status: { not: 'CANCELLED' } } }),
    prisma.expenses.count({ where: { purchase_order_id: orderId, status: { not: 'CANCELLED' } } }),
  ]);
  return invoices + expenses;
}

/** OC para el formulario de edición, o null si no existe en la empresa activa. */
export async function getPurchaseOrderForEdit(id: string) {
  const { companyId } = await getActionContext();
  if (!companyId) return null;

  const order = await prisma.purchase_orders.findFirst({
    where: { id, company_id: companyId },
    include: {
      supplier: { select: { id: true, code: true, business_name: true } },
      lines: { include: { product: { select: { id: true, code: true, name: true, unit_of_measure: true } } } },
    },
  });
  if (!order) return null;

  const toDateInput = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : '');
  return {
    id: order.id,
    full_number: order.full_number,
    status: order.status,
    supplier: order.supplier,
    /** Con comprobantes imputados no se puede cambiar el proveedor ni la moneda. */
    has_imputations: (await countOrderImputations(id)) > 0,
    products: order.lines.flatMap((l) =>
      l.product ? [{ ...l.product, cost_price: Number(l.unit_cost), vat_rate: Number(l.vat_rate) }] : []
    ),
    values: {
      supplier_id: order.supplier_id,
      issue_date: toDateInput(order.issue_date),
      expected_delivery_date: toDateInput(order.expected_delivery_date),
      payment_conditions: order.payment_conditions ?? '',
      delivery_address: order.delivery_address ?? '',
      delivery_notes: order.delivery_notes ?? '',
      notes: order.notes ?? '',
      currency: order.currency as 'ARS' | 'USD',
      exchange_rate: Number(order.exchange_rate),
      lines: order.lines.map((l) => ({
        product_id: l.product_id ?? '',
        description: l.description,
        quantity: Number(l.quantity),
        unit_cost: Number(l.unit_cost),
        vat_rate: Number(l.vat_rate),
      })),
    },
  };
}

/**
 * Edita una OC que todavía no se envió al proveedor (TKT-915): en borrador o
 * pendiente de aprobación. Conserva número y estado.
 */
export async function updatePurchaseOrder(id: string, data: z.input<typeof purchaseOrderSchema>) {
  const { companyId } = await getActionContext();
  if (!companyId) return { error: 'No company selected' };

  const parsed = purchaseOrderSchema.safeParse(data);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Datos inválidos' };
  const values = parsed.data;

  try {
    await requirePermission('compras.update');
    const current = await prisma.purchase_orders.findFirst({
      where: { id, company_id: companyId },
      select: { status: true, supplier_id: true, currency: true },
    });
    if (!current) return { error: 'Orden de compra no encontrada' };
    if (!isPurchaseOrderEditable(current.status)) {
      return { error: 'La orden ya fue aprobada o cancelada: no se puede editar' };
    }

    const supplierChanged = values.supplier_id !== current.supplier_id;
    const imputations = await countOrderImputations(id);
    if (imputations > 0 && (supplierChanged || values.currency !== current.currency)) {
      return {
        error: 'La orden tiene facturas o gastos imputados: desvinculalos para cambiar el proveedor o la moneda',
      };
    }
    if (supplierChanged) {
      const supplier = await prisma.suppliers.findFirst({
        where: { id: values.supplier_id, company_id: companyId },
        select: { id: true },
      });
      if (!supplier) return { error: 'El proveedor no existe' };
    }

    const { lines, subtotal, vatAmount, total } = buildPurchaseOrderLines(values.lines);

    await prisma.$transaction(async (tx) => {
      // El estado va en el where: si la aprobaron mientras se editaba, el
      // proveedor ya recibió la versión anterior y no se pisa.
      const updated = await tx.purchase_orders.updateMany({
        where: { id, company_id: companyId, status: { in: [...EDITABLE_PURCHASE_ORDER_STATUSES] } },
        data: {
          supplier_id: values.supplier_id,
          issue_date: new Date(values.issue_date),
          expected_delivery_date: values.expected_delivery_date ? new Date(values.expected_delivery_date) : null,
          payment_conditions: values.payment_conditions || null,
          delivery_address: values.delivery_address || null,
          delivery_notes: values.delivery_notes || null,
          notes: values.notes || null,
          currency: values.currency,
          exchange_rate: values.currency === 'ARS' ? 1 : values.exchange_rate,
          subtotal,
          vat_amount: vatAmount,
          total,
        },
      });
      if (updated.count === 0) {
        throw new Error('La orden cambió de estado mientras la editabas. Recargá la página.');
      }

      // Las líneas se rehacen enteras: remitos y facturas recién se vinculan a
      // ellas con la OC aprobada. Si alguna ya lo estuviera, no se tocan.
      const line = { purchase_order_line: { order_id: id } };
      const linked =
        (await tx.receiving_note_lines.count({ where: line })) + (await tx.purchase_invoice_lines.count({ where: line }));
      if (linked > 0) throw new Error('La orden tiene remitos o facturas vinculados a sus líneas: no se puede editar');

      await tx.purchase_order_lines.deleteMany({ where: { order_id: id } });
      await tx.purchase_order_lines.createMany({ data: lines.map((l) => ({ ...l, order_id: id })) });
    });

    if (imputations > 0) await recalcInvoicingStatus(id);

    revalidatePath('/dashboard/purchasing');
    revalidatePath(`/dashboard/purchasing/orders/${id}`);
    return { error: null };
  } catch (error) {
    console.error('Error updating purchase order:', error);
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

export async function submitForApproval(id: string) {
  try {
    await requirePermission('compras.update');
    const order = await prisma.purchase_orders.update({
      where: { id, status: 'DRAFT' },
      data: { status: 'PENDING_APPROVAL' },
      include: { supplier: { select: { business_name: true } } },
    });
    revalidatePath('/dashboard/purchasing');

    // Notificar a usuarios con compras.approve (excepto al que envió).
    const user = await fetchCurrentUser();
    await createNotification({
      typeCode: 'purchase_orders.pending_approval',
      companyId: order.company_id,
      metadata: {
        number: order.full_number,
        supplier: order.supplier?.business_name ?? '',
        purchaseOrderId: order.id,
      },
      excludeProfileIds: user?.id ? [user.id] : [],
    });

    return { error: null };
  } catch (error) {
    console.error('Error submitting for approval:', error);
    return { error: String(error) };
  }
}

type ApprovePurchaseOrderEmailStatus = 'SENT' | 'NO_EMAIL' | 'FAILED';

type ApprovePurchaseOrderResult = {
  error: string | null;
  emailStatus?: ApprovePurchaseOrderEmailStatus;
  errorMessage?: string;
};

export async function approvePurchaseOrder(id: string): Promise<ApprovePurchaseOrderResult> {
  try {
    await requirePermission('compras.approve');
    const { companyId } = await getActionContext();

    // Solo enviamos mail si la transición efectivamente ocurre (PENDING_APPROVAL -> APPROVED).
    const updated = await prisma.purchase_orders.updateMany({
      where: { id, status: 'PENDING_APPROVAL' },
      data: { status: 'APPROVED', approved_at: new Date() },
    });

    if (updated.count === 0) {
      return { error: 'No se pudo aprobar la orden (estado no válido)' };
    }

    revalidatePath('/dashboard/purchasing');

    if (!companyId) {
      return { error: null, emailStatus: 'FAILED', errorMessage: 'Sin empresa activa' };
    }

    // Enviar mail al proveedor con PDF adjunto. No bloquear si falla.
    const { sendPurchaseOrderApprovedEmail } = await import(
      '../shared/email/sendPurchaseOrderApprovedEmail'
    );

    try {
      const result = await sendPurchaseOrderApprovedEmail(id, companyId);
      return { error: null, emailStatus: result.status, errorMessage: result.errorMessage };
    } catch (mailError) {
      console.error('Error enviando mail de aprobación de OC:', mailError);
      return {
        error: null,
        emailStatus: 'FAILED',
        errorMessage:
          mailError instanceof Error ? mailError.message : 'Error desconocido enviando mail',
      };
    }
  } catch (error) {
    console.error('Error approving PO:', error);
    return { error: String(error) };
  }
}

export async function rejectPurchaseOrder(id: string) {
  try {
    await requirePermission('compras.approve');
    await prisma.purchase_orders.update({
      where: { id, status: 'PENDING_APPROVAL' },
      data: { status: 'DRAFT', approved_by: null, approved_at: null },
    });
    revalidatePath('/dashboard/purchasing');
    return { error: null };
  } catch (error) {
    console.error('Error rejecting PO:', error);
    return { error: String(error) };
  }
}

export async function cancelPurchaseOrder(id: string) {
  try {
    await requirePermission('compras.update');
    await prisma.purchase_orders.update({
      where: { id },
      data: { status: 'CANCELLED' },
    });
    revalidatePath('/dashboard/purchasing');
    return { error: null };
  } catch (error) {
    console.error('Error cancelling PO:', error);
    return { error: String(error) };
  }
}

export async function deletePurchaseOrder(id: string) {
  try {
    await requirePermission('compras.delete');
    await prisma.purchase_orders.delete({ where: { id } });
    revalidatePath('/dashboard/purchasing');
    return { error: null };
  } catch (error) {
    console.error('Error deleting PO:', error);
    return { error: String(error) };
  }
}

// Helper: update PO status based on received quantities
export async function updatePurchaseOrderStatus(orderId: string) {
  const lines = await prisma.purchase_order_lines.findMany({ where: { order_id: orderId } });

  const allReceived = lines.every((l) => Number(l.received_qty) >= Number(l.quantity));
  const someReceived = lines.some((l) => Number(l.received_qty) > 0);

  let newStatus: 'APPROVED' | 'PARTIALLY_RECEIVED' | 'COMPLETED' = 'APPROVED';
  if (allReceived) newStatus = 'COMPLETED';
  else if (someReceived) newStatus = 'PARTIALLY_RECEIVED';

  await prisma.purchase_orders.update({
    where: { id: orderId },
    data: { status: newStatus },
  });
}
