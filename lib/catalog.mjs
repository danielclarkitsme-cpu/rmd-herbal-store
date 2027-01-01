import { getJSON, setJSON, updateJSON, readCustomer } from './db.mjs';
import { SEED_PRODUCTS, DEFAULT_SETTINGS, PUBLIC_SETTING_KEYS } from './seed.mjs';
import { HttpError, normPhone, clean } from './util.mjs';

export async function getCatalog() {
  let products = await getJSON('catalog/products');
  if (!products) {
    products = JSON.parse(JSON.stringify(SEED_PRODUCTS));
    await updateJSON('catalog/products', (cur) => (cur && cur.length ? undefined : products), []);
    products = (await getJSON('catalog/products')) || products;
  }
  return products;
}

export async function saveCatalog(products) {
  return setJSON('catalog/products', products);
}

export async function getSettings() {
  const saved = (await getJSON('settings')) || {};
  const merged = { ...DEFAULT_SETTINGS, ...saved };
  merged.firstOrderDiscount = { ...DEFAULT_SETTINGS.firstOrderDiscount, ...(saved.firstOrderDiscount || {}) };
  return merged;
}

export function publicSettings(s) {
  const out = {};
  for (const k of PUBLIC_SETTING_KEYS) out[k] = s[k];
  return out;
}

export async function getCoupons() {
  return (await getJSON('coupons')) || [];
}

export function findProduct(products, handle) {
  return products.find((p) => p.handle === handle || (p.oldHandles || []).includes(handle));
}

// Works out the exact bill on the server. The browser's numbers are never trusted.
export function priceLines(rawItems, products, settings) {
  if (!Array.isArray(rawItems) || rawItems.length === 0) throw new HttpError('Your cart is empty.');
  if (rawItems.length > 25) throw new HttpError('Too many different items in one order.');
  const maxQty = Number(settings.maxQtyPerItem) || 10;
  const merged = new Map();
  for (const it of rawItems) {
    const handle = clean(it.handle, 100);
    const variantId = it.variantId ? clean(it.variantId, 60) : '';
    const qty = Math.floor(Number(it.qty));
    if (!handle || !Number.isFinite(qty) || qty < 1) throw new HttpError('One item in your cart has a wrong quantity.');
    const key = handle + '|' + variantId;
    merged.set(key, { handle, variantId, qty: (merged.get(key)?.qty || 0) + qty });
  }
  const lines = [];
  for (const { handle, variantId, qty } of merged.values()) {
    const p = findProduct(products, handle);
    if (!p || !p.active) throw new HttpError('A product in your cart is no longer sold. Please remove it and try again.');
    let price = Number(p.price);
    let mrp = Number(p.mrp) || price;
    let variantTitle = '';
    let available = p.available;
    if (p.variants && p.variants.length) {
      const v = p.variants.find((x) => x.id === variantId) || (p.variants.length === 1 ? p.variants[0] : null);
      if (!v) throw new HttpError(`Please choose a ${p.optionName || 'option'} for ${p.title}.`);
      price = Number(v.price ?? p.price);
      mrp = Number(v.mrp ?? p.mrp) || price;
      variantTitle = v.title;
      available = available && v.available !== false;
    }
    if (!available) throw new HttpError(`${p.title}${variantTitle ? ' (' + variantTitle + ')' : ''} is out of stock right now.`);
    if (qty > maxQty) throw new HttpError(`You can order up to ${maxQty} pieces of ${p.title}.`);
    if (typeof p.stock === 'number' && p.stock < qty) {
      throw new HttpError(p.stock > 0 ? `Only ${p.stock} left of ${p.title}.` : `${p.title} is out of stock right now.`);
    }
    lines.push({
      handle: p.handle,
      sku: p.sku || p.handle,
      title: p.title,
      variantId: variantTitle ? (p.variants.find((x) => x.title === variantTitle)?.id || '') : '',
      variant: variantTitle,
      price,
      mrp,
      qty,
      lineTotal: price * qty,
      image: (p.images || [])[0] || '',
    });
  }
  return lines;
}

export function couponDiscount(coupon, subtotal, nowIso = new Date().toISOString()) {
  if (!coupon || !coupon.active) return { ok: false, reason: 'This coupon code is not valid.' };
  if (coupon.expires && nowIso.slice(0, 10) > coupon.expires) return { ok: false, reason: 'This coupon has expired.' };
  if (coupon.minOrder && subtotal < coupon.minOrder) return { ok: false, reason: `This coupon works on orders of ₹${coupon.minOrder} or more.` };
  let amount = coupon.type === 'flat' ? Number(coupon.value) : Math.round((subtotal * Number(coupon.value)) / 100);
  if (coupon.maxDiscount) amount = Math.min(amount, Number(coupon.maxDiscount));
  amount = Math.max(0, Math.min(amount, subtotal));
  return { ok: true, amount };
}

export async function isFirstOrder(phone) {
  const p = normPhone(phone);
  if (!/^[6-9]\d{9}$/.test(p)) return false;
  const c = await readCustomer(p);
  return !c || !(c.placed > 0);
}

export async function quote({ items, phone, coupon: code }, { products, settings, coupons }) {
  const lines = priceLines(items, products, settings);
  const subtotal = lines.reduce((s, l) => s + l.lineTotal, 0);
  const mrpTotal = lines.reduce((s, l) => s + l.mrp * l.qty, 0);

  const options = [];
  let couponError = '';
  let couponApplied = '';
  const wanted = clean(code, 40).toUpperCase();
  if (wanted) {
    const c = coupons.find((x) => x.code.toUpperCase() === wanted);
    const r = couponDiscount(c, subtotal);
    if (r.ok) {
      if (c.oncePerPhone && phone) {
        const cust = await readCustomer(normPhone(phone));
        if (cust && (cust.couponsUsed || []).includes(c.code.toUpperCase())) {
          couponError = 'You have already used this coupon.';
        } else options.push({ amount: r.amount, label: `Coupon ${c.code.toUpperCase()}`, coupon: c.code.toUpperCase() });
      } else options.push({ amount: r.amount, label: `Coupon ${c.code.toUpperCase()}`, coupon: c.code.toUpperCase() });
    } else couponError = r.reason;
  }
  const fo = settings.firstOrderDiscount || {};
  let firstOrder = false;
  if (fo.enabled && Number(fo.percent) > 0 && phone && (await isFirstOrder(phone))) {
    firstOrder = true;
    let amount = Math.round((subtotal * Number(fo.percent)) / 100);
    if (Number(fo.maxAmount) > 0) amount = Math.min(amount, Number(fo.maxAmount));
    options.push({ amount, label: `First order ${fo.percent}% off` });
  }
  options.sort((a, b) => b.amount - a.amount);
  const best = options[0] || { amount: 0, label: '' };
  if (best.coupon) couponApplied = best.coupon;
  else if (wanted && !couponError && options.some((o) => o.coupon)) couponError = 'Your first-order discount is bigger, so we applied that instead.';

  const afterDiscount = subtotal - best.amount;
  const shipping = Number(settings.freeShippingAbove) > 0 && afterDiscount >= Number(settings.freeShippingAbove) ? 0 : Number(settings.shippingFee) || 0;
  const codFee = Number(settings.codFee) || 0;
  const total = Math.max(0, Math.round(afterDiscount + shipping + codFee));
  const minOrder = Number(settings.minOrder) || 0;

  return {
    lines,
    subtotal,
    mrpTotal,
    savings: mrpTotal - subtotal + best.amount,
    discount: best.amount,
    discountLabel: best.label,
    coupon: couponApplied,
    couponError,
    firstOrder,
    shipping,
    codFee,
    total,
    minOrderError: minOrder && subtotal < minOrder ? `Minimum order is ₹${minOrder}.` : '',
  };
}

export const PUBLIC_PRODUCT_FIELDS = ['handle', 'oldHandles', 'sku', 'title', 'category', 'price', 'mrp', 'images', 'description', 'note', 'badge', 'optionName', 'variants', 'available', 'featured', 'sort', 'stock'];

export function publicProduct(p) {
  const out = {};
  for (const k of PUBLIC_PRODUCT_FIELDS) out[k] = p[k];
  if (typeof out.stock === 'number') {
    if (out.stock <= 0) out.available = false;
    out.lowStock = out.stock > 0 && out.stock <= 5 ? out.stock : 0;
  }
  delete out.stock;
  return out;
}

