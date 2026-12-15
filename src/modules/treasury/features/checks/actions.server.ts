'use server';

import { prisma } from '@/shared/lib/prisma';
import { getActionContext } from '@/shared/lib/server-action-context';
import { requirePermission } from '@/shared/lib/permissions';
import { fetchCurrentUser } from '@/shared/actions/auth';
import { revalidatePath } from 'next/cache';
import {
  checkSchema,
  getCheckEditScope,
  getNextStatuses,
  type CheckFormData,
  type CheckStatusValue,
  type CheckTypeValue,
} from '../../shared/check-validators';

interface ChecksFilter {
  type?: CheckTypeValue;
  status?: CheckStatusValue;
}

export async function getChecks(filter: ChecksFilter = {}) {
  const { companyId } = await getActionContext();
  if (!companyId) return [];

  const where: Record<string, unknown> = { company_id: companyId };
  if (filter.type) where.type = filter.type;
  if (filter.status) where.status = filter.status;

  const checks = await prisma.checks.findMany({
    where: where as any,
    orderBy: [{ status: 'asc' }, { due_date: 'asc' }],
    include: {
      customer: { select: { name: true } },
      supplier: { select: { business_name: true } },
      payment_order_payment: { select: { payment_order: { select: { status: true } } } },
    },
  });

  return checks.map((c) => ({ ...c, amount: Number(c.amount) }));
}

export async function createCheck(data: CheckFormData) {
  const { companyId } = await getActionContext();
  if (!companyId) return { data: null, error: 'No company selected' };

  const user = await fetchCurrentUser();
  if (!user?.id) return { data: null, error: 'No autenticado' };

  const parsed = checkSchema.safeParse(data);
  if (!parsed.success) return { data: null, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' };

  try {
    const check = await prisma.checks.create({
      data: {
        company_id: companyId,
        type: parsed.data.type,
        status: 'PORTFOLIO',
        check_number: parsed.data.check_number,
        bank_name: parsed.data.bank_name,
        branch: parsed.data.branch || null,
        account_number: parsed.data.account_number || null,
        amount: parseFloat(parsed.data.amount),
        issue_date: new Date(parsed.data.issue_date),
        due_date: new Date(parsed.data.due_date),
        drawer_name: parsed.data.drawer_name,
        drawer_tax_id: parsed.data.drawer_tax_id || null,
        payee_name: parsed.data.payee_name || null,
        customer_id: parsed.data.customer_id || null,
        supplier_id: parsed.data.supplier_id || null,
        notes: parsed.data.notes || null,
        created_by: user.id,
      },
    });

    revalidatePath('/dashboard/treasury');
    return { data: { ...check, amount: Number(check.amount) }, error: null };
  } catch (error) {
    console.error('Error creating check:', error);
    return { data: null, error: String(error) };
  }
}

/**
 * Edita un cheque mientras no se haya enviado al proveedor (TKT-915, ver
 * getCheckEditScope). Las OP que lo usan guardan copia del número y del monto,
 * así que se actualizan junto con el cheque.
 */
export async function updateCheck(id: string, data: CheckFormData) {
  const { companyId } = await getActionContext();
  if (!companyId) return { data: null, error: 'No company selected' };

  const parsed = checkSchema.safeParse(data);
  if (!parsed.success) return { data: null, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' };

  try {
    await requirePermission('tesoreria.update');
    const current = await prisma.checks.findFirst({
      where: { id, company_id: companyId },
      select: {
        id: true,
        type: true,
        status: true,
        amount: true,
        payment_order_payment: { select: { payment_order: { select: { status: true } } } },
        selected_in_payments: {
          where: { payment_order: { status: 'DRAFT' } },
          select: {
            id: true,
            amount: true,
            payment_order: { select: { id: true, full_number: true, currency: true } },
          },
        },
      },
    });
    if (!current) return { data: null, error: 'Cheque no encontrado' };

    const scope = getCheckEditScope({
      type: current.type,
      status: current.status,
      paymentOrderStatus: current.payment_order_payment?.payment_order.status,
    });
    if (scope === 'NONE') {
      return { data: null, error: 'El cheque ya se envió al proveedor o salió de cartera: no se puede editar' };
    }

    const amount = parseFloat(parsed.data.amount);
    const previousAmount = Number(current.amount);
    const amountChanged = Math.round(amount * 100) !== Math.round(previousAmount * 100);
    if (scope === 'WITHOUT_AMOUNT' && amountChanged) {
      return {
        data: null,
        error: 'El monto no se puede cambiar: el cheque está en una orden de pago confirmada',
      };
    }

    // Solo se arrastra el monto a los pagos en pesos que seguían al cheque: en
    // una OP en dólares el importe del pago está en otra moneda.
    const paymentsToSync = amountChanged
      ? current.selected_in_payments.filter(
          (p) => p.payment_order.currency === 'ARS' && Number(p.amount) === previousAmount
        )
      : [];

    const check = await prisma.$transaction(async (tx) => {
      // El estado va en el where: si la OP se confirmó o se pagó mientras tanto,
      // no se pisa nada.
      const updated = await tx.checks.updateMany({
        where: {
          id,
          company_id: companyId,
          status: current.status,
          ...(scope === 'WITHOUT_AMOUNT'
            ? { payment_order_payment: { payment_order: { status: 'CONFIRMED' } } }
            : {}),
        },
        data: {
          check_number: parsed.data.check_number,
          bank_name: parsed.data.bank_name,
          branch: parsed.data.branch || null,
          account_number: parsed.data.account_number || null,
          issue_date: new Date(parsed.data.issue_date),
          due_date: new Date(parsed.data.due_date),
          drawer_name: parsed.data.drawer_name,
          drawer_tax_id: parsed.data.drawer_tax_id || null,
          notes: parsed.data.notes || null,
          // Con la OP confirmada el beneficiario es su proveedor.
          ...(scope === 'ALL' ? { amount, payee_name: parsed.data.payee_name || null } : {}),
        },
      });
      if (updated.count === 0) {
        throw new Error('El cheque cambió de estado mientras lo editabas. Recargá la página.');
      }

      await tx.payment_order_payments.updateMany({
        where: { check_id: id, payment_order: { status: { in: ['DRAFT', 'CONFIRMED'] } } },
        data: { check_number: parsed.data.check_number },
      });
      if (paymentsToSync.length > 0) {
        await tx.payment_order_payments.updateMany({
          where: { id: { in: paymentsToSync.map((p) => p.id) } },
          data: { amount },
        });
      }

      return tx.checks.findUniqueOrThrow({ where: { id } });
    });

    revalidatePath('/dashboard/treasury');
    const orders = paymentsToSync.map((p) => p.payment_order.full_number);
    return {
      data: { ...check, amount: Number(check.amount) },
      error: null,
      warning:
        orders.length > 0
          ? `Se actualizó el pago en ${orders.join(', ')} (borrador). Editá la orden para ajustar los importes antes de confirmarla.`
          : null,
    };
  } catch (error) {
    console.error('Error updating check:', error);
    return { data: null, error: error instanceof Error ? error.message : String(error) };
  }
}

interface ChangeStatusPayload {
  status: CheckStatusValue;
  bank_account_id?: string | null;
  endorsed_to_name?: string | null;
  endorsed_to_tax_id?: string | null;
  rejection_reason?: string | null;
}

export async function changeCheckStatus(id: string, payload: ChangeStatusPayload) {
  const { companyId } = await getActionContext();
  if (!companyId) return { error: 'No company selected' };

  try {
    const current = await prisma.checks.findFirst({
      where: { id, company_id: companyId },
      select: { id: true, type: true, status: true },
    });
    if (!current) return { error: 'Cheque no encontrado' };

    const next = payload.status;
    const allowed = getNextStatuses(current.type as CheckTypeValue, current.status as CheckStatusValue);
    if (!allowed.includes(next)) {
      return { error: `Transición ${current.status} → ${next} no permitida para cheques ${current.type}` };
    }

    const now = new Date();
    const updates: Record<string, unknown> = { status: next };

    switch (next) {
      case 'DEPOSITED':
        updates.deposited_at = now;
        if (payload.bank_account_id) updates.bank_account_id = payload.bank_account_id;
        break;
      case 'CLEARED':
        updates.cleared_at = now;
        break;
      case 'REJECTED':
        updates.rejected_at = now;
        updates.rejection_reason = payload.rejection_reason || null;
        break;
      case 'ENDORSED':
        updates.endorsed_at = now;
        updates.endorsed_to_name = payload.endorsed_to_name || null;
        updates.endorsed_to_tax_id = payload.endorsed_to_tax_id || null;
        break;
      case 'DELIVERED':
      case 'CASHED':
      case 'VOIDED':
        // no extra fields
        break;
    }

    await prisma.checks.update({ where: { id }, data: updates });
    revalidatePath('/dashboard/treasury');
    return { error: null };
  } catch (error) {
    console.error('Error changing check status:', error);
    return { error: String(error) };
  }
}
