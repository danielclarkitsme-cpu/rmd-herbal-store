// Everything the admin dashboard does goes through this one endpoint: POST /api/admin { action, ... }
import { getJSON, setJSON, updateJSON, all, first, putImage, imageExists, readCustomer, updateCustomer } from '../../lib/db.mjs';
import { getCatalog, getSettings, getCoupons } from '../../lib/catalog.mjs';
import { DEFAULT_SETTINGS, SEED_CATEGORIES } from '../../lib/seed.mjs';
import {
  STATUSES, STATUS_IDS, getOrder, updateOrder, deleteOrder, listOrders, countByStatus, lastDays, dayTotals, chartCounts,
  cashOnTheWay, latestOrders, latestPing,
} from '../../lib/orders.mjs';
import { signToken, requireAdmin, checkPassword } from '../../lib/auth.mjs';
import { mailConfigured, sendMail, ownerEmail } from '../../lib/mail.mjs';
import { shiprocketConfigured, pushOrder } from '../../lib/shiprocket.mjs';
import { env } from '../../lib/env.mjs';
import { handle, json, readBody, fail, clientIp, HttpError, clean, normPhone, isPhone, istDay, slugify, randomId, b64ToBytes } from '../../lib/util.mjs';

// ---------------- dashboard numbers ----------------
async function stats() {
  const days = lastDays(14);
  const today = days[days.length - 1];
  const yesterday = days[days.length - 2];
  const [counts, t, y, cash, chart, latest] = await Promise.all([
    countByStatus(), dayTotals(today), dayTotals(yesterday), cashOnTheWay(), chartCounts(days), latestOrders(8),
  ]);
  const delivered = counts.delivered || 0;
  const rto = counts.rto || 0;
  return {
    counts,
    today: t,
    yesterday: y,
    cashOnTheWay: cash,
    rtoRate: delivered + rto ? Math.round((rto / (delivered + rto)) * 100) : 0,
    chart,
    latest,
    latestId: latest[0]?.id || '',
    config: { email: mailConfigured() || env().MAIL_DRY_RUN === '1', shiprocket: shiprocketConfigured() },
  };
}

// ---------------- products ----------------
function cleanProduct(input, existing = {}) {
  const num = (v, d = 0) => (v === '' || v === null || v === undefined ? d : Math.max(0, Math.round(Number(v) || 0)));
  const title = clean(input.title, 120);
  if (!title) throw new HttpError('Product name is required.');
  const handle = slugify(input.handle || title);
  if (!handle) throw new HttpError('Product link (handle) is required.');
  const price = num(input.price);
  if (!price) throw new HttpError('Price must be more than 0.');
  const variants = (Array.isArray(input.variants) ? input.variants : [])
    .map((v) => ({
      id: slugify(v.id || v.title),
      title: clean(v.title, 60),
      price: num(v.price, price),
      mrp: num(v.mrp, num(input.mrp, price)),
      available: v.available !== false,
    }))
    .filter((v) => v.title && v.id);
  const images = (Array.isArray(input.images) ? input.images : [])
    .map((u) => clean(u, 500))
    .filter((u) => /^(https:\/\/|\/img\/|\/assets\/)/.test(u))
    .slice(0, 12);
  const stock = input.stock === '' || input.stock === null || input.stock === undefined ? null : num(input.stock);
  return {
    ...existing,
    id: existing.id || handle,
    handle,
    oldHandles: [...new Set([...(existing.oldHandles || []), ...(existing.handle && existing.handle !== handle ? [existing.handle] : [])])],
    sku: clean(input.sku, 40) || existing.sku || handle.toUpperCase(),
    title,
    category: clean(input.category, 60),
    price,
    mrp: num(input.mrp, price) || price,
    images,
    description: String(input.description ?? '').slice(0, 4000),
    note: String(input.note ?? '').slice(0, 1000),
    badge: clean(input.badge, 30),
    optionName: clean(input.optionName, 30),
    variants,
    available: input.available !== false,
    stock,
    featured: Boolean(input.featured),
    active: input.active !== false,
    sort: Number.isFinite(Number(input.sort)) ? Number(input.sort) : existing.sort ?? 999,
    updatedAt: new Date().toISOString(),
  };
}

async function saveProduct(input) {
  await getCatalog(); // makes sure the starting catalog exists
  let saved;
  await updateJSON('catalog/products', (list) => {
    const idx = list.findIndex((p) => p.id === input.id);
    const existing = idx >= 0 ? list[idx] : {};
    saved = cleanProduct(input, existing);
    const clash = list.find((p, i) => i !== idx && (p.handle === saved.handle || (p.oldHandles || []).includes(saved.handle)));
    if (clash) throw new HttpError(`Another product already uses the link "${saved.handle}". Choose a different one.`);
    if (idx >= 0) list[idx] = saved;
    else list.push({ ...saved, sort: saved.sort === 999 ? list.length + 1 : saved.sort });
    return list;
  }, []);
  return saved;
}

// ---------------- images ----------------
function parseDataUrl(dataUrl) {
  const m = /^data:(image\/(webp|jpeg|png));base64,(.+)$/.exec(String(dataUrl || ''));
  if (!m) throw new HttpError('Please upload a JPG, PNG or WEBP photo.');
  const bytes = b64ToBytes(m[3]);
  if (bytes.length > 1_800_000) throw new HttpError('Photo is too big. Please use a smaller photo.');
  return { type: m[1], ext: m[2] === 'jpeg' ? 'jpg' : m[2], bytes };
}

async function uploadImage({ dataUrl, smallDataUrl }) {
  const big = parseDataUrl(dataUrl);
  const name = `p-${randomId(14)}`;
  await putImage(`${name}.${big.ext}`, big.type, big.bytes);
  if (smallDataUrl) {
    const sm = parseDataUrl(smallDataUrl);
    await putImage(`${name}-sm.${big.ext}`, sm.type, sm.bytes);
  }
  return { url: `/img/${name}.${big.ext}` };
}

const isShopify = (u) => typeof u === 'string' && u.startsWith('https://cdn.shopify.com/');

async function sha1hex(s) {
  const d = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function importImages() {
  const [products, settings] = await Promise.all([getCatalog(), getSettings()]);
  const urls = new Set();
  for (const p of products) for (const u of p.images || []) if (isShopify(u)) urls.add(u);
  for (const k of ['founderImage', 'heroImage']) if (isShopify(settings[k])) urls.add(settings[k]);
  const todo = [...urls];
  const batch = todo.slice(0, 3);
  const ok = {};
  const errors = [];
  await Promise.all(
    batch.map(async (u) => {
      const base = `s-${(await sha1hex(u)).slice(0, 16)}`;
      try {
        const accept = { accept: 'image/webp,image/*;q=0.8' };
        const res = await fetch(`${u}?width=1100`, { headers: accept });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const type = (res.headers.get('content-type') || 'image/jpeg').split(';')[0];
        const ext = type.includes('webp') ? 'webp' : type.includes('png') ? 'png' : type.includes('avif') ? 'avif' : 'jpg';
        await putImage(`${base}.${ext}`, type, new Uint8Array(await res.arrayBuffer()));
        const small = await fetch(`${u}?width=520`, { headers: accept }).catch(() => null);
        if (small && small.ok) {
          const stype = (small.headers.get('content-type') || type).split(';')[0];
          await putImage(`${base}-sm.${ext}`, stype, new Uint8Array(await small.arrayBuffer()));
        }
        ok[u] = `/img/${base}.${ext}`;
      } catch (err) {
        errors.push(`${u.split('/').pop()}: ${err.message}`);
      }
    })
  );
  if (Object.keys(ok).length) {
    await updateJSON('catalog/products', (list) => {
      for (const p of list) p.images = (p.images || []).map((u) => ok[u] || u);
      return list;
    });
    await updateJSON('settings', (s) => {
      for (const k of ['founderImage', 'heroImage']) {
        const cur = s[k] || settings[k];
        if (ok[cur]) s[k] = ok[cur];
      }
      return s;
    }, {});
  }
  const done = Object.keys(ok).length;
  return { done, remaining: todo.length - done, errors, stop: batch.length > 0 && done === 0 };
}

// ---------------- settings & coupons ----------------
function cleanSettings(input, current) {
  const s = { ...current };
  const str = (k, max = 300) => { if (input[k] !== undefined) s[k] = clean(input[k], max); };
  const num = (k) => { if (input[k] !== undefined) s[k] = Math.max(0, Number(input[k]) || 0); };
  const bool = (k) => { if (input[k] !== undefined) s[k] = Boolean(input[k]); };
  ['storeName', 'founderName', 'announcement', 'deliveryText', 'closedMessage', 'discreetName', 'shiprocketPickup', 'metaPixelId'].forEach((k) => str(k));
  str('returnAddress', 400);
  ['founderImage', 'heroImage'].forEach((k) => str(k, 500));
  if (input.phone !== undefined) s.phone = normPhone(input.phone);
  if (input.whatsapp !== undefined) {
    const w = String(input.whatsapp).replace(/\D/g, '');
    s.whatsapp = w.length === 10 ? '91' + w : w;
  }
  ['email', 'notifyEmail'].forEach((k) => str(k, 120));
  ['shippingFee', 'freeShippingAbove', 'codFee', 'minOrder', 'maxOrdersPerPhonePerDay', 'maxOrdersPerIpPerHour', 'maxQtyPerItem', 'parcelWeightKg', 'parcelLength', 'parcelBreadth', 'parcelHeight'].forEach(num);
  ['storeOpen', 'useDiscreetName'].forEach(bool);
  if (input.firstOrderDiscount) {
    s.firstOrderDiscount = {
      enabled: Boolean(input.firstOrderDiscount.enabled),
      percent: Math.min(90, Math.max(0, Number(input.firstOrderDiscount.percent) || 0)),
      maxAmount: Math.max(0, Number(input.firstOrderDiscount.maxAmount) || 0),
    };
  }
  if (Array.isArray(input.blockedPhones)) s.blockedPhones = [...new Set(input.blockedPhones.map(normPhone).filter(isPhone))];
  if (Array.isArray(input.blockedPincodes)) s.blockedPincodes = [...new Set(input.blockedPincodes.map((p) => String(p).replace(/\D/g, '')).filter((p) => p.length === 6))];
  if (Array.isArray(input.categories)) {
    s.categories = input.categories
      .map((c) => ({ slug: slugify(c.slug || c.name), name: clean(c.name, 60), blurb: clean(c.blurb, 160) }))
      .filter((c) => c.slug && c.name);
    if (!s.categories.length) s.categories = SEED_CATEGORIES;
  }
  return s;
}

function cleanCoupons(list) {
  if (!Array.isArray(list)) throw new HttpError('Coupons must be a list');
  const seen = new Set();
  return list
    .map((c) => ({
      code: clean(c.code, 30).toUpperCase().replace(/\s+/g, ''),
      type: c.type === 'flat' ? 'flat' : 'percent',
      value: Math.max(0, Number(c.value) || 0),
      minOrder: Math.max(0, Number(c.minOrder) || 0),
      maxDiscount: Math.max(0, Number(c.maxDiscount) || 0),
      expires: /^\d{4}-\d{2}-\d{2}$/.test(c.expires || '') ? c.expires : '',
      oncePerPhone: Boolean(c.oncePerPhone),
      active: c.active !== false,
    }))
    .filter((c) => c.code && c.value > 0 && !seen.has(c.code) && seen.add(c.code))
    .map((c) => (c.type === 'percent' ? { ...c, value: Math.min(90, c.value) } : c));
}

// ---------------- customers ----------------
async function listCustomers({ page = 1, q = '' }) {
  const pageSize = 50;
  page = Math.max(1, Number(page) || 1);
  const needle = clean(q, 60).toLowerCase().replace(/[%_]/g, '');
  const w = needle ? 'WHERE search LIKE ?' : '';
  const args = needle ? ['%' + needle + '%'] : [];
  const total = (await first(`SELECT COUNT(*) AS n FROM customers ${w}`, ...args))?.n || 0;
  const rows = await all(`SELECT data FROM customers ${w} ORDER BY last_at DESC LIMIT ? OFFSET ?`, ...args, pageSize, (page - 1) * pageSize);
  const customers = rows.map((r) => JSON.parse(r.data)).map((c) => ({
    phone: c.phone, name: c.name, city: c.city, state: c.state, email: c.email, orders: (c.orders || []).length, placed: c.placed || 0,
    firstAt: c.firstAt, lastAt: c.lastAt, blocked: Boolean(c.blocked), orderIds: (c.orders || []).slice(0, 10),
  }));
  return { customers, total, pages: Math.max(1, Math.ceil(total / pageSize)), page };
}

// ---------------- main ----------------
export const onRequestPost = handle(async (req) => {
  const body = await readBody(req, 6_000_000);
  const action = body.action;

  if (action === 'login') {
    await checkPassword(body.password, clientIp(req));
    return json({ ok: true, token: await signToken() });
  }

  await requireAdmin(req);

  switch (action) {
    case 'check':
      return json({ ok: true });
    case 'ping':
      return json({ ok: true, ...(await latestPing()) });
    case 'stats':
      return json({ ok: true, ...(await stats()) });
    case 'orders':
      return json({ ok: true, statuses: STATUSES, ...(await listOrders(body)) });
    case 'exportOrders': {
      const r = await listOrders({ ...body, pageSize: 100 });
      return json({ ok: true, ...r });
    }
    case 'order': {
      const o = await getOrder(body.id);
      if (!o) return fail('Order not found', 404);
      const cust = await readCustomer(o.customer.phone);
      return json({ ok: true, order: o, customer: cust ? { placed: cust.placed, orders: cust.orders?.length || 0, blocked: cust.blocked } : null, statuses: STATUSES });
    }
    case 'updateOrder':
      return json({ ok: true, order: await updateOrder(clean(body.id, 20), body.changes || {}) });
    case 'bulkStatus': {
      const ids = (body.ids || []).slice(0, 100).map((x) => clean(x, 20));
      if (!STATUS_IDS.includes(body.status)) return fail('Unknown status');
      for (const id of ids) await updateOrder(id, { status: body.status });
      return json({ ok: true, done: ids });
    }
    case 'deleteOrder':
      await deleteOrder(clean(body.id, 20));
      return json({ ok: true });
    case 'resendEmail': {
      const o = await getOrder(body.id);
      if (!o) return fail('Order not found', 404);
      const settings = await getSettings();
      const to = settings.notifyEmail || settings.email;
      const r = await sendMail({ to, ...ownerEmail(o, new URL(req.url).origin) });
      await updateOrder(o.id, { email: { owner: r.ok ? 'sent' : 'failed: ' + r.error } }, 'system');
      return r.ok ? json({ ok: true }) : fail('Email failed: ' + r.error, 502);
    }
    case 'shiprocket': {
      const o = await getOrder(body.id);
      if (!o) return fail('Order not found', 404);
      if (o.shiprocket?.orderId && !body.force) return fail('This order is already in Shiprocket (ID ' + o.shiprocket.orderId + ').', 409);
      const sr = await pushOrder(o, await getSettings());
      const updated = await updateOrder(o.id, { shiprocket: sr, status: o.status === 'new' ? 'confirmed' : undefined }, 'admin');
      return json({ ok: true, order: updated, shiprocket: sr });
    }
    case 'products': {
      const [products, settings] = await Promise.all([getCatalog(), getSettings()]);
      return json({ ok: true, products: [...products].sort((a, b) => (a.sort ?? 999) - (b.sort ?? 999)), categories: settings.categories });
    }
    case 'saveProduct':
      return json({ ok: true, product: await saveProduct(body.product || {}) });
    case 'deleteProduct':
      await updateJSON('catalog/products', (list) => list.filter((p) => p.id !== body.id), []);
      return json({ ok: true });
    case 'reorderProducts': {
      const order = (body.ids || []).map(String);
      await updateJSON('catalog/products', (list) => {
        for (const p of list) { const i = order.indexOf(p.id); if (i >= 0) p.sort = i + 1; }
        return list;
      }, []);
      return json({ ok: true });
    }
    case 'uploadImage':
      return json({ ok: true, ...(await uploadImage(body)) });
    case 'importImages':
      return json({ ok: true, ...(await importImages()) });
    case 'settings':
      return json({ ok: true, settings: await getSettings(), defaults: DEFAULT_SETTINGS });
    case 'saveSettings': {
      const settings = await getSettings();
      const next = await updateJSON('settings', (cur) => cleanSettings(body.settings || {}, { ...settings, ...cur }), {});
      return json({ ok: true, settings: { ...DEFAULT_SETTINGS, ...next } });
    }
    case 'coupons':
      return json({ ok: true, coupons: await getCoupons() });
    case 'saveCoupons': {
      const list = cleanCoupons(body.coupons);
      await setJSON('coupons', list);
      return json({ ok: true, coupons: list });
    }
    case 'customers':
      return json({ ok: true, ...(await listCustomers(body)) });
    case 'blockCustomer': {
      const phone = normPhone(body.phone);
      if (!isPhone(phone)) return fail('Wrong phone number');
      await updateCustomer(phone, (c) => ({ ...c, phone, blocked: Boolean(body.blocked) }), { phone, placed: 0, orders: [], recent: [] });
      return json({ ok: true });
    }
    case 'messages':
      return json({ ok: true, messages: await getJSON('messages', []) });
    case 'testEmail': {
      const settings = await getSettings();
      const to = settings.notifyEmail || settings.email;
      if (!to) return fail('Set a notification email in Settings first.');
      const r = await sendMail({
        to,
        subject: 'Test email from your RMD Herbal website',
        html: '<p>Email is working. New order alerts will come to this inbox.</p>',
        text: 'Email is working. New order alerts will come to this inbox.',
      });
      return r.ok ? json({ ok: true, to }) : fail('Email failed: ' + r.error, 502);
    }
    case 'backup': {
      const part = body.part || 'meta';
      if (part === 'meta') {
        const [settings, products, coupons, messages] = await Promise.all([getSettings(), getCatalog(), getCoupons(), getJSON('messages', [])]);
        return json({ ok: true, settings, products, coupons, messages });
      }
      const page = Math.max(1, Number(body.page) || 1);
      const table = part === 'customers' ? 'customers' : 'orders';
      const orderBy = table === 'orders' ? 'num' : 'phone';
      const rows = await all(`SELECT data FROM ${table} ORDER BY ${orderBy} LIMIT 200 OFFSET ?`, (page - 1) * 200);
      return json({ ok: true, items: rows.map((r) => JSON.parse(r.data)), more: rows.length === 200 });
    }
    case 'debugMails':
      if (env().MAIL_DRY_RUN !== '1') return fail('Not available', 404);
      return json({ ok: true, mails: await getJSON('debug/mails', []) });
    default:
      return fail('Unknown action', 400);
  }
});
