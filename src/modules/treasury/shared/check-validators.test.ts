import { describe, expect, it } from 'vitest';
import { getCheckEditScope } from './check-validators';

describe('getCheckEditScope — editable hasta enviarlo al proveedor (TKT-915)', () => {
  it('en cartera se edita completo, propio o de tercero', () => {
    expect(getCheckEditScope({ type: 'OWN', status: 'PORTFOLIO' })).toBe('ALL');
    expect(getCheckEditScope({ type: 'THIRD_PARTY', status: 'PORTFOLIO' })).toBe('ALL');
  });

  it('con la OP confirmada y sin pagar se edita todo menos el monto', () => {
    expect(getCheckEditScope({ type: 'OWN', status: 'DELIVERED', paymentOrderStatus: 'CONFIRMED' })).toBe(
      'WITHOUT_AMOUNT'
    );
    expect(
      getCheckEditScope({ type: 'THIRD_PARTY', status: 'ENDORSED', paymentOrderStatus: 'CONFIRMED' })
    ).toBe('WITHOUT_AMOUNT');
  });

  it('con la OP pagada no se edita', () => {
    expect(getCheckEditScope({ type: 'OWN', status: 'DELIVERED', paymentOrderStatus: 'PAID' })).toBe('NONE');
    expect(getCheckEditScope({ type: 'THIRD_PARTY', status: 'ENDORSED', paymentOrderStatus: 'PAID' })).toBe('NONE');
  });

  it('entregado o endosado a mano, sin OP, no se edita', () => {
    expect(getCheckEditScope({ type: 'OWN', status: 'DELIVERED' })).toBe('NONE');
    expect(getCheckEditScope({ type: 'THIRD_PARTY', status: 'ENDORSED', paymentOrderStatus: null })).toBe('NONE');
  });

  it('cobrado, depositado o anulado no se edita aunque la OP siga confirmada', () => {
    expect(getCheckEditScope({ type: 'OWN', status: 'CASHED', paymentOrderStatus: 'CONFIRMED' })).toBe('NONE');
    expect(getCheckEditScope({ type: 'OWN', status: 'VOIDED', paymentOrderStatus: 'CONFIRMED' })).toBe('NONE');
    expect(getCheckEditScope({ type: 'THIRD_PARTY', status: 'DEPOSITED' })).toBe('NONE');
  });
});
