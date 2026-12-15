import PurchaseOrderForm from '@/modules/purchasing/features/purchase-orders/create/components/PurchaseOrderForm';
import { getPurchaseOrderForEdit } from '@/modules/purchasing/features/purchase-orders/list/actions.server';
import { isPurchaseOrderEditable } from '@/modules/purchasing/shared/purchase-order-edit';
import { getSuppliersByCompany } from '@/modules/suppliers/features/list/actions.server';
import { getProductsByCompany } from '@/modules/products/features/list/actions.server';
import { getLatestExchangeRate } from '@/shared/actions/exchange-rates';
import { notFound, redirect } from 'next/navigation';

/** Suma las opciones que usa la orden y ya no están activas, para que el select las muestre. */
function withCurrent<T extends { id: string }>(options: T[], current: T[]): T[] {
  const byId = new Map([...current, ...options].map((o) => [o.id, o]));
  return [...byId.values()];
}

export default async function EditPurchaseOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [order, suppliers, products, latestUsdRate] = await Promise.all([
    getPurchaseOrderForEdit(id),
    getSuppliersByCompany(),
    getProductsByCompany(),
    getLatestExchangeRate('USD'),
  ]);

  if (!order) return notFound();
  if (!isPurchaseOrderEditable(order.status)) redirect(`/dashboard/purchasing/orders/${id}`);

  return (
    <div className="max-w-5xl">
      <h1 className="text-2xl font-bold mb-6">Editar orden de compra {order.full_number}</h1>
      <PurchaseOrderForm
        suppliers={withCurrent(
          suppliers.map((s) => ({ id: s.id, code: s.code, business_name: s.business_name })),
          [order.supplier]
        )}
        products={withCurrent(
          products.map((p) => ({
            id: p.id,
            code: p.code,
            name: p.name,
            unit_of_measure: p.unit_of_measure,
            cost_price: Number(p.cost_price),
            vat_rate: Number(p.vat_rate),
          })),
          order.products
        )}
        latestUsdRate={latestUsdRate?.valor ?? null}
        order={{ id: order.id, values: order.values, has_imputations: order.has_imputations }}
      />
    </div>
  );
}
