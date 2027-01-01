import { setEnv } from './env.mjs';

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });
}

export function fail(message, status = 400, extra = {}) {
  return json({ ok: false, error: message, ...extra }, status);
}

export async function readBody(req, maxBytes = 8_000_000) {
  const text = await req.text();
  if (text.length > maxBytes) throw new HttpError('Request is too large', 413);
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError('Invalid JSON', 400);
  }
}

export class HttpError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

// Wraps a Cloudflare Pages Function: stores env for this request and turns errors into JSON.
export function handle(fn) {
  return async (context) => {
    setEnv(context.env);
    try {
      return await fn(context.request, context);
    } catch (err) {
      if (err instanceof HttpError) return fail(err.message, err.status);
      console.error(err && err.stack ? err.stack : err);
      return fail('Something went wrong on the server. Please try again.', 500);
    }
  };
}

// ---------- India time helpers (IST = UTC+5:30) ----------
const IST_OFFSET_MS = 330 * 60 * 1000;

export function istParts(date = new Date()) {
  const d = new Date(date.getTime() + IST_OFFSET_MS);
  const pad = (n) => String(n).padStart(2, '0');
  return {
    y: d.getUTCFullYear(),
    m: pad(d.getUTCMonth() + 1),
    d: pad(d.getUTCDate()),
    hh: pad(d.getUTCHours()),
    mm: pad(d.getUTCMinutes()),
  };
}

export function istDay(date = new Date()) {
  const p = istParts(date);
  return `${p.y}-${p.m}-${p.d}`;
}

export function istDateTime(date = new Date()) {
  const p = istParts(date);
  return `${p.y}-${p.m}-${p.d} ${p.hh}:${p.mm}`;
}

export function istPretty(iso) {
  const d = new Date(iso);
  const p = istParts(d);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  let h = Number(p.hh);
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${Number(p.d)} ${months[Number(p.m) - 1]} ${p.y}, ${h}:${p.mm} ${ampm}`;
}

// ---------- validation ----------
export const clean = (v, max = 200) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

export function normPhone(v) {
  let p = String(v ?? '').replace(/\D/g, '');
  if (p.length === 12 && p.startsWith('91')) p = p.slice(2);
  if (p.length === 11 && p.startsWith('0')) p = p.slice(1);
  return p;
}

export const isPhone = (p) => /^[6-9]\d{9}$/.test(p);
export const isPincode = (p) => /^[1-9]\d{5}$/.test(p);
export const isEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export const rupees = (n) => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');

export function randomId(len = 16) {
  const chars = 'abcdefghijkmnpqrstuvwxyz23456789';
  let out = '';
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  for (const b of bytes) out += chars[b % chars.length];
  return out;
}

export function slugify(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export function clientIp(req) {
  return req.headers.get('cf-connecting-ip') || req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
}

// ---------- base64 helpers (no Node Buffer needed) ----------
export function b64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
