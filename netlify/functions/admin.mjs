// Everything the admin dashboard does goes through this one endpoint: POST /api/admin { action, ... }
import { createHash } from 'node:crypto';
import { purgeCache } from '@netlify/cache';
import { db, getJSON, setJSON, updateJSON, listKeys } from '../lib/db.mjs';
import { getCatalog, getSettings, getCoupons } from '../lib/catalog.mjs';
import { DEFAULT_SETTINGS, SEED_CATEGORIES } from '../lib/seed.mjs';
import {
  STATUSES, STATUS_IDS, getOrder, updateOrder, deleteOrder, orderIds, loadOrders, countByStatus, lastDays, statusLabel,
} from '../lib/orders.mjs';
import { signToken, requireAdmin, checkPassword } from '../lib/auth.mjs';
import { mailConfigured, sendMail, ownerEmail } from '../lib/mail.mjs';
import { shiprocketConfigured, pushOrder } from '../lib/shiprocket.mjs';
import { handle, json, readBody, fail, clientIp, HttpError, clean, normPhone, isPhone, istDay, istPretty, slugify, randomId } from '../lib/util.mjs';

const purge = async () => {
  try { await purgeCache({ tags: ['products'] }); } catch { /* not on Netlify */ }
};

// ---------------- orders ----------------
async function listOrders({ status = 'all', page = 1, pageSize = 30, q = '', from = '', to = '' }) {
  page = Math.max(1, Number(page) || 1);
  pageSize = Math.min(100, Math.max(5, Number(pageSize) || 30));
  const query = clean(q, 80);
  let ids;
  if (query) {
    const digits = query.replace(/\D/g, '');
    if (/^(rmd)?\s*\d{3,7}$/i.test(query)) {
      const o = await getOrder('RMD' + digits);
      return { orders: o ? [o] : [], total: o ? 1 : 0, page: 1, pages: 1 };
    }
    if (isPhone(normPhone(query))) {
      const c = await getJSON(`cust/${normPhone(query)}`);
      ids = c?.orders || [];
    } else {
      const recent = await loadOrders((await orderIds('idx/all/')).slice(0, 600));
      const needle = query.toLowerCase();
      const hits = recent.filter((o) =>
        [o.customer.name, o.customer.email, o.address.city, o.address.pincode, o.tracking?.awb].join(' ').toLowerCase().includes(needle)
      );
      return { orders: hits.slice(0, 100), total: hits.length, page: 1, pages: 1 };
    }
  } else if (from || to) {
    const days = dayRange(from, to);
    const sets = await Promise.all(days.map((d) => orderIds(`idx/d/${d}/`)));
    ids = sets.flat();
    if (status !== 'all') {
      const inStatus = new Set(await orderIds(`idx/s/${status}/`));
      ids = ids.filter((id) => inStatus.has(id));
    }
    ids.sort((a, b) => Number(b.replace(/\D/g, '')) - Number(a.replace(/\D/g, '')));
  } else {
    ids = await orderIds(status === 'all' ? 'idx/all/' : `idx/s/${status}/`);
  }
  const total = ids.length;
  const slice = ids.slice((page - 1) * pageSize, page * pageSize);
  let orders = await loadOrders(slice);
  if (query && status !== 'all') orders = orders.filter((o) => o.status === status);
  return { orders, total, page, pages: Math.max(1, Math.ceil(total / pageSize)) };
}

function dayRange(from, to) {
  const start = /^\d{4}-\d{2}-\d{2}$/.test(from) ? from : istDay(new Date(Date.now() - 29 * 86400000));
  const end = /^\d{4}-\d{2}-\d{2}$/.test(to) ? to : istDay();
  const out = [];
  let d = new Date(start + 'T00:00:00Z');
  const stop = new Date(end + 'T00:00:00Z');
  while (d <= stop && out.length < 400) {
    out.push(d.toISOString().slice(0, 10));
    d = new Date(d.getTime() + 86400000);
  }
  return out;
}

async function stats() {
  const today = istDay();
  const yesterday = istDay(new Date(Date.now() - 86400000));
  const days = lastDays(14);
  const [counts, perDay, shippedIds, latestIds] = await Promise.all([
    countByStatus(),
    Promise.all(days.map(async (d) => ({ day: d, ids: await orderIds(`idx/d/${d}/`) }))),
    orderIds('idx/s/shipped/'),
    orderIds('idx/all/'),
  ]);
  const todayIds = perDay.find((x) => x.day === today)?.ids || [];
  const yIds = perDay.find((x) => x.day === yesterday)?.ids || [];
  const [todayOrders, yOrders, shipped, latest] = await Promise.all([
    loadOrders(todayIds),
    loadOrders(yIds),
    loadOrders(shippedIds.slice(0, 300)),
    loadOrders(latestIds.slice(0, 8)),
  ]);
  const value = (list) => list.filter((o) => o.status !== 'cancelled').reduce((s, o) => s + o.total, 0);
  const delivered = counts.delivered || 0;
  const rto = counts.rto || 0;
  return {
    counts,
    today: { orders: todayOrders.length, value: value(todayOrders) },
    yesterday: { orders: yOrders.length, value: value(yOrders) },
    cashOnTheWay: value(shipped),
    rtoRate: delivered + rto ? Math.round((rto / (delivered + rto)) * 100) : 0,
    chart: perDay.map((x) => ({ day: x.day, orders: x.ids.length })),
    latest,
    latestId: latestIds[0] || '',
    config: { email: mailConfigured() || process.env.MAIL_DRY_RUN === '1', shiprocket: shiprocketConfigured() },
  };
}

function csvCell(v) {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

async function exportCsv(params, settings) {
  const { orders } = await listOrders({ ...params, page: 1, pageSize: 100000 });
  const all = params.q ? orders : orders;
  const discreet = settings.useDiscreetName !== false;
  const header = [
    'Order ID', 'Order Date (IST)', 'Status', 'Payment Method', 'Customer Name', 'Mobile', 'Alternate Mobile', 'Email',
    'Address Line 1', 'Address Line 2', 'Landmark', 'City', 'State', 'Pincode', 'Country',
    'Product Name (on label)', 'Actual Product', 'SKU', 'Quantity', 'Unit Price', 'Line Total',
    'Order Subtotal', 'Discount', 'Shipping', 'COD Fee', 'COD Amount To Collect',
    'Weight (kg)', 'Length (cm)', 'Breadth (cm)', 'Height (cm)', 'Courier', 'AWB', 'Admin Note',
  ];
  const rows = [header.join(',')];
  for (const o of all) {
    for (const i of o.items) {
      rows.push([
        o.id, istPretty(o.createdAt), statusLabel(o.status), 'COD', o.customer.name, o.customer.phone, o.customer.altPhone, o.customer.email,
        o.address.line1, o.address.line2, o.address.landmark, o.address.city, o.address.state, o.address.pincode, 'India',
        discreet ? settings.discreetName : `${i.title}${i.variant ? ' - ' + i.variant : ''}`, `${i.title}${i.variant ? ' - ' + i.variant : ''}`,
        `${i.sku}${i.variantId ? '-' + i.variantId : ''}`.toUpperCase(), i.qty, i.price, i.lineTotal,
        o.subtotal, o.discount, o.shipping, o.codFee, o.total,
        settings.parcelWeightKg, settings.parcelLength, settings.parcelBreadth, settings.parcelHeight,
        o.tracking?.courier, o.tracking?.awb, o.adminNote,
      ].map(csvCell).join(','));
    }
  }
  return { csv: '\uFEFF' + rows.join('\r\n'), count: all.length };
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
  await purge();
  return saved;
}

// ---------------- images ----------------
function parseDataUrl(dataUrl) {
  const m = /^data:(image\/(webp|jpeg|png));base64,(.+)$/.exec(String(dataUrl || ''));
  if (!m) throw new HttpError('Please upload a JPG, PNG or WEBP photo.');
  const bytes = Buffer.from(m[3], 'base64');
  if (bytes.length > 2_500_000) throw new HttpError('Photo is too big. Please use a photo under 2.5 MB.');
  return { type: m[1], ext: m[2] === 'jpeg' ? 'jpg' : m[2], buf: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) };
}

async function uploadImage({ dataUrl, smallDataUrl }) {
  const big = parseDataUrl(dataUrl);
  const name = `p-${randomId(14)}`;
  await db().set(`img/${name}.${big.ext}`, big.buf, { metadata: { type: big.type } });
  if (smallDataUrl) {
    const sm = parseDataUrl(smallDataUrl);
    // small copy for product cards; same extension so the site can find it
    await db().set(`img/${name}-sm.${big.ext}`, sm.buf, { metadata: { type: sm.type } });
  }
  return { url: `/img/${name}.${big.ext}` };
}

const isShopify = (u) => typeof u === 'string' && u.startsWith('https://cdn.shopify.com/');

async function importImages() {
  const [products, settings] = await Promise.all([getCatalog(), getSettings()]);
  const urls = new Set();
  for (const p of products) for (const u of p.images || []) if (isShopify(u)) urls.add(u);
  for (const k of ['founderImage', 'heroImage']) if (isShopify(settings[k])) urls.add(settings[k]);
  const todo = [...urls];
  const batch = todo.slice(0, 4);
  const map = {};
  const errors = [];
  await Promise.all(
    batch.map(async (u) => {
      const name = `s-${createHash('sha1').update(u).digest('hex').slice(0, 16)}`;
      try {
        const accept = { accept: 'image/webp,image/*;q=0.8' };
        const res = await fetch(`${u}?width=1100`, { headers: accept });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const type = (res.headers.get('content-type') || 'image/jpeg').split(';')[0];
        const ext = type.includes('webp') ? 'webp' : type.includes('png') ? 'png' : type.includes('avif') ? 'avif' : 'jpg';
        await db().set(`img/${name}.${ext}`, await res.arrayBuffer(), { metadata: { type, from: u } });
        const small = await fetch(`${u}?width=520`, { headers: accept }).catch(() => null);
        if (small && small.ok) {
          const stype = (small.headers.get('content-type') || type).split(';')[0];
          await db().set(`img/${name}-sm.${ext}`, await small.arrayBuffer(), { metadata: { type: stype, from: u } });
        }
        map[u] = `/img/${name}.${ext}`;
      } catch (err) {
        errors.push(`${u.split('/').pop()}: ${err.message}`);
        map[u] = null;
      }
    })
  );
  const ok = Object.fromEntries(Object.entries(map).filter(([, v]) => v));
  if (Object.keys(ok).length) {
    await updateJSON('catalog/products', (list) => {
      for (const p of list) p.images = (p.images || []).map((u) => ok[u] || u);
      return list;
    });
    await updateJSON('settings', (s) => {
      for (const k of ['founderImage', 'heroImage']) if (ok[s[k] || settings[k]]) s[k] = ok[s[k] || settings[k]];
      return s;
    }, {});
    await purge();
  }
  const failedAll = batch.length > 0 && Object.keys(ok).length === 0;
  return { done: Object.keys(ok).length, remaining: todo.length - Object.keys(ok).length, errors, stop: failedAll };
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
  const keys = await listKeys('cust/');
  const all = (await Promise.all(keys.map((k) => getJSON(k)))).filter(Boolean);
  const needle = clean(q, 60).toLowerCase();
  let list = needle ? all.filter((c) => `${c.name} ${c.phone} ${c.city}`.toLowerCase().includes(needle)) : all;
  list.sort((a, b) => String(b.lastAt).localeCompare(String(a.lastAt)));
  const pageSize = 50;
  page = Math.max(1, Number(page) || 1);
  return {
    customers: list.slice((page - 1) * pageSize, page * pageSize).map((c) => ({
      phone: c.phone, name: c.name, city: c.city, state: c.state, email: c.email, orders: (c.orders || []).length, placed: c.placed || 0,
      firstAt: c.firstAt, lastAt: c.lastAt, blocked: Boolean(c.blocked), orderIds: (c.orders || []).slice(0, 10),
    })),
    total: list.length,
    pages: Math.max(1, Math.ceil(list.length / pageSize)),
    page,
  };
}

// ---------------- main ----------------
export default handle(async (req, context) => {
  if (req.method !== 'POST') return fail('Use POST', 405);
  const body = await readBody(req);
  const action = body.action;

  if (action === 'login') {
    await checkPassword(body.password, clientIp(req, context));
    return json({ ok: true, token: signToken() });
  }

  requireAdmin(req);
  const settings = await getSettings();

  switch (action) {
    case 'check':
      return json({ ok: true });
    case 'stats':
      return json({ ok: true, ...(await stats()) });
    case 'orders':
      return json({ ok: true, statuses: STATUSES, ...(await listOrders(body)) });
    case 'order': {
      const o = await getOrder(body.id);
      if (!o) return fail('Order not found', 404);
      const cust = await getJSON(`cust/${o.customer.phone}`);
      return json({ ok: true, order: o, customer: cust ? { placed: cust.placed, orders: cust.orders?.length || 0, blocked: cust.blocked } : null, statuses: STATUSES });
    }
    case 'updateOrder': {
      const o = await updateOrder(clean(body.id, 20), body.changes || {});
      return json({ ok: true, order: o });
    }
    case 'bulkStatus': {
      const ids = (body.ids || []).slice(0, 200).map((x) => clean(x, 20));
      if (!STATUS_IDS.includes(body.status)) return fail('Unknown status');
      const done = [];
      for (const id of ids) { await updateOrder(id, { status: body.status }); done.push(id); }
      return json({ ok: true, done });
    }
    case 'deleteOrder':
      await deleteOrder(clean(body.id, 20));
      return json({ ok: true });
    case 'exportCsv':
      return json({ ok: true, ...(await exportCsv(body, settings)) });
    case 'resendEmail': {
      const o = await getOrder(body.id);
      if (!o) return fail('Order not found', 404);
      const to = settings.notifyEmail || process.env.GMAIL_USER;
      const r = await sendMail({ to, ...ownerEmail(o, process.env.URL || new URL(req.url).origin) });
      await updateOrder(o.id, { email: { owner: r.ok ? 'sent' : 'failed: ' + r.error } }, 'system');
      return r.ok ? json({ ok: true }) : fail('Email failed: ' + r.error, 502);
    }
    case 'shiprocket': {
      const o = await getOrder(body.id);
      if (!o) return fail('Order not found', 404);
      if (o.shiprocket?.orderId && !body.force) return fail('This order is already in Shiprocket (ID ' + o.shiprocket.orderId + ').', 409);
      const sr = await pushOrder(o, settings);
      const updated = await updateOrder(o.id, { shiprocket: sr, status: o.status === 'new' ? 'confirmed' : undefined }, 'admin');
      return json({ ok: true, order: updated, shiprocket: sr });
    }
    case 'products': {
      const products = await getCatalog();
      return json({ ok: true, products: [...products].sort((a, b) => (a.sort ?? 999) - (b.sort ?? 999)), categories: settings.categories });
    }
    case 'saveProduct':
      return json({ ok: true, product: await saveProduct(body.product || {}) });
    case 'deleteProduct':
      await updateJSON('catalog/products', (list) => list.filter((p) => p.id !== body.id), []);
      await purge();
      return json({ ok: true });
    case 'reorderProducts': {
      const order = (body.ids || []).map(String);
      await updateJSON('catalog/products', (list) => {
        for (const p of list) { const i = order.indexOf(p.id); if (i >= 0) p.sort = i + 1; }
        return list;
      }, []);
      await purge();
      return json({ ok: true });
    }
    case 'uploadImage':
      return json({ ok: true, ...(await uploadImage(body)) });
    case 'importImages':
      return json({ ok: true, ...(await importImages()) });
    case 'settings':
      return json({ ok: true, settings, defaults: DEFAULT_SETTINGS });
    case 'saveSettings': {
      const next = await updateJSON('settings', (cur) => cleanSettings(body.settings || {}, { ...settings, ...cur }), {});
      await purge();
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
      await updateJSON(`cust/${phone}`, (c) => ({ ...c, phone, blocked: Boolean(body.blocked) }), { phone, placed: 0, orders: [], recent: [] });
      return json({ ok: true });
    }
    case 'testEmail': {
      const to = settings.notifyEmail || process.env.GMAIL_USER;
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
      const [products, coupons, orderKeys, custKeys] = await Promise.all([getCatalog(), getCoupons(), listKeys('order/'), listKeys('cust/')]);
      const orders = (await Promise.all(orderKeys.map((k) => getJSON(k)))).filter(Boolean);
      const customers = (await Promise.all(custKeys.map((k) => getJSON(k)))).filter(Boolean);
      return json({ ok: true, backup: { exportedAt: new Date().toISOString(), settings, products, coupons, orders, customers } });
    }
    default:
      return fail('Unknown action', 400);
  }
});

export const config = { path: '/api/admin' };
