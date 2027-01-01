import { getCatalog } from '../lib/catalog.mjs';

export default async (req) => {
  const origin = process.env.URL || new URL(req.url).origin;
  const products = (await getCatalog()).filter((p) => p.active);
  const pages = ['/', '/collections/all', '/pages/about-us', '/pages/contact', '/track', '/policies/privacy-policy', '/policies/refund-policy', '/policies/shipping-policy', '/policies/terms-of-service'];
  const urls = [...pages, ...products.map((p) => `/products/${p.handle}`)]
    .map((u) => `<url><loc>${origin}${u}</loc></url>`)
    .join('');
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`, {
    headers: {
      'content-type': 'application/xml; charset=utf-8',
      'netlify-cdn-cache-control': 'public, durable, s-maxage=3600',
      'netlify-cache-tag': 'products',
    },
  });
};

export const config = { path: '/sitemap.xml' };
