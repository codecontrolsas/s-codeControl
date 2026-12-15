const round3 = (n: number) => Math.round(n * 1000) / 1000;

/**
 * Estados en los que la OC se puede editar (TKT-915). Al aprobarla sale el mail
 * al proveedor, así que desde ahí queda cerrada.
 */
export const EDITABLE_PURCHASE_ORDER_STATUSES = ['DRAFT', 'PENDING_APPROVAL'] as const;

export function isPurchaseOrderEditable(status: string): boolean {
  return (EDITABLE_PURCHASE_ORDER_STATUSES as readonly string[]).includes(status);
}

export interface PurchaseOrderLineInput {
  product_id?: string;
  description: string;
  quantity: number;
  unit_cost: number;
  vat_rate: number;
}

/** Importes de las líneas y totales de la OC, en la moneda de la orden. */
export function buildPurchaseOrderLines(input: PurchaseOrderLineInput[]) {
  const lines = input.map((line) => {
    const subtotal = line.quantity * line.unit_cost;
    const vatAmount = subtotal * (line.vat_rate / 100);
    return {
      product_id: line.product_id || null,
      description: line.description,
      quantity: line.quantity,
      unit_cost: line.unit_cost,
      vat_rate: line.vat_rate,
      vat_amount: round3(vatAmount),
      subtotal: round3(subtotal),
      total: round3(subtotal + vatAmount),
    };
  });

  return {
    lines,
    subtotal: lines.reduce((sum, l) => sum + l.subtotal, 0),
    vatAmount: lines.reduce((sum, l) => sum + l.vat_amount, 0),
    total: lines.reduce((sum, l) => sum + l.total, 0),
  };
}
