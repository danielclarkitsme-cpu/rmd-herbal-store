// Serves product photos saved in the database at /img/<name>. Browsers keep them for a year.
import { getImage } from '../../lib/db.mjs';
import { setEnv } from '../../lib/env.mjs';

export async function onRequestGet(context) {
  setEnv(context.env);
  const req = context.request;
  const name = decodeURIComponent(new URL(req.url).pathname.replace(/^\/img\//, ''));
  if (!/^[a-z0-9._-]{4,120}$/i.test(name)) return new Response('Not found', { status: 404 });
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  if (cache) {
    const hit = await cache.match(req);
    if (hit) return hit;
  }
  let img = await getImage(name);
  if (!img && name.includes('-sm.')) img = await getImage(name.replace('-sm.', '.'));
  if (!img) return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });
  const res = new Response(img.data, {
    headers: { 'content-type': img.type || 'image/webp', 'cache-control': 'public, max-age=31536000, immutable' },
  });
  if (cache) context.waitUntil(cache.put(req, res.clone()).catch(() => {}));
  return res;
}
