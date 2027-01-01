import { getOrder, statusLabel } from '../lib/orders.mjs';
import { handle, json, readBody, fail, normPhone, clean } from '../lib/util.mjs';

export default handle(async (req) => {
  if (req.method !== 'POST') return fail('Use POST', 405);
  const body = await readBody(req, 5_000);
  const id = clean(body.orderId, 20).toUpperCase().replace(/\s+/g, '');
  const phone = normPhone(body.phone);
  const o = id ? await getOrder(id.startsWith('RMD') ? id : 'RMD' + id) : null;
  if (!o || o.customer.phone !== phone) {
    return json({ ok: false, error: 'We could not find an order with this order number and mobile number.' }, 404);
  }
  return json({
    ok: true,
    order: {
      id: o.id,
      createdAt: o.createdAt,
      status: o.status,
      statusLabel: statusLabel(o.status),
      items: o.items.map((i) => ({ title: i.title, variant: i.variant, qty: i.qty, lineTotal: i.lineTotal, image: i.image })),
      total: o.total,
      discount: o.discount,
      shipping: o.shipping,
      codFee: o.codFee,
      city: o.address.city,
      pincode: o.address.pincode,
      tracking: o.tracking?.awb ? o.tracking : null,
      history: o.history.filter((h) => h.by !== 'system').map((h) => ({ at: h.at, status: h.status, label: statusLabel(h.status) })),
    },
  });
});

export const config = { path: '/api/track' };
