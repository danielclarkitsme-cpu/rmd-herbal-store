// Local preview without Netlify: node tools/dev-server.mjs  → http://localhost:8888
// Uses an in-memory database (everything resets when you stop it) and does not send real emails.
import http from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.RMD_MEMORY_STORE = '1';
process.env.MAIL_DRY_RUN = '1';
process.env.ADMIN_PASSWORD ||= 'localtest123';

const here = dirname(fileURLToPath(import.meta.url));
const pub = join(here, '..', 'public');
const fnDir = join(here, '..', 'netlify', 'functions');
const PORT = Number(process.env.PORT || 8888);

const fns = {
  '/api/products': 'products.mjs', '/api/quote': 'quote.mjs', '/api/order': 'order.mjs', '/api/track': 'track.mjs',
  '/api/admin': 'admin.mjs', '/sitemap.xml': 'sitemap.mjs',
};
const loaded = {};
const fn = async (file) => (loaded[file] ||= (await import(join(fnDir, file))).default);

const toml = readFileSync(join(here, '..', 'netlify.toml'), 'utf8');
const rules = [...toml.matchAll(/\[\[redirects\]\]\s*from = "([^"]+)"\s*to = "([^"]+)"\s*status = (\d+)/g)].map((m) => ({ from: m[1], to: m[2], status: Number(m[3]) }));

const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain' };

function matchRule(path) {
  for (const r of rules) {
    if (r.from.endsWith('/*') ? path.startsWith(r.from.slice(0, -1)) : path === r.from) return r;
  }
  return null;
}

function sendFile(res, file, status = 200) {
  res.writeHead(status, { 'content-type': types[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
  res.end(readFileSync(file));
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  let path = decodeURIComponent(url.pathname);
  try {
    if (fns[path] || path.startsWith('/img/')) {
      const handler = await fn(path.startsWith('/img/') ? 'img.mjs' : fns[path]);
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const request = new Request(url.href, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks) });
      const out = await handler(request, { ip: req.socket.remoteAddress });
      res.writeHead(out.status, Object.fromEntries(out.headers));
      res.end(Buffer.from(await out.arrayBuffer()));
      return;
    }
    if (req.method === 'POST' && path === '/') { res.writeHead(200); res.end('ok'); return; } // Netlify Forms stand-in
    const rule = matchRule(path);
    if (rule && rule.status !== 200) { res.writeHead(rule.status, { location: rule.to }); res.end(); return; }
    if (rule) path = rule.to;
    let file = join(pub, path);
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (!existsSync(file) && existsSync(file + '.html')) file += '.html';
    if (existsSync(file)) return sendFile(res, file);
    return sendFile(res, join(pub, '404.html'), 404);
  } catch (err) {
    console.error(err);
    res.writeHead(500); res.end('Server error');
  }
}).listen(PORT, () => console.log(`RMD Herbal preview on http://localhost:${PORT}  (admin password: ${process.env.ADMIN_PASSWORD})`));
