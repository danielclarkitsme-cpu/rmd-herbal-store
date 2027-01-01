import { getCatalog, getSettings, getCoupons, quote } from '../../lib/catalog.mjs';
import { validateCustomer, checkLimits, bumpIp, nextOrderNumber, newOrderShell, saveNewOrder, updateOrder, getOrder } from '../../lib/orders.mjs';
import { ownerEmail, customerEmail, sendMail } from '../../lib/mail.mjs';
import { updateJSON, getJSON, setJSON, cleanupExpired } from '../../lib/db.mjs';
import { handle, json, readBody, fail, clientIp, HttpError, clean } from '../../lib/util.mjs';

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

async function sendOrderEmails(order, settings, siteUrl) {
  const to = settings.notifyEmail || settings.email;
  const jobs = [];
  if (to) jobs.push(sendMail({ to, ...ownerEmail(order, siteUrl), replyTo: order.customer.email || undefined }).then((r) => ['owner', r]));
  if (order.customer.email) {
    jobs.push(sendMail({ to: order.customer.email, ...customerEmail(order, settings, siteUrl), replyTo: settings.email }).then((r) => ['customer', r]));
  }
  const results = await Promise.all(jobs);
  const state = {};
  for (const [who, r] of results) state[who] = r.ok ? 'sent' : 'failed: ' + String(r.error || '').slice(0, 120);
  if (!to) state.owner = 'failed: no notify email set';
  await updateOrder(order.id, { email: state }, 'system').catch((e) => console.error('email state', e));
}

export const onRequestPost = handle(async (req, context) => {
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

  const ip = clientIp(req);
  await checkLimits({ phone: customer.phone, pincode: address.pincode, ip, settings });

  const q = await quote({ items: body.items, phone: customer.phone, coupon: body.coupon }, { products, settings, coupons });
  if (q.minOrderError) return fail(q.minOrderError, 400);

  if (body.expectedTotal !== undefined && Math.round(Number(body.expectedTotal)) !== q.total) {
    return json({ ok: false, error: `The total changed to ₹${q.total}. Please check and place the order again.`, quote: q, priceChanged: true }, 409);
  }

  // Reduce stock only for products where a stock number is entered.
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
  }

  const number = await nextOrderNumber();
  const order = newOrderShell({ number, customer, address, q, note: body.note, ip, ua: req.headers.get('user-agent') });
  await saveNewOrder(order);
  await bumpIp(ip);
  if (clientToken) await setJSON(`tok/${clientToken}`, { id: order.id }, 2 * 86400000);

  // Emails go out after the customer already sees "Order placed".
  const siteUrl = new URL(req.url).origin;
  const emailJob = sendOrderEmails(order, settings, siteUrl);
  if (context.waitUntil) context.waitUntil(emailJob);
  else await emailJob;
  if (Math.random() < 0.05 && context.waitUntil) context.waitUntil(cleanupExpired().catch(() => {}));

  return json({ ok: true, order: publicOrder(order) });
});
