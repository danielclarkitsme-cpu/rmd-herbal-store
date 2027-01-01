import { getCatalog, getSettings, getCoupons, quote } from '../../lib/catalog.mjs';
import { handle, json, readBody, HttpError } from '../../lib/util.mjs';

export const onRequestPost = handle(async (req) => {
  const body = await readBody(req, 50_000);
  const [products, settings, coupons] = await Promise.all([getCatalog(), getSettings(), getCoupons()]);
  try {
    return json({ ok: true, quote: await quote(body, { products, settings, coupons }) });
  } catch (err) {
    if (err instanceof HttpError) return json({ ok: false, error: err.message }, 200);
    throw err;
  }
});
