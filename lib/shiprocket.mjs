// Optional: sends an order to Shiprocket so you don't type it again.
// Needs SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD (an "API user" made in Shiprocket > Settings > API).
import { getJSON, setJSON } from './db.mjs';
import { env } from './env.mjs';
import { HttpError, istDateTime } from './util.mjs';

const BASE = 'https://apiv2.shiprocket.in/v1/external';

export function shiprocketConfigured() {
  return Boolean(env().SHIPROCKET_EMAIL && env().SHIPROCKET_PASSWORD);
}

async function token(force = false) {
  const cached = await getJSON('shiprocket/token');
  if (!force && cached && cached.exp > Date.now()) return cached.token;
  const res = await fetch(`${BASE}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: env().SHIPROCKET_EMAIL, password: env().SHIPROCKET_PASSWORD }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.token) throw new HttpError('Shiprocket login failed. Check SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD (API user).', 502);
  // Shiprocket tokens last 10 days; we refresh after 9.
  await setJSON('shiprocket/token', { token: data.token, exp: Date.now() + 9 * 86400000 });
  return data.token;
}

// Splits the cash amount across items so Shiprocket's COD amount equals our order total exactly.
export function splitPrices(items, total) {
  const gross = items.reduce((s, i) => s + i.price * i.qty, 0) || 1;
  if (Math.round(gross) === Math.round(total)) return items.map((i) => i.price);
  let left = total;
  return items.map((i, idx) => {
    if (idx === items.length - 1) {
      const unit = Math.round((left / i.qty) * 100) / 100;
      return unit;
    }
    const unit = Math.round(((i.price * total) / gross) * 100) / 100;
    left -= unit * i.qty;
    return unit;
  });
}

export function buildPayload(o, settings) {
  const [first, ...rest] = o.customer.name.trim().split(/\s+/);
  const units = splitPrices(o.items, o.total);
  const discreet = settings.useDiscreetName !== false;
  return {
    order_id: o.id,
    order_date: istDateTime(new Date(o.createdAt)),
    pickup_location: env().SHIPROCKET_PICKUP || settings.shiprocketPickup || 'Primary',
    billing_customer_name: first,
    billing_last_name: rest.join(' ') || '.',
    billing_address: o.address.line1,
    billing_address_2: [o.address.line2, o.address.landmark].filter(Boolean).join(', '),
    billing_city: o.address.city,
    billing_pincode: o.address.pincode,
    billing_state: o.address.state,
    billing_country: 'India',
    billing_email: o.customer.email || settings.email,
    billing_phone: o.customer.phone,
    shipping_is_billing: true,
    order_items: o.items.map((i, idx) => ({
      name: discreet ? settings.discreetName || 'Personal Care Product' : `${i.title}${i.variant ? ' - ' + i.variant : ''}`,
      sku: `${i.sku}${i.variantId ? '-' + i.variantId : ''}`.toUpperCase(),
      units: i.qty,
      selling_price: units[idx],
      discount: 0,
      tax: 0,
    })),
    payment_method: 'COD',
    shipping_charges: 0,
    total_discount: 0,
    sub_total: o.total,
    length: Number(settings.parcelLength) || 15,
    breadth: Number(settings.parcelBreadth) || 12,
    height: Number(settings.parcelHeight) || 6,
    weight: Number(settings.parcelWeightKg) || 0.3,
  };
}

export async function pushOrder(o, settings) {
  if (!shiprocketConfigured()) throw new HttpError('Shiprocket is not connected yet. Add SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD in Cloudflare (Settings > Variables and Secrets).', 400);
  const payload = buildPayload(o, settings);
  let t = await token();
  let res = await fetch(`${BASE}/orders/create/adhoc`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${t}` },
    body: JSON.stringify(payload),
  });
  if (res.status === 401) {
    t = await token(true);
    res = await fetch(`${BASE}/orders/create/adhoc`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${t}` },
      body: JSON.stringify(payload),
    });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.order_id) {
    const msg = data.message || (data.errors ? JSON.stringify(data.errors) : `HTTP ${res.status}`);
    throw new HttpError('Shiprocket said: ' + String(msg).slice(0, 300), 502);
  }
  return { orderId: data.order_id, shipmentId: data.shipment_id, status: data.status || '', at: new Date().toISOString() };
}
