import { getCatalog, getSettings, getCoupons, quote } from '../lib/catalog.mjs';
import { handle, json, readBody, fail, HttpError } from '../lib/util.mjs';

export default handle(async (req) => {
  if (req.method !== 'POST') return fail('Use POST', 405);
  const body = await readBody(req, 50_000);
  const [products, settings, coupons] = await Promise.all([getCatalog(), getSettings(), getCoupons()]);
  try {
    const q = await quote(body, { products, settings, coupons });
    return json({ ok: true, quote: q });
  } catch (err) {
    if (err instanceof HttpError) return json({ ok: false, error: err.message }, 200);
    throw err;
  }
});

export const config = { path: '/api/quote' };
