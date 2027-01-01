// Dashboard login: password check and signed session token (Web Crypto, works on Cloudflare).
import { env } from './env.mjs';
import { getJSON, incr } from './db.mjs';
import { HttpError } from './util.mjs';

const WEEK = 7 * 24 * 3600 * 1000;
const enc = new TextEncoder();

function password() {
  const pw = env().ADMIN_PASSWORD || '';
  if (pw.length < 8) throw new HttpError('Admin password is not set. Add ADMIN_PASSWORD (at least 8 characters) in Cloudflare: Settings > Variables and Secrets.', 500);
  return pw;
}

async function hmacKey() {
  const raw = await crypto.subtle.digest('SHA-256', enc.encode('rmd-admin|' + password() + '|' + (env().SESSION_SECRET || '')));
  return crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function fromB64url(s) {
  const b = atob(String(s).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(s).length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

export async function signToken() {
  const payload = b64url(enc.encode(JSON.stringify({ exp: Date.now() + WEEK })));
  const sig = b64url(await crypto.subtle.sign('HMAC', await hmacKey(), enc.encode(payload)));
  return `${payload}.${sig}`;
}

export async function verifyToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return false;
  const [payload, sig] = token.split('.');
  try {
    const ok = await crypto.subtle.verify('HMAC', await hmacKey(), fromB64url(sig), enc.encode(payload));
    if (!ok) return false;
    const { exp } = JSON.parse(new TextDecoder().decode(fromB64url(payload)));
    return Number(exp) > Date.now();
  } catch (err) {
    if (err instanceof HttpError) throw err;
    return false;
  }
}

export async function requireAdmin(req) {
  const h = req.headers.get('authorization') || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : '';
  if (!(await verifyToken(token))) throw new HttpError('Please log in again.', 401);
}

async function sha(s) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(String(s || ''))));
}

export async function checkPassword(given, ip) {
  const slot = Math.floor(Date.now() / (15 * 60 * 1000));
  const key = `rl/login/${ip}/${slot}`;
  const tries = (await getJSON(key)) || 0;
  if (tries >= 10) throw new HttpError('Too many wrong tries. Wait 15 minutes and try again.', 429);
  const [a, b] = await Promise.all([sha(given), sha(password())]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  if (diff !== 0) {
    await incr(key, 20 * 60 * 1000);
    throw new HttpError('Wrong password.', 401);
  }
  return true;
}
