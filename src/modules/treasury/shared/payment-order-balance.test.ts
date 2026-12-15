import { describe, expect, it } from 'vitest';
import { paymentsMatchNet } from './payment-order-balance';

describe('paymentsMatchNet — cuadre al confirmar la OP (TKT-915)', () => {
  const order = { total_amount: 1000, retentions_total: 100, credits_total: 50, net_to_pay: 850 };

  it('acepta pagos que suman el neto', () => {
    expect(paymentsMatchNet({ ...order, payments: [{ amount: 500 }, { amount: 350 }] })).toBe(true);
  });

  it('rechaza si un cheque cambió de monto y la OP no se ajustó', () => {
    expect(paymentsMatchNet({ ...order, payments: [{ amount: 500 }, { amount: 400 }] })).toBe(false);
  });

  it('tolera un centavo de redondeo, no dos', () => {
    expect(paymentsMatchNet({ ...order, payments: [{ amount: 850.01 }] })).toBe(true);
    expect(paymentsMatchNet({ ...order, payments: [{ amount: 850.02 }] })).toBe(false);
  });

  it('sin net_to_pay (órdenes viejas) lo calcula', () => {
    expect(paymentsMatchNet({ ...order, net_to_pay: null, payments: [{ amount: 850 }] })).toBe(true);
  });

  it('una orden cubierta por notas de crédito no tiene pagos', () => {
    expect(
      paymentsMatchNet({ total_amount: 100, retentions_total: 0, credits_total: 100, net_to_pay: 0, payments: [] })
    ).toBe(true);
  });
});
