// End-to-end checks of the backend with an in-memory store. Run: npm test
process.env.RMD_MEMORY_STORE = '1';
process.env.MAIL_DRY_RUN = '1';
process.env.ADMIN_PASSWORD = 'test-password-123';
process.env.URL = 'https://rmdherbal.org.in';

const products = (await import('../netlify/functions/products.mjs')).default;
const quoteFn = (await import('../netlify/functions/quote.mjs')).default;
const orderFn = (await import('../netlify/functions/order.mjs')).default;
const trackFn = (await import('../netlify/functions/track.mjs')).default;
const adminFn = (await import('../netlify/functions/admin.mjs')).default;
const imgFn = (await import('../netlify/functions/img.mjs')).default;
const sitemapFn = (await import('../netlify/functions/sitemap.mjs')).default;
const { buildPayload } = await import('../netlify/lib/shiprocket.mjs');
const { getSettings } = await import('../netlify/lib/catalog.mjs');

let passed = 0;
let failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log('  ✓', name); }
  else { failed++; console.log('  ✗', name, extra !== undefined ? JSON.stringify(extra).slice(0, 400) : ''); }
}

const ctx = (ip = '10.0.0.1') => ({ ip });
const post = (path, body, headers = {}) => new Request('https://rmdherbal.org.in' + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
const call = async (fn, req, c = ctx()) => { const r = await fn(req, c); return { status: r.status, body: await r.json(), headers: r.headers }; };

const customer = (phone, extra = {}) => ({
  customer: { name: 'Ravi Kumar', phone, email: 'ravi@example.com', ...extra },
  address: { line1: 'House 12, Gali No 3, Station Road', line2: 'Near Masjid', city: 'Mau', state: 'Uttar Pradesh', pincode: '275303' },
});

console.log('\nProducts API');
let r = await call(products, new Request('https://x/api/products'));
check('returns 10 products', r.body.products.length === 10, r.body.products.length);
check('CDN cache header set', r.headers.get('netlify-cdn-cache-control')?.includes('s-maxage'));
check('settings include whatsapp', r.body.settings.whatsapp === '919412572226');
check('no private settings leaked', r.body.settings.notifyEmail === undefined && r.body.settings.blockedPhones === undefined);
const brown = r.body.products.find((p) => p.handle === 'brown-bt-condom');
check('Brown BT price 449 / MRP 2499', brown.price === 449 && brown.mrp === 2499);
check('Dildo out of stock', r.body.products.find((p) => p.handle === 'dildo-for-women').available === false);

console.log('\nQuote');
r = await call(quoteFn, post('/api/quote', { items: [{ handle: 'brown-bt-condom', qty: 2 }] }));
check('no phone → no discount, total 898', r.body.quote.total === 898 && r.body.quote.discount === 0, r.body);
r = await call(quoteFn, post('/api/quote', { items: [{ handle: 'brown-bt-condom', qty: 2 }], phone: '9876543210' }));
check('new phone → 20% first order (180) → 718', r.body.quote.discount === 180 && r.body.quote.total === 718, r.body.quote);
r = await call(quoteFn, post('/api/quote', { items: [{ handle: 'crystal-condom', qty: 1 }] }));
check('variant required for Crystal', r.body.ok === false && /Style/.test(r.body.error), r.body);
r = await call(quoteFn, post('/api/quote', { items: [{ handle: 'pennis-ring', qty: 1 }] }));
check('old handle pennis-ring still works', r.body.ok && r.body.quote.lines[0].handle === 'penis-ring', r.body);

console.log('\nPlace order');
const items = [{ handle: 'brown-bt-condom', qty: 2 }, { handle: 'crystal-condom', variantId: 'dots', qty: 1 }];
r = await call(orderFn, post('/api/order', { ...customer('9876543210'), items, clientToken: 'tok-aaa', expectedTotal: 1277 }));
// 449*2 + 699 = 1597; 20% = 319 (rounded 319.4→319); total 1278
check('price change is caught (expected 1277, real 1278)', r.status === 409 && r.body.priceChanged && r.body.quote.total === 1278, r.body);
r = await call(orderFn, post('/api/order', { ...customer('9876543210'), items, clientToken: 'tok-aaa', expectedTotal: 1278 }));
check('order placed as RMD1001', r.body.ok && r.body.order.id === 'RMD1001', r.body);
check('total 1278 with 319 discount', r.body.order.total === 1278 && r.body.order.discount === 319, r.body.order);
const mails = globalThis.__sentMail || [];
check('owner email sent to furqanmalik5600@gmail.com', mails.some((m) => m.to === 'furqanmalik5600@gmail.com' && m.subject.includes('RMD1001')), mails.map((m) => m.to + ' ' + m.subject));
check('customer email sent', mails.some((m) => m.to === 'ravi@example.com'));
r = await call(orderFn, post('/api/order', { ...customer('9876543210'), items, clientToken: 'tok-aaa' }));
check('double tap returns same order, no duplicate', r.body.ok && r.body.repeat && r.body.order.id === 'RMD1001', r.body);
r = await call(orderFn, post('/api/order', { ...customer('9876543210'), items: [{ handle: 'brown-bt-condom', qty: 1 }], clientToken: 'tok-bbb' }));
check('second order RMD1002, no first-order discount', r.body.order?.id === 'RMD1002' && r.body.order.discount === 0 && r.body.order.total === 449, r.body);
r = await call(orderFn, post('/api/order', { ...customer('12345'), items }));
check('bad phone rejected with field error', r.status === 400 && r.body.fields?.phone, r.body);
r = await call(orderFn, post('/api/order', { ...customer('9123456789'), items: [{ handle: 'dildo-for-women', qty: 1 }] }));
check('out-of-stock product rejected', r.status === 400 && /out of stock/.test(r.body.error), r.body);
r = await call(orderFn, post('/api/order', { ...customer('9123456789'), items: [{ handle: 'brown-bt-condom', qty: 11 }] }));
check('qty over 10 rejected', r.status === 400, r.body);
r = await call(orderFn, post('/api/order', { ...customer('9123456789'), items, website: 'spam' }));
check('honeypot blocks bots', r.status === 400);
await call(orderFn, post('/api/order', { ...customer('9876543210'), items: [{ handle: 'vibrator', qty: 1 }] }));
r = await call(orderFn, post('/api/order', { ...customer('9876543210'), items: [{ handle: 'vibrator', qty: 1 }] }));
check('4th order same phone same day blocked', r.status === 429, r.body);

console.log('\nTrack');
r = await call(trackFn, post('/api/track', { orderId: 'RMD1001', phone: '9876543210' }));
check('track with right phone', r.body.ok && r.body.order.status === 'new');
r = await call(trackFn, post('/api/track', { orderId: '1001', phone: '9999999999' }));
check('track with wrong phone hidden', r.status === 404);

console.log('\nAdmin');
r = await call(adminFn, post('/api/admin', { action: 'stats' }));
check('no token → 401', r.status === 401);
r = await call(adminFn, post('/api/admin', { action: 'login', password: 'nope' }));
check('wrong password → 401', r.status === 401);
r = await call(adminFn, post('/api/admin', { action: 'login', password: 'test-password-123' }));
const token = r.body.token;
check('login gives token', Boolean(token));
const A = (body) => call(adminFn, post('/api/admin', body, { authorization: 'Bearer ' + token }));
r = await A({ action: 'stats' });
check('stats: 3 new orders today', r.body.counts.new === 3 && r.body.today.orders === 3, { counts: r.body.counts, today: r.body.today });
check('stats: today value 1278+449+1199', r.body.today.value === 1278 + 449 + 1199, r.body.today);
r = await A({ action: 'updateOrder', id: 'RMD1001', changes: { status: 'shipped', tracking: { courier: 'Delhivery', awb: 'AWB123' } } });
check('status changed to shipped', r.body.order.status === 'shipped' && r.body.order.tracking.awb === 'AWB123');
r = await A({ action: 'orders', status: 'new' });
check('new list now 2', r.body.total === 2, r.body.total);
r = await A({ action: 'orders', status: 'shipped' });
check('shipped list has RMD1001', r.body.orders[0]?.id === 'RMD1001');
r = await A({ action: 'orders', q: '9876543210' });
check('search by phone finds 3', r.body.orders.length === 3, r.body.orders.length);
r = await A({ action: 'orders', q: 'mau' });
check('search by city', r.body.orders.length === 3);
r = await A({ action: 'stats' });
check('cash on the way 1278', r.body.cashOnTheWay === 1278, r.body.cashOnTheWay);
r = await A({ action: 'exportCsv', status: 'all' });
check('CSV has header + 4 item rows', r.body.csv.split('\r\n').length === 5, r.body.csv.split('\r\n').length);
check('CSV uses discreet name', r.body.csv.includes('Personal Care Product'));
r = await A({ action: 'updateOrder', id: 'RMD1002', changes: { status: 'cancelled' } });
r = await call(quoteFn, post('/api/quote', { items: [{ handle: 'brown-bt-condom', qty: 1 }], phone: '9876543210' }));
check('still not first order after one cancel', r.body.quote.firstOrder === false);

r = await A({ action: 'products' });
const torch = r.body.products.find((p) => p.handle === 'torch');
r = await A({ action: 'saveProduct', product: { ...torch, stock: 1, price: 2799 } });
check('product saved with stock 1 and new price', r.body.product.stock === 1 && r.body.product.price === 2799, r.body);
r = await call(orderFn, post('/api/order', { ...customer('9000000001'), items: [{ handle: 'torch', qty: 2 }] }, ), ctx('10.0.0.2'));
check('cannot buy 2 when stock is 1', r.status === 400 && /Only 1 left/.test(r.body.error), r.body);
r = await call(orderFn, post('/api/order', { ...customer('9000000001'), items: [{ handle: 'torch', qty: 1 }] }), ctx('10.0.0.2'));
check('buy last one at new price (2799 - 20%)', r.body.ok && r.body.order.total === 2799 - 560, r.body);
r = await call(products, new Request('https://x/api/products'));
check('torch now out of stock on site', r.body.products.find((p) => p.handle === 'torch').available === false);
r = await A({ action: 'saveProduct', product: { ...torch, handle: 'brown-bt-condom' } });
check('duplicate link rejected', r.status === 400);

r = await A({ action: 'saveCoupons', coupons: [{ code: 'rmd30', type: 'percent', value: 30, active: true }] });
check('coupon saved uppercase', r.body.coupons[0].code === 'RMD30');
r = await call(quoteFn, post('/api/quote', { items: [{ handle: 'brown-bt-condom', qty: 1 }], phone: '9555555555', coupon: 'rmd30' }));
check('bigger coupon beats first order (30% of 449 = 135)', r.body.quote.discount === 135 && r.body.quote.coupon === 'RMD30', r.body.quote);
r = await call(quoteFn, post('/api/quote', { items: [{ handle: 'brown-bt-condom', qty: 1 }], coupon: 'WRONG' }));
check('wrong coupon message', r.body.quote.couponError.length > 0);

r = await A({ action: 'saveSettings', settings: { shippingFee: 49, freeShippingAbove: 999, codFee: 20, blockedPincodes: ['110001'] } });
check('settings saved', r.body.settings.shippingFee === 49);
r = await call(quoteFn, post('/api/quote', { items: [{ handle: 'brown-bt-condom', qty: 1 }] }));
check('shipping 49 + COD 20 on small order → 518', r.body.quote.total === 449 + 49 + 20, r.body.quote);
r = await call(quoteFn, post('/api/quote', { items: [{ handle: 'belt-condom', qty: 1 }] }));
check('free shipping above 999 → 1999 + 20', r.body.quote.total === 2019, r.body.quote);
r = await call(orderFn, post('/api/order', { ...customer('9000000002', {}), address: { ...customer('1').address, pincode: '110001' }, items }), ctx('10.0.0.3'));
check('blocked pincode rejected', r.status === 403, r.body);
r = await call(products, new Request('https://x/api/products'));
check('public settings updated', r.body.settings.shippingFee === 49);
await A({ action: 'saveSettings', settings: { shippingFee: 0, freeShippingAbove: 0, codFee: 0, blockedPincodes: [] } });

r = await A({ action: 'blockCustomer', phone: '9000000003', blocked: true });
r = await call(orderFn, post('/api/order', { ...customer('9000000003'), items }), ctx('10.0.0.4'));
check('blocked customer cannot order', r.status === 403);

r = await A({ action: 'customers' });
check('customers listed', r.body.total >= 2, r.body.total);

const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
r = await A({ action: 'uploadImage', dataUrl: png });
check('image uploaded', r.body.url?.startsWith('/img/p-'), r.body);
const ir = await imgFn(new Request('https://x' + r.body.url));
check('image served with year cache', ir.status === 200 && ir.headers.get('cache-control').includes('immutable'));

r = await A({ action: 'testEmail' });
check('test email ok', r.body.ok);
r = await A({ action: 'backup' });
check('backup has orders + products', r.body.backup.orders.length === 4 && r.body.backup.products.length === 10, r.body.backup.orders.length);
r = await A({ action: 'deleteOrder', id: 'RMD1002' });
r = await A({ action: 'orders', status: 'all' });
check('delete order works', r.body.total === 3, r.body.total);

r = await A({ action: 'uploadImage', dataUrl: png, smallDataUrl: png });
const smallRes = await imgFn(new Request('https://x' + r.body.url.replace('.png', '-sm.png')));
check('small copy saved on upload', smallRes.status === 200);
const noSmall = await A({ action: 'uploadImage', dataUrl: png });
const fb = await imgFn(new Request('https://x' + noSmall.body.url.replace('.png', '-sm.png')));
check('missing small copy falls back to big photo', fb.status === 200);

// Copy photos from Shopify (Shopify CDN is faked here)
const realFetch = globalThis.fetch;
const pngBytes = Buffer.from(png.split(',')[1], 'base64');
let cdnCalls = 0;
globalThis.fetch = async (u, o) => {
  if (String(u).startsWith('https://cdn.shopify.com/')) { cdnCalls++; return new Response(pngBytes, { headers: { 'content-type': 'image/webp' } }); }
  return realFetch(u, o);
};
let rounds = 0;
let imp;
do { imp = (await A({ action: 'importImages' })).body; rounds++; } while (imp.remaining > 0 && rounds < 30);
globalThis.fetch = realFetch;
r = await A({ action: 'products' });
const leftShopify = r.body.products.flatMap((p) => p.images).filter((u) => u.startsWith('https://cdn.shopify.com/')).length;
check('all product photos copied off Shopify', leftShopify === 0 && imp.remaining === 0, { leftShopify, imp, rounds });
const st = await A({ action: 'settings' });
check('founder + hero photos copied too', st.body.settings.founderImage.startsWith('/img/') && st.body.settings.heroImage.startsWith('/img/'), st.body.settings.founderImage);
const firstImg = r.body.products[0].images[0];
const served = await imgFn(new Request('https://x' + firstImg.replace('.webp', '-sm.webp')));
check('copied photo served (small size)', served.status === 200 && served.headers.get('content-type') === 'image/webp');
check('same photo used twice is copied once', cdnCalls <= 2 * 36, cdnCalls);

const sm = await sitemapFn(new Request('https://x/sitemap.xml'));
check('sitemap lists products', (await sm.text()).includes('/products/brown-bt-condom'));

console.log('\nShiprocket payload');
const settings = await getSettings();
const fakeOrder = {
  id: 'RMD2000', createdAt: new Date().toISOString(), customer: { name: 'Ravi Kumar Singh', phone: '9876543210', email: '' },
  address: { line1: 'H 12', line2: 'Area', landmark: 'Near X', city: 'Mau', state: 'Uttar Pradesh', pincode: '275303' },
  items: [{ title: 'Brown BT Condom', sku: 'RMD-BT', variantId: '', variant: '', qty: 2, price: 449 }, { title: 'Crystal Condom', sku: 'RMD-CRY', variantId: 'dots', variant: 'Dots', qty: 1, price: 699 }],
  total: 1278,
};
const pl = buildPayload(fakeOrder, settings);
const itemsSum = pl.order_items.reduce((s, i) => s + i.selling_price * i.units, 0);
check('item prices add up to COD amount (±1)', Math.abs(itemsSum - 1278) <= 1, itemsSum);
check('sub_total equals COD amount', pl.sub_total === 1278);
check('discreet product name used', pl.order_items.every((i) => i.name === 'Personal Care Product'));
check('name split first/last', pl.billing_customer_name === 'Ravi' && pl.billing_last_name === 'Kumar Singh');

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
