// Storage layer. In production this is Netlify Blobs (built into Netlify, no extra account).
// For local tests set RMD_MEMORY_STORE=1 to use an in-memory copy with the same API.
import { getStore } from '@netlify/blobs';

const STORE_NAME = 'rmd-herbal';
let memory = null;

function memoryStore() {
  if (memory) return memory;
  const data = new Map(); // key -> { value, etag, metadata }
  let counter = 0;
  const tag = () => `"e${++counter}"`;
  const clone = (v) => (v instanceof ArrayBuffer ? v.slice(0) : JSON.parse(JSON.stringify(v)));
  memory = {
    async get(key, opts = {}) {
      const row = data.get(key);
      if (!row) return null;
      return opts.type === 'json' ? clone(row.value) : row.value;
    },
    async getWithMetadata(key, opts = {}) {
      const row = data.get(key);
      if (!row) return null;
      return { data: opts.type === 'json' ? clone(row.value) : row.value, etag: row.etag, metadata: row.metadata || {} };
    },
    async getMetadata(key) {
      const row = data.get(key);
      return row ? { etag: row.etag, metadata: row.metadata || {} } : null;
    },
    async setJSON(key, value, opts = {}) {
      return this._set(key, JSON.parse(JSON.stringify(value)), opts);
    },
    async set(key, value, opts = {}) {
      return this._set(key, value, opts);
    },
    async _set(key, value, opts) {
      const existing = data.get(key);
      if (opts.onlyIfNew && existing) return { modified: false };
      if (opts.onlyIfMatch && (!existing || existing.etag !== opts.onlyIfMatch)) return { modified: false };
      const etag = tag();
      data.set(key, { value, etag, metadata: opts.metadata || {} });
      return { modified: true, etag };
    },
    async delete(key) {
      data.delete(key);
    },
    async list(opts = {}) {
      const prefix = opts.prefix || '';
      const blobs = [...data.keys()]
        .filter((k) => k.startsWith(prefix))
        .sort()
        .map((key) => ({ key, etag: data.get(key).etag }));
      return { blobs, directories: [] };
    },
    _dump() {
      return data;
    },
  };
  return memory;
}

export function db() {
  if (process.env.RMD_MEMORY_STORE === '1') return memoryStore();
  return getStore({ name: STORE_NAME, consistency: 'strong' });
}

export async function getJSON(key, fallback = null) {
  const v = await db().get(key, { type: 'json' });
  return v == null ? fallback : v;
}

export async function setJSON(key, value) {
  return db().setJSON(key, value);
}

// Read-modify-write with optimistic locking, so two orders at the same moment never overwrite each other.
export async function updateJSON(key, updater, fallback = null, attempts = 12) {
  const store = db();
  for (let i = 0; i < attempts; i++) {
    const row = await store.getWithMetadata(key, { type: 'json' });
    const current = row ? row.data : (typeof fallback === 'function' ? fallback() : JSON.parse(JSON.stringify(fallback)));
    const next = await updater(current);
    if (next === undefined) return current; // updater chose not to write
    const res = row
      ? await store.setJSON(key, next, { onlyIfMatch: row.etag })
      : await store.setJSON(key, next, { onlyIfNew: true });
    if (res.modified) return next;
    await new Promise((r) => setTimeout(r, 40 + Math.random() * 120));
  }
  throw new Error(`Could not update ${key} (too many concurrent writes)`);
}

export async function listKeys(prefix) {
  const { blobs } = await db().list({ prefix });
  return blobs.map((b) => b.key);
}

export async function remove(key) {
  return db().delete(key);
}

export function memoryDump() {
  return memory ? memory._dump() : null;
}
