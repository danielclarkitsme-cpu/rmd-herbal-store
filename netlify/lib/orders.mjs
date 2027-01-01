import { db, getJSON, setJSON, updateJSON, listKeys, remove } from './db.mjs';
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

const revKey = (ms) => String(9_999_999_999_999 - ms).padStart(13, '0');

export async function nextOrderNumber() {
  const next = await updateJSON('counter/order', (cur) => ({ n: (cur?.n || 1000) + 1 }), { n: 1000 });
  return next.n;
}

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
  const cust = await getJSON(`cust/${phone}`);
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
    const rl = await getJSON(`rl/ip/${ip}/${hour}`);
    if ((rl?.n || 0) >= maxIp) throw new HttpError('Too many orders from this network. Please try again in an hour.', 429);
  }
}

export async function bumpIp(ip) {
  if (!ip || ip === 'unknown') return;
  const hour = Math.floor(Date.now() / 3_600_000);
  await updateJSON(`rl/ip/${ip}/${hour}`, (cur) => ({ n: (cur?.n || 0) + 1 }), { n: 0 });
}

export async function saveNewOrder(order) {
  const store = db();
  const res = await store.setJSON(`order/${order.id}`, order, { onlyIfNew: true });
  if (!res.modified) throw new Error('Order id clash ' + order.id);
  await Promise.all([
    setJSON(`idx/all/${order.rev}_${order.id}`, 1),
    setJSON(`idx/s/${order.status}/${order.rev}_${order.id}`, 1),
    setJSON(`idx/d/${order.day}/${order.rev}_${order.id}`, 1),
  ]);
  await updateJSON(
    `cust/${order.customer.phone}`,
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
    { placed: 0, orders: [], recent: [], couponsUsed: [], blocked: false }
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
    rev: revKey(now.getTime()),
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
  return getJSON(`order/${clean(id, 30).toUpperCase()}`);
}

export async function updateOrder(id, changes, by = 'admin') {
  let before = null;
  const updated = await updateJSON(`order/${id}`, (o) => {
    if (!o || !o.id) throw new HttpError('Order not found', 404);
    before = o.status;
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
    return o;
  });
  if (before && before !== updated.status) {
    await Promise.all([
      remove(`idx/s/${before}/${updated.rev}_${updated.id}`),
      setJSON(`idx/s/${updated.status}/${updated.rev}_${updated.id}`, 1),
    ]);
    if (updated.status === 'cancelled' || before === 'cancelled') {
      const delta = updated.status === 'cancelled' ? -1 : 1;
      await updateJSON(`cust/${updated.customer.phone}`, (c) => ({ ...c, placed: Math.max(0, (c.placed || 0) + delta) }), { placed: 0 });
    }
  }
  return updated;
}

export async function deleteOrder(id) {
  const o = await getOrder(id);
  if (!o) throw new HttpError('Order not found', 404);
  await Promise.all([
    remove(`idx/all/${o.rev}_${o.id}`),
    remove(`idx/s/${o.status}/${o.rev}_${o.id}`),
    remove(`idx/d/${o.day}/${o.rev}_${o.id}`),
    remove(`order/${o.id}`),
  ]);
  await updateJSON(`cust/${o.customer.phone}`, (c) => ({
    ...c,
    orders: (c.orders || []).filter((x) => x !== o.id),
    placed: o.status === 'cancelled' ? c.placed || 0 : Math.max(0, (c.placed || 0) - 1),
  }), { placed: 0, orders: [] });
  return true;
}

const idFromKey = (k) => k.slice(k.lastIndexOf('_') + 1);

export async function orderIds(prefix) {
  const keys = await listKeys(prefix);
  keys.sort(); // reverse-time keys: newest first
  return keys.map(idFromKey);
}

export async function loadOrders(ids, concurrency = 16) {
  const out = new Array(ids.length);
  let i = 0;
  async function worker() {
    while (i < ids.length) {
      const my = i++;
      out[my] = await getJSON(`order/${ids[my]}`);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, ids.length) }, worker));
  return out.filter(Boolean);
}

export async function countByStatus() {
  const counts = {};
  await Promise.all(
    STATUS_IDS.map(async (s) => {
      counts[s] = (await listKeys(`idx/s/${s}/`)).length;
    })
  );
  counts.all = Object.values(counts).reduce((a, b) => a + b, 0);
  return counts;
}

export function lastDays(n) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) out.push(istDay(new Date(Date.now() - i * 86400000)));
  return out;
}
