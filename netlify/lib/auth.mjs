import { createHmac, createHash, timingSafeEqual } from 'node:crypto';
import { getJSON, updateJSON } from './db.mjs';
import { HttpError } from './util.mjs';

const WEEK = 7 * 24 * 3600 * 1000;

function secret() {
  const pw = process.env.ADMIN_PASSWORD || '';
  if (pw.length < 8) throw new HttpError('Admin password is not set. Add ADMIN_PASSWORD (at least 8 characters) in Netlify environment variables.', 500);
  return createHash('sha256').update('rmd-admin|' + pw + '|' + (process.env.SESSION_SECRET || '')).digest();
}

const b64 = (buf) => Buffer.from(buf).toString('base64url');

export function signToken() {
  const payload = b64(JSON.stringify({ exp: Date.now() + WEEK }));
  const sig = b64(createHmac('sha256', secret()).update(payload).digest());
  return `${payload}.${sig}`;
}

export function verifyToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return false;
  const [payload, sig] = token.split('.');
  const expected = createHmac('sha256', secret()).update(payload).digest();
  const given = Buffer.from(sig || '', 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return false;
  try {
    const { exp } = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return Number(exp) > Date.now();
  } catch {
    return false;
  }
}

export function requireAdmin(req) {
  const h = req.headers.get('authorization') || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : '';
  if (!verifyToken(token)) throw new HttpError('Please log in again.', 401);
}

export async function checkPassword(password, ip) {
  const slot = Math.floor(Date.now() / (15 * 60 * 1000));
  const key = `rl/login/${ip}/${slot}`;
  const tries = (await getJSON(key))?.n || 0;
  if (tries >= 10) throw new HttpError('Too many wrong tries. Wait 15 minutes and try again.', 429);
  const pw = process.env.ADMIN_PASSWORD || '';
  if (pw.length < 8) throw new HttpError('Admin password is not set. Add ADMIN_PASSWORD (at least 8 characters) in Netlify environment variables.', 500);
  const a = createHash('sha256').update(String(password || '')).digest();
  const b = createHash('sha256').update(pw).digest();
  const ok = timingSafeEqual(a, b);
  if (!ok) {
    await updateJSON(key, (c) => ({ n: (c?.n || 0) + 1 }), { n: 0 });
    throw new HttpError('Wrong password.', 401);
  }
  return true;
}
