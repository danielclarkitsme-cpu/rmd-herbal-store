import { getCatalog, getSettings, getCoupons, quote, saveCatalog } from '../lib/catalog.mjs';
import { validateCustomer, checkLimits, bumpIp, nextOrderNumber, newOrderShell, saveNewOrder, updateOrder, getOrder } from '../lib/orders.mjs';
import { ownerEmail, customerEmail, sendMail } from '../lib/mail.mjs';
import { updateJSON, getJSON, setJSON } from '../lib/db.mjs';
import { handle, json, readBody, fail, clientIp, HttpError, clean } from '../lib/util.mjs';
import { purgeCache } from '@netlify/cache';

function siteUrl(req) {
  return process.env.URL || new URL(req.url).origin;
}

function publicOrder(o) {
  return {
    id: o.id,
    createdAt: o.createdAt,
    items: o.items,
    subtotal: o.subtotal,
    discount: o.discount,
    discountLabel: o.discountLabel,
    shipping: o.shipping,
    codFee: o.codFee,
    total: o.total,
    name: o.customer.name,
    phone: o.customer.phone,
    city: o.address.city,
    pincode: o.address.pincode,
  };
}

export default handle(async (req, context) => {
  if (req.method !== 'POST') return fail('Use POST', 405);
  const body = await readBody(req, 60_000);

  // Bots fill hidden fields; people don't.
  if (body.website) return fail('Order could not be placed.', 400);

  // Same tap twice (slow network) → return the first order instead of making two.
  const clientToken = clean(body.clientToken, 40);
  if (clientToken) {
    const seen = await getJSON(`tok/${clientToken}`);
    if (seen?.id) {
      const existing = await getOrder(seen.id);
      if (existing) return json({ ok: true, order: publicOrder(existing), repeat: true });
    }
  }

  const [products, settings, coupons] = await Promise.all([getCatalog(), getSettings(), getCoupons()]);
  if (settings.storeOpen === false) return fail(settings.closedMessage || 'We are not taking orders right now.', 403);

  const { customer, address, errors } = validateCustomer(body);
  if (Object.keys(errors).length) return json({ ok: false, error: 'Please check the highlighted fields.', fields: errors }, 400);

  const ip = clientIp(req, context);
  await checkLimits({ phone: customer.phone, pincode: address.pincode, ip, settings });

  const q = await quote({ items: body.items, phone: customer.phone, coupon: body.coupon }, { products, settings, coupons });
  if (q.minOrderError) return fail(q.minOrderError, 400);

  // If the customer's screen showed a different total (price changed in the meantime), stop and show the new total.
  if (body.expectedTotal !== undefined && Math.round(Number(body.expectedTotal)) !== q.total) {
    return json({ ok: false, error: `The total changed to ₹${q.total}. Please check and place the order again.`, quote: q, priceChanged: true }, 409);
  }

  // Reduce stock only for products where you have entered a stock number.
  const counted = q.lines.filter((l) => typeof products.find((p) => p.handle === l.handle)?.stock === 'number');
  if (counted.length) {
    await updateJSON('catalog/products', (list) => {
      for (const l of counted) {
        const p = list.find((x) => x.handle === l.handle);
        if (p && typeof p.stock === 'number') {
          if (p.stock < l.qty) throw new HttpError(p.stock > 0 ? `Only ${p.stock} left of ${p.title}.` : `${p.title} just went out of stock.`, 409);
          p.stock -= l.qty;
        }
      }
      return list;
    });
    try { await purgeCache({ tags: ['products'] }); } catch { /* local test or no token */ }
  }

  const number = await nextOrderNumber();
  const order = newOrderShell({ number, customer, address, q, note: body.note, ip, ua: req.headers.get('user-agent') });
  await saveNewOrder(order);
  await bumpIp(ip);
  if (clientToken) await setJSON(`tok/${clientToken}`, { id: order.id, at: Date.now() });

  // Emails: order is already saved, so a mail problem never loses the order.
  const url = siteUrl(req);
  const to = settings.notifyEmail || process.env.NOTIFY_EMAIL || process.env.GMAIL_USER;
  const mails = [];
  if (to) {
    const m = ownerEmail(order, url);
    mails.push(sendMail({ to, ...m, replyTo: order.customer.email || undefined }).then((r) => ['owner', r]));
  }
  if (order.customer.email) {
    const m = customerEmail(order, settings, url);
    mails.push(sendMail({ to: order.customer.email, ...m, replyTo: settings.email }).then((r) => ['customer', r]));
  }
  const results = await Promise.all(mails);
  const emailState = {};
  for (const [who, r] of results) emailState[who] = r.ok ? 'sent' : 'failed: ' + (r.error || '').slice(0, 120);
  if (!to) emailState.owner = 'failed: no notify email set';
  await updateOrder(order.id, { email: emailState }, 'system').catch(() => {});

  return json({ ok: true, order: publicOrder(order) });
});

export const config = { path: '/api/order' };
