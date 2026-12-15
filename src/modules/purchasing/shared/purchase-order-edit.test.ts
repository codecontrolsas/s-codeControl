import { describe, expect, it } from 'vitest';
import { buildPurchaseOrderLines, isPurchaseOrderEditable } from './purchase-order-edit';

describe('isPurchaseOrderEditable (TKT-915)', () => {
  it('se edita en borrador y pendiente de aprobación', () => {
    expect(isPurchaseOrderEditable('DRAFT')).toBe(true);
    expect(isPurchaseOrderEditable('PENDING_APPROVAL')).toBe(true);
  });

  it('desde la aprobación (cuando sale el mail al proveedor) ya no', () => {
    for (const status of ['APPROVED', 'PARTIALLY_RECEIVED', 'COMPLETED', 'CANCELLED']) {
      expect(isPurchaseOrderEditable(status)).toBe(false);
    }
  });
});

describe('buildPurchaseOrderLines', () => {
  it('calcula importes por línea y totales', () => {
    const { lines, subtotal, vatAmount, total } = buildPurchaseOrderLines([
      { product_id: '', description: 'A', quantity: 2, unit_cost: 500, vat_rate: 21 },
      { product_id: 'p1', description: 'B', quantity: 1.5, unit_cost: 10, vat_rate: 10.5 },
    ]);
    expect(lines[0]).toMatchObject({ product_id: null, subtotal: 1000, vat_amount: 210, total: 1210 });
    expect(lines[1]).toMatchObject({ product_id: 'p1', subtotal: 15, vat_amount: 1.575, total: 16.575 });
    expect(subtotal).toBe(1015);
    expect(vatAmount).toBeCloseTo(211.575);
    expect(total).toBeCloseTo(1226.575);
  });
});
