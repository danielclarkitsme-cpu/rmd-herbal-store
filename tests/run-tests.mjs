// End-to-end checks against the local Cloudflare runtime.
// 1) npx wrangler pages dev --port 8788 --binding MAIL_DRY_RUN=1 --binding ADMIN_PASSWORD=localtest123
// 2) npm test
const BASE = process.env.BASE || 'http://127.0.0.1:8788';
const PW = process.env.PW || 'localtest123';
let passed = 0;
let failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log('  ✓', name); }
  else { failed++; console.log('  ✗', name, extra !== undefined ? JSON.stringify(extra).slice(0, 400) : ''); }
}
async function call(path, body, headers = {}) {
  const r = await fetch(BASE + path, body === undefined ? { headers } : { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: r.status, body: json, text, headers: r.headers };
}
const uniq = String(Date.now()).slice(-4);
const ph = (n) => `9${uniq}${String(n).padStart(5, '0')}`.slice(0, 10);
const customer = (phone, extra = {}) => ({
  customer: { name: 'Ravi Kumar', phone, email: 'ravi@example.com', ...extra },
  address: { line1: 'House 12, Gali No 3, Station Road', line2: 'Near Masjid', city: 'Mau', state: 'Uttar Pradesh', pincode: '275303' },
});

console.log('\nAdmin login');
let r = await call('/api/admin', { action: 'stats' });
check('no token → 401', r.status === 401);
r = await call('/api/admin', { action: 'login', password: 'nope' });
check('wrong password → 401', r.status === 401, r.body);
r = await call('/api/admin', { action: 'login', password: PW });
const token = r.body?.token;
check('login gives token', Boolean(token), r.body);
const A = (body) => call('/api/admin', body, { authorization: 'Bearer ' + token });
r = await A({ action: 'check' });
check('token accepted', r.body?.ok);
r = await call('/api/admin', { action: 'check' }, { authorization: 'Bearer ' + token.slice(0, -2) + 'xx' });
check('tampered token rejected', r.status === 401);
await A({ action: 'saveSettings', settings: { maxOrdersPerIpPerHour: 500, shippingFee: 0, codFee: 0, freeShippingAbove: 0, blockedPincodes: [] } });

console.log('\nProducts API');
r = await call('/api/products');
check('returns 10 products', r.body?.products?.length >= 10, r.body?.products?.length);
check('settings include whatsapp', r.body.settings.whatsapp === '919412572226');
check('no private settings leaked', r.body.settings.notifyEmail === undefined && r.body.settings.blockedPhones === undefined);
const brown = r.body.products.find((p) => p.handle === 'brown-bt-condom');
check('Brown BT price 449 / MRP 2499', brown.price === 449 && brown.mrp === 2499);
check('hero photo is Dr. Malik', r.body.settings.heroImage.includes('WhatsApp_Image'));

console.log('\nQuote');
const p1 = ph(1);
r = await call('/api/quote', { items: [{ handle: 'brown-bt-condom', qty: 2 }] });
check('no phone → total 898', r.body.quote?.total === 898, r.body);
r = await call('/api/quote', { items: [{ handle: 'brown-bt-condom', qty: 2 }], phone: p1 });
check('new phone → 20% off → 718', r.body.quote?.discount === 180 && r.body.quote.total === 718, r.body.quote);
r = await call('/api/quote', { items: [{ handle: 'crystal-condom', qty: 1 }] });
check('variant required for Crystal', r.body.ok === false && /Style/.test(r.body.error), r.body);
r = await call('/api/quote', { items: [{ handle: 'pennis-ring', qty: 1 }] });
check('old handle still works', r.body.ok && r.body.quote.lines[0].handle === 'penis-ring', r.body);

console.log('\nPlace order');
const items = [{ handle: 'brown-bt-condom', qty: 2 }, { handle: 'crystal-condom', variantId: 'dots', qty: 1 }];
const tok = 'tok' + uniq + 'a';
r = await call('/api/order', { ...customer(p1), items, clientToken: tok, expectedTotal: 1277 });
check('price change caught', r.status === 409 && r.body.priceChanged && r.body.quote.total === 1278, r.body);
r = await call('/api/order', { ...customer(p1), items, clientToken: tok, expectedTotal: 1278 });
const firstId = r.body?.order?.id;
check('order placed with RMD number', r.body?.ok && /^RMD\d{4,}$/.test(firstId), r.body);
check('total 1278, discount 319', r.body.order.total === 1278 && r.body.order.discount === 319, r.body.order);
await new Promise((res) => setTimeout(res, 600));
r = await A({ action: 'debugMails' });
const mails = r.body?.mails || [];
check('owner email sent to furqanmalik5600@gmail.com', mails.some((m) => m.to === 'furqanmalik5600@gmail.com' && m.subject.includes(firstId)), mails.slice(-3));
check('customer email sent', mails.some((m) => m.to === 'ravi@example.com' && m.subject.includes(firstId)));
r = await A({ action: 'order', id: firstId });
check('email status saved on order', r.body.order.email.owner === 'sent', r.body.order.email);
r = await call('/api/order', { ...customer(p1), items, clientToken: tok });
check('double tap returns same order', r.body.ok && r.body.repeat && r.body.order.id === firstId, r.body);
r = await call('/api/order', { ...customer(p1), items: [{ handle: 'brown-bt-condom', qty: 1 }], clientToken: tok + 'b' });
const secondId = r.body?.order?.id;
check('second order number +1, no first-order discount', Number(secondId.slice(3)) === Number(firstId.slice(3)) + 1 && r.body.order.discount === 0 && r.body.order.total === 449, r.body);
r = await call('/api/order', { ...customer('12345'), items });
check('bad phone rejected', r.status === 400 && r.body.fields?.phone, r.body);
r = await call('/api/order', { ...customer(ph(2)), items: [{ handle: 'dildo-for-women', qty: 1 }] });
check('out-of-stock rejected', r.status === 400 && /out of stock/.test(r.body.error), r.body);
r = await call('/api/order', { ...customer(ph(2)), items: [{ handle: 'brown-bt-condom', qty: 11 }] });
check('qty over 10 rejected', r.status === 400);
r = await call('/api/order', { ...customer(ph(2)), items, website: 'spam' });
check('honeypot blocks bots', r.status === 400);
await call('/api/order', { ...customer(p1), items: [{ handle: 'vibrator', qty: 1 }] });
r = await call('/api/order', { ...customer(p1), items: [{ handle: 'vibrator', qty: 1 }] });
check('4th order same phone same day blocked', r.status === 429, r.body);

console.log('\nSimultaneous orders');
const many = await Promise.all(Array.from({ length: 8 }, (_, i) => call('/api/order', { ...customer(ph(100 + i)), items: [{ handle: 'brown-bt-condom', qty: 1 }] })));
const ids = many.map((x) => x.body?.order?.id);
check('8 orders at once get 8 different numbers', new Set(ids).size === 8 && ids.every(Boolean), ids);

console.log('\nTrack');
r = await call('/api/track', { orderId: firstId, phone: p1 });
check('track with right phone', r.body.ok && r.body.order.status === 'new');
r = await call('/api/track', { orderId: firstId.slice(3), phone: '9999999999' });
check('track with wrong phone hidden', r.status === 404);

console.log('\nDashboard');
r = await A({ action: 'stats' });
check('stats: new orders counted', r.body.counts.new >= 11, r.body.counts);
check('stats: today has orders', r.body.today.orders >= 11, r.body.today);
check('chart has 14 days', r.body.chart.length === 14);
r = await A({ action: 'ping' });
check('ping gives latest id', r.body.latestId && r.body.newCount >= 11, r.body);
r = await A({ action: 'updateOrder', id: firstId, changes: { status: 'shipped', tracking: { courier: 'Delhivery', awb: 'AWB123' } } });
check('status → shipped with AWB', r.body.order.status === 'shipped' && r.body.order.tracking.awb === 'AWB123');
r = await A({ action: 'orders', status: 'shipped' });
check('shipped list has the order', r.body.orders.some((o) => o.id === firstId));
r = await A({ action: 'orders', q: p1 });
check('search by phone finds 3', r.body.orders.length === 3, r.body.orders.length);
r = await A({ action: 'orders', q: 'awb123' });
check('search by AWB', r.body.orders.length === 1 && r.body.orders[0].id === firstId);
r = await A({ action: 'orders', q: firstId });
check('search by order id', r.body.orders[0]?.id === firstId);
r = await A({ action: 'stats' });
check('cash on the way includes 1278', r.body.cashOnTheWay >= 1278, r.body.cashOnTheWay);
r = await A({ action: 'exportOrders', status: 'all', page: 1 });
check('export gives orders', r.body.orders.length >= 11);
await A({ action: 'updateOrder', id: secondId, changes: { status: 'cancelled' } });
r = await call('/api/quote', { items: [{ handle: 'brown-bt-condom', qty: 1 }], phone: p1 });
check('not first order after a cancel', r.body.quote.firstOrder === false);

console.log('\nProducts in dashboard');
r = await A({ action: 'products' });
const torch = r.body.products.find((p) => p.handle === 'torch');
r = await A({ action: 'saveProduct', product: { ...torch, stock: 1, price: 2799 } });
check('product saved with stock 1 and new price', r.body.product?.stock === 1 && r.body.product.price === 2799, r.body);
r = await call('/api/order', { ...customer(ph(3)), items: [{ handle: 'torch', qty: 2 }] });
check('cannot buy 2 when stock is 1', r.status === 400 && /Only 1 left/.test(r.body.error), r.body);
r = await call('/api/order', { ...customer(ph(3)), items: [{ handle: 'torch', qty: 1 }] });
check('last one sold at new price minus 20%', r.body.ok && r.body.order.total === 2799 - 560, r.body);
r = await call('/api/products');
check('torch now sold out on site', r.body.products.find((p) => p.handle === 'torch').available === false);
r = await A({ action: 'saveProduct', product: { ...torch, handle: 'brown-bt-condom' } });
check('duplicate link rejected', r.status === 400);
await A({ action: 'saveProduct', product: { ...torch, stock: null, price: 2999 } });

console.log('\nCoupons & settings');
r = await A({ action: 'saveCoupons', coupons: [{ code: 'rmd30', type: 'percent', value: 30, active: true }] });
check('coupon saved uppercase', r.body.coupons[0].code === 'RMD30');
r = await call('/api/quote', { items: [{ handle: 'brown-bt-condom', qty: 1 }], phone: ph(4), coupon: 'rmd30' });
check('bigger coupon beats first order', r.body.quote.discount === 135 && r.body.quote.coupon === 'RMD30', r.body.quote);
r = await A({ action: 'saveSettings', settings: { shippingFee: 49, freeShippingAbove: 999, codFee: 20, blockedPincodes: ['110001'] } });
r = await call('/api/quote', { items: [{ handle: 'brown-bt-condom', qty: 1 }] });
check('shipping 49 + COD 20 → 518', r.body.quote.total === 518, r.body.quote);
r = await call('/api/quote', { items: [{ handle: 'belt-condom', qty: 1 }] });
check('free shipping above 999 → 2019', r.body.quote.total === 2019, r.body.quote);
r = await call('/api/order', { ...customer(ph(5)), address: { ...customer('1').address, pincode: '110001' }, items });
check('blocked pincode rejected', r.status === 403, r.body);
await A({ action: 'saveSettings', settings: { shippingFee: 0, freeShippingAbove: 0, codFee: 0, blockedPincodes: [] } });
await A({ action: 'saveCoupons', coupons: [] });
await A({ action: 'blockCustomer', phone: ph(6), blocked: true });
r = await call('/api/order', { ...customer(ph(6)), items });
check('blocked number cannot order', r.status === 403);
r = await A({ action: 'customers', q: 'ravi' });
check('customers listed', r.body.total >= 3, r.body.total);

console.log('\nPhotos');
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
r = await A({ action: 'uploadImage', dataUrl: png, smallDataUrl: png });
check('photo uploaded', r.body.url?.startsWith('/img/p-'), r.body);
let img = await fetch(BASE + r.body.url);
const bytes = new Uint8Array(await img.arrayBuffer());
check('photo served as PNG with year cache', img.status === 200 && img.headers.get('content-type') === 'image/png' && bytes[1] === 0x50 && bytes.length === 70 && img.headers.get('cache-control').includes('immutable'), { status: img.status, len: bytes.length });
img = await fetch(BASE + r.body.url.replace('.png', '-sm.png'));
check('small copy served', img.status === 200);
r = await A({ action: 'uploadImage', dataUrl: png });
img = await fetch(BASE + r.body.url.replace('.png', '-sm.png'));
check('missing small copy falls back to big', img.status === 200);

console.log('\nOther');
r = await call('/api/contact', { name: 'Test Person', phone: '9876500000', message: 'Hello, is COD available in Mau?' });
check('contact form works', r.body?.ok, r.body);
r = await A({ action: 'messages' });
check('message saved', r.body.messages[0]?.message.includes('COD'));
r = await A({ action: 'testEmail' });
check('test email ok', r.body?.ok);
r = await A({ action: 'backup', part: 'meta' });
check('backup meta', r.body.products.length >= 10 && r.body.settings.storeName === 'RMD Herbal');
r = await A({ action: 'backup', part: 'orders', page: 1 });
check('backup orders', r.body.items.length >= 12);
r = await A({ action: 'deleteOrder', id: secondId });
r = await A({ action: 'order', id: secondId });
check('delete order works', r.status === 404);
r = await call('/sitemap.xml');
check('sitemap lists products', r.text.includes('/products/brown-bt-condom'));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
