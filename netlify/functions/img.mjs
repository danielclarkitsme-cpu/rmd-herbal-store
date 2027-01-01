// Serves product photos saved in Netlify Blobs at /img/<name>. Cached for a year (names never change).
import { db } from '../lib/db.mjs';

export default async (req) => {
  const name = decodeURIComponent(new URL(req.url).pathname.replace(/^\/img\//, ''));
  if (!/^[a-z0-9._-]{4,120}$/i.test(name)) return new Response('Not found', { status: 404 });
  let row = await db().getWithMetadata(`img/${name}`, { type: 'arrayBuffer' });
  if (!row && name.includes('-sm.')) row = await db().getWithMetadata(`img/${name.replace('-sm.', '.')}`, { type: 'arrayBuffer' });
  if (!row || !row.data) return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });
  return new Response(row.data, {
    headers: {
      'content-type': row.metadata?.type || 'image/webp',
      'cache-control': 'public, max-age=31536000, immutable',
      'netlify-cdn-cache-control': 'public, durable, max-age=31536000, immutable',
    },
  });
};

export const config = { path: '/img/*' };
