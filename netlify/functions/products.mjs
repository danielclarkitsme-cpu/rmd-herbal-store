import { getCatalog, getSettings, publicSettings, publicProduct } from '../lib/catalog.mjs';
import { handle } from '../lib/util.mjs';

export default handle(async () => {
  const [products, settings] = await Promise.all([getCatalog(), getSettings()]);
  const list = products
    .filter((p) => p.active)
    .sort((a, b) => (a.sort ?? 999) - (b.sort ?? 999))
    .map(publicProduct);
  return new Response(JSON.stringify({ products: list, settings: publicSettings(settings), v: Date.now() }), {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      // Browsers always re-check; Netlify's CDN keeps a copy for 2 minutes so the function runs rarely.
      'cache-control': 'public, max-age=0, must-revalidate',
      'netlify-cdn-cache-control': 'public, durable, s-maxage=120, stale-while-revalidate=600',
      'netlify-cache-tag': 'products',
      'cache-tag': 'products',
    },
  });
});

export const config = { path: '/api/products' };
