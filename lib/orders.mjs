import {
  all, first, getJSON, incr, nextOrderNumber as nextNum, insertOrder, readOrder, writeOrder, removeOrder,
  parseOrders, readCustomer, updateCustomer,
} from './db.mjs';
import { istDay, clean, normPhone, isPhone, isPincode, isEmail, HttpError } from './util.mjs';

export const STATUSES = [
  { id: 'new', label: 'New' },
  { id: 'confirmed', label: 'Confirmed' },
  { id: 'packed', label: 'Packed' },
  { id: 'shipped', label: 'Shipped' },
  { id: 'delivered', label: 'Delivered' },
  { id: 'cancelled', label: 'Cancelled' },
  { id: 'rto', label: 'RTO / Returned' },
];
export const STATUS_IDS = STATUSES.map((s) => s.id);
export const statusLabel = (id) => STATUSES.find((s) => s.id === id)?.label || id;

export const nextOrderNumber = nextNum;

export function validateCustomer(body) {
  const c = body.customer || {};
  const a = body.address || {};
  const customer = {
    name: clean(c.name, 80),
    phone: normPhone(c.phone),
    altPhone: normPhone(c.altPhone),
    email: clean(c.email, 120).toLowerCase(),
  };
  const address = {
    line1: clean(a.line1, 200),
    line2: clean(a.line2, 200),
    landmark: clean(a.landmark, 120),
    city: clean(a.city, 60),
    state: clean(a.state, 60),
    pincode: String(a.pincode ?? '').replace(/\D/g, '').slice(0, 6),
  };
  const errors = {};
  if (customer.name.length < 2) errors.name = 'Please enter your full name.';
  if (!isPhone(customer.phone)) errors.phone = 'Please enter a valid 10-digit mobile number.';
  if (customer.altPhone && !isPhone(customer.altPhone)) errors.altPhone = 'This alternate number does not look right.';
  if (customer.altPhone && customer.altPhone === customer.phone) customer.altPhone = '';
  if (customer.email && !isEmail(customer.email)) errors.email = 'This email does not look right.';
  if (address.line1.length < 6) errors.line1 = 'Please enter your house number and street.';
  if (!address.city) errors.city = 'Please enter your city.';
  if (!address.state) errors.state = 'Please enter your state.';
  if (!isPincode(address.pincode)) errors.pincode = 'Please enter a valid 6-digit pincode.';
  return { customer, address, errors };
}

export async function checkLimits({ phone, pincode, ip, settings }) {
  if ((settings.blockedPhones || []).map(normPhone).includes(phone)) {
    throw new HttpError('We cannot take an order from this number. Please call us to order.', 403);
  }
  if ((settings.blockedPincodes || []).map(String).includes(pincode)) {
    throw new HttpError('We do not deliver to this pincode yet.', 403);
  }
  const cust = await readCustomer(phone);
  if (cust?.blocked) throw new HttpError('We cannot take an order from this number. Please call us to order.', 403);
  const day = Date.now() - 24 * 3600 * 1000;
  const recent = (cust?.recent || []).filter((t) => t > day);
  const maxPhone = Number(settings.maxOrdersPerPhonePerDay) || 3;
  if (recent.length >= maxPhone) {
    throw new HttpError(`This number has already placed ${recent.length} orders today. Please call or WhatsApp us to order more.`, 429);
  }
  const maxIp = Number(settings.maxOrdersPerIpPerHour) || 8;
  if (ip && ip !== 'unknown') {
    const hour = Math.floor(Date.now() / 3_600_000);
    const n = (await getJSON(`rl/ip/${ip}/${hour}`)) || 0;
    if (n >= maxIp) throw new HttpError('Too many orders from this network. Please try again in an hour.', 429);
  }
}

export async function bumpIp(ip) {
  if (!ip || ip === 'unknown') return;
  const hour = Math.floor(Date.now() / 3_600_000);
  await incr(`rl/ip/${ip}/${hour}`, 2 * 3_600_000);
}

const CUSTOMER_FALLBACK = { placed: 0, orders: [], recent: [], couponsUsed: [], blocked: false };

export async function saveNewOrder(order) {
  await insertOrder(order);
  await updateCustomer(
    order.customer.phone,
    (c) => {
      const now = Date.now();
      c.phone = order.customer.phone;
      c.name = order.customer.name;
      c.email = order.customer.email || c.email || '';
      c.city = order.address.city;
      c.state = order.address.state;
      c.firstAt = c.firstAt || order.createdAt;
      c.lastAt = order.createdAt;
      c.orders = [order.id, ...(c.orders || [])].slice(0, 200);
      c.placed = (c.placed || 0) + 1;
      c.recent = [now, ...(c.recent || []).filter((t) => t > now - 7 * 86400000)].slice(0, 30);
      if (order.coupon) c.couponsUsed = [...new Set([...(c.couponsUsed || []), order.coupon])];
      return c;
    },
    CUSTOMER_FALLBACK
  );
  return order;
}

export function newOrderShell({ number, customer, address, q, note, ip, ua }) {
  const now = new Date();
  return {
    id: `RMD${number}`,
    number,
    createdAt: now.toISOString(),
    day: istDay(now),
    status: 'new',
    payment: 'COD',
    customer,
    address,
    items: q.lines,
    subtotal: q.subtotal,
    mrpTotal: q.mrpTotal,
    discount: q.discount,
    discountLabel: q.discountLabel,
    coupon: q.coupon || '',
    firstOrder: q.firstOrder,
    shipping: q.shipping,
    codFee: q.codFee,
    total: q.total,
    note: clean(note, 300),
    tracking: { courier: '', awb: '', url: '' },
    adminNote: '',
    history: [{ at: now.toISOString(), status: 'new', by: 'customer', note: 'Order placed on website' }],
    email: { owner: 'pending', customer: customer.email ? 'pending' : 'none' },
    meta: { ip, ua: clean(ua, 160) },
  };
}

export async function getOrder(id) {
  const r = await readOrder(clean(id, 30).toUpperCase());
  return r ? r.order : null;
}

export async function updateOrder(id, changes, by = 'admin') {
  for (let attempt = 0; attempt < 10; attempt++) {
    const r = await readOrder(clean(id, 30).toUpperCase());
    if (!r) throw new HttpError('Order not found', 404);
    const o = r.order;
    const before = o.status;
    const now = new Date().toISOString();
    if (changes.status && changes.status !== o.status) {
      if (!STATUS_IDS.includes(changes.status)) throw new HttpError('Unknown status');
      o.history.push({ at: now, status: changes.status, by, note: clean(changes.statusNote, 200) });
      o.status = changes.status;
    }
    if (changes.tracking) {
      o.tracking = {
        courier: clean(changes.tracking.courier, 60),
        awb: clean(changes.tracking.awb, 60),
        url: clean(changes.tracking.url, 300),
      };
    }
    if (changes.adminNote !== undefined) o.adminNote = clean(changes.adminNote, 1000);
    if (changes.customer) {
      const name = clean(changes.customer.name, 80);
      if (name) o.customer.name = name;
      const alt = normPhone(changes.customer.altPhone);
      o.customer.altPhone = isPhone(alt) ? alt : '';
    }
    if (changes.address) {
      for (const k of ['line1', 'line2', 'landmark', 'city', 'state']) {
        if (changes.address[k] !== undefined) o.address[k] = clean(changes.address[k], 200);
      }
      const pin = String(changes.address.pincode ?? '').replace(/\D/g, '');
      if (isPincode(pin)) o.address.pincode = pin;
    }
    if (changes.shiprocket) o.shiprocket = changes.shiprocket;
    if (changes.email) o.email = { ...o.email, ...changes.email };
    o.updatedAt = now;
    if (await writeOrder(o, r.ver)) {
      if (before !== o.status && (o.status === 'cancelled' || before === 'cancelled')) {
        const delta = o.status === 'cancelled' ? -1 : 1;
        await updateCustomer(o.customer.phone, (c) => ({ ...c, placed: Math.max(0, (c.placed || 0) + delta) }), CUSTOMER_FALLBACK);
      }
      return o;
    }
  }
  throw new HttpError('This order was being changed at the same moment. Please try again.', 409);
}

export async function deleteOrder(id) {
  const o = await getOrder(id);
  if (!o) throw new HttpError('Order not found', 404);
  await removeOrder(o.id);
  await updateCustomer(o.customer.phone, (c) => ({
    ...c,
    orders: (c.orders || []).filter((x) => x !== o.id),
    placed: o.status === 'cancelled' ? c.placed || 0 : Math.max(0, (c.placed || 0) - 1),
  }), CUSTOMER_FALLBACK);
  return true;
}

// ---------- lists and numbers for the dashboard ----------
export async function listOrders({ status = 'all', page = 1, pageSize = 30, q = '', from = '', to = '' }) {
  page = Math.max(1, Number(page) || 1);
  pageSize = Math.min(100, Math.max(5, Number(pageSize) || 30));
  const query = clean(q, 80);
  const where = [];
  const args = [];
  if (query) {
    const digits = query.replace(/\D/g, '');
    if (/^(rmd)?\s*\d{3,7}$/i.test(query)) {
      const o = await getOrder('RMD' + digits);
      return { orders: o ? [o] : [], total: o ? 1 : 0, page: 1, pages: 1 };
    }
    if (isPhone(normPhone(query))) {
      where.push('phone = ?');
      args.push(normPhone(query));
    } else {
      where.push('search LIKE ?');
      args.push('%' + query.toLowerCase().replace(/[%_]/g, '') + '%');
    }
  }
  if (status !== 'all' && STATUS_IDS.includes(status)) {
    where.push('status = ?');
    args.push(status);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(from)) { where.push('day >= ?'); args.push(from); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(to)) { where.push('day <= ?'); args.push(to); }
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const totalRow = await first(`SELECT COUNT(*) AS n FROM orders ${w}`, ...args);
  const rows = await all(`SELECT data FROM orders ${w} ORDER BY num DESC LIMIT ? OFFSET ?`, ...args, pageSize, (page - 1) * pageSize);
  const total = totalRow?.n || 0;
  return { orders: parseOrders(rows), total, page, pages: Math.max(1, Math.ceil(total / pageSize)) };
}

export async function countByStatus() {
  const rows = await all('SELECT status, COUNT(*) AS n FROM orders GROUP BY status');
  const counts = Object.fromEntries(STATUS_IDS.map((s) => [s, 0]));
  for (const r of rows) counts[r.status] = r.n;
  counts.all = Object.values(counts).reduce((a, b) => a + b, 0);
  return counts;
}

export function lastDays(n) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) out.push(istDay(new Date(Date.now() - i * 86400000)));
  return out;
}

export async function dayTotals(day) {
  const r = await first(
    "SELECT COUNT(*) AS n, COALESCE(SUM(CASE WHEN status != 'cancelled' THEN total ELSE 0 END), 0) AS v FROM orders WHERE day = ?",
    day
  );
  return { orders: r?.n || 0, value: r?.v || 0 };
}

export async function chartCounts(days) {
  const rows = await all('SELECT day, COUNT(*) AS n FROM orders WHERE day >= ? GROUP BY day', days[0]);
  const map = Object.fromEntries(rows.map((r) => [r.day, r.n]));
  return days.map((d) => ({ day: d, orders: map[d] || 0 }));
}

export async function cashOnTheWay() {
  const r = await first("SELECT COALESCE(SUM(total), 0) AS v FROM orders WHERE status = 'shipped'");
  return r?.v || 0;
}

export async function latestOrders(n = 8) {
  return parseOrders(await all('SELECT data FROM orders ORDER BY num DESC LIMIT ?', n));
}

export async function latestPing() {
  const [latest, fresh] = await Promise.all([
    first('SELECT id FROM orders ORDER BY num DESC LIMIT 1'),
    first("SELECT COUNT(*) AS n FROM orders WHERE status = 'new'"),
  ]);
  return { latestId: latest?.id || '', newCount: fresh?.n || 0 };
}
