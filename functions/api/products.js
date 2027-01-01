import { getCatalog, getSettings, publicSettings, publicProduct } from '../../lib/catalog.mjs';
import { handle } from '../../lib/util.mjs';

export const onRequestGet = handle(async () => {
  const [products, settings] = await Promise.all([getCatalog(), getSettings()]);
  const list = products
    .filter((p) => p.active)
    .sort((a, b) => (a.sort ?? 999) - (b.sort ?? 999))
    .map(publicProduct);
  return new Response(JSON.stringify({ products: list, settings: publicSettings(settings), v: Date.now() }), {
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=0, must-revalidate' },
  });
});
