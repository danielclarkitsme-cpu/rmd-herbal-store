// Storage on Cloudflare D1 (SQLite). Tables are created automatically on first use.
import { env } from './env.mjs';

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL, ver INTEGER NOT NULL DEFAULT 1, exp INTEGER)`,
  `CREATE TABLE IF NOT EXISTS orders (
     id TEXT PRIMARY KEY, num INTEGER NOT NULL UNIQUE, created_at TEXT NOT NULL, day TEXT NOT NULL,
     status TEXT NOT NULL, phone TEXT NOT NULL, search TEXT NOT NULL DEFAULT '', total INTEGER NOT NULL,
     ver INTEGER NOT NULL DEFAULT 1, data TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS orders_status_num ON orders(status, num)`,
  `CREATE INDEX IF NOT EXISTS orders_day ON orders(day)`,
  `CREATE INDEX IF NOT EXISTS orders_phone_num ON orders(phone, num)`,
  `CREATE TABLE IF NOT EXISTS customers (
     phone TEXT PRIMARY KEY, last_at TEXT, search TEXT NOT NULL DEFAULT '', ver INTEGER NOT NULL DEFAULT 1, data TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS customers_last ON customers(last_at)`,
  `CREATE TABLE IF NOT EXISTS images (name TEXT PRIMARY KEY, type TEXT NOT NULL, data BLOB NOT NULL, created_at TEXT NOT NULL)`,
];

let readyPromise = null;
let readyFor = null;

export function DB() {
  const d = env().DB;
  if (!d) throw new Error('Database is not connected. Add the D1 binding "DB" in wrangler.toml.');
  return d;
}

export function ready() {
  const d = DB();
  if (!readyPromise || readyFor !== d) {
    readyFor = d;
    readyPromise = d.batch(SCHEMA.map((s) => d.prepare(s))).catch((e) => {
      readyPromise = null;
      throw e;
    });
  }
  return readyPromise;
}

export async function first(sql, ...args) {
  await ready();
  return DB().prepare(sql).bind(...args).first();
}
export async function all(sql, ...args) {
  await ready();
  const r = await DB().prepare(sql).bind(...args).all();
  return r.results || [];
}
export async function run(sql, ...args) {
  await ready();
  return DB().prepare(sql).bind(...args).run();
}

const clone = (v) => (v == null ? v : JSON.parse(JSON.stringify(v)));
const pause = () => new Promise((r) => setTimeout(r, 30 + Math.random() * 90));

// ---------- small JSON documents (catalog, settings, coupons, counters, limits) ----------
export async function getJSON(k, fallback = null) {
  const r = await first('SELECT v, exp FROM kv WHERE k = ?', k);
  if (!r || (r.exp && r.exp < Date.now())) return fallback;
  return JSON.parse(r.v);
}

export async function setJSON(k, value, ttlMs = 0) {
  await run(
    'INSERT INTO kv (k, v, ver, exp) VALUES (?1, ?2, 1, ?3) ON CONFLICT(k) DO UPDATE SET v = excluded.v, ver = kv.ver + 1, exp = excluded.exp',
    k, JSON.stringify(value), ttlMs ? Date.now() + ttlMs : null
  );
}

export async function delJSON(k) {
  await run('DELETE FROM kv WHERE k = ?', k);
}

// Read-modify-write that never loses a change when two requests write at the same time.
export async function updateJSON(k, updater, fallback = null, attempts = 12) {
  for (let i = 0; i < attempts; i++) {
    const r = await first('SELECT v, ver FROM kv WHERE k = ?', k);
    const cur = r ? JSON.parse(r.v) : clone(typeof fallback === 'function' ? fallback() : fallback);
    const next = await updater(cur);
    if (next === undefined) return cur;
    const res = r
      ? await run('UPDATE kv SET v = ?1, ver = ver + 1 WHERE k = ?2 AND ver = ?3', JSON.stringify(next), k, r.ver)
      : await run('INSERT OR IGNORE INTO kv (k, v, ver) VALUES (?1, ?2, 1)', k, JSON.stringify(next));
    if (res.meta.changes === 1) return next;
    await pause();
  }
  throw new Error(`Could not update ${k} (too many writes at once)`);
}

// Atomic +1 for counters and rate limits.
export async function incr(k, ttlMs = 0) {
  const r = await first(
    `INSERT INTO kv (k, v, ver, exp) VALUES (?1, '1', 1, ?2)
     ON CONFLICT(k) DO UPDATE SET v = CAST(CAST(kv.v AS INTEGER) + 1 AS TEXT), ver = kv.ver + 1
     RETURNING v`,
    k, ttlMs ? Date.now() + ttlMs : null
  );
  return Number(r.v);
}

export async function nextOrderNumber() {
  const r = await first(
    `INSERT INTO kv (k, v, ver) VALUES ('counter/order', '1001', 1)
     ON CONFLICT(k) DO UPDATE SET v = CAST(CAST(kv.v AS INTEGER) + 1 AS TEXT), ver = kv.ver + 1
     RETURNING v`
  );
  return Number(r.v);
}

export async function cleanupExpired() {
  await run('DELETE FROM kv WHERE exp IS NOT NULL AND exp < ?', Date.now());
}

// ---------- orders ----------
const orderSearch = (o) =>
  [o.customer.name, o.customer.email, o.address.city, o.address.pincode, o.tracking?.awb].filter(Boolean).join(' ').toLowerCase();

export async function insertOrder(o) {
  await run(
    `INSERT INTO orders (id, num, created_at, day, status, phone, search, total, ver, data)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 1, ?9)`,
    o.id, o.number, o.createdAt, o.day, o.status, o.customer.phone, orderSearch(o), o.total, JSON.stringify(o)
  );
}

export async function readOrder(id) {
  const r = await first('SELECT data, ver FROM orders WHERE id = ?', id);
  return r ? { order: JSON.parse(r.data), ver: r.ver } : null;
}

export async function writeOrder(o, ver) {
  const res = await run(
    'UPDATE orders SET status = ?1, search = ?2, total = ?3, data = ?4, ver = ver + 1 WHERE id = ?5 AND ver = ?6',
    o.status, orderSearch(o), o.total, JSON.stringify(o), o.id, ver
  );
  return res.meta.changes === 1;
}

export async function removeOrder(id) {
  await run('DELETE FROM orders WHERE id = ?', id);
}

export const parseOrders = (rows) => rows.map((r) => JSON.parse(r.data));

// ---------- customers ----------
export async function readCustomer(phone) {
  const r = await first('SELECT data FROM customers WHERE phone = ?', phone);
  return r ? JSON.parse(r.data) : null;
}

export async function updateCustomer(phone, updater, fallback, attempts = 12) {
  for (let i = 0; i < attempts; i++) {
    const r = await first('SELECT data, ver FROM customers WHERE phone = ?', phone);
    const cur = r ? JSON.parse(r.data) : clone(fallback);
    const next = await updater(cur);
    if (next === undefined) return cur;
    const search = [next.name, next.phone, next.city].filter(Boolean).join(' ').toLowerCase();
    const res = r
      ? await run('UPDATE customers SET data = ?1, last_at = ?2, search = ?3, ver = ver + 1 WHERE phone = ?4 AND ver = ?5',
          JSON.stringify(next), next.lastAt || null, search, phone, r.ver)
      : await run('INSERT OR IGNORE INTO customers (phone, last_at, search, ver, data) VALUES (?1, ?2, ?3, 1, ?4)',
          phone, next.lastAt || null, search, JSON.stringify(next));
    if (res.meta.changes === 1) return next;
    await pause();
  }
  throw new Error('Could not update customer (too many writes at once)');
}

// ---------- images ----------
export async function putImage(name, type, bytes) {
  await run(
    'INSERT INTO images (name, type, data, created_at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(name) DO UPDATE SET type = excluded.type, data = excluded.data',
    name, type, bytes, new Date().toISOString()
  );
}

export async function getImage(name) {
  const r = await first('SELECT type, data FROM images WHERE name = ?', name);
  if (!r) return null;
  let data = r.data;
  if (Array.isArray(data)) data = new Uint8Array(data);
  return { type: r.type, data };
}

export async function imageExists(name) {
  return Boolean(await first('SELECT 1 AS x FROM images WHERE name = ?', name));
}
