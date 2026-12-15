const toCents = (n: number) => Math.round(n * 100);

/**
 * Los pagos de la OP suman su neto a pagar. Se valida al guardar la orden, pero
 * editar el monto de un cheque ya elegido en una OP en borrador puede descuadrarla
 * después (TKT-915). Tolera un centavo por el redondeo del neto.
 */
export function paymentsMatchNet(order: {
  total_amount: unknown;
  retentions_total: unknown;
  credits_total: unknown;
  net_to_pay: unknown;
  payments: { amount: unknown }[];
}): boolean {
  const net =
    order.net_to_pay != null
      ? Number(order.net_to_pay)
      : Number(order.total_amount) - Number(order.retentions_total) - Number(order.credits_total);
  const paid = order.payments.reduce((acc, p) => acc + Number(p.amount), 0);
  return Math.abs(toCents(paid) - toCents(net)) <= 1;
}
