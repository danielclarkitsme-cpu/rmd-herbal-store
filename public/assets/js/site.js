/* RMD Herbal storefront script. No framework, no build step. */
(() => {
  'use strict';

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const rupees = (n) => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');
  const off = (price, mrp) => (mrp > price ? Math.round(((mrp - price) / mrp) * 100) : 0);
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
  };
  const sess = {
    get(k, d) { try { const v = sessionStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } },
    del(k) { try { sessionStorage.removeItem(k); } catch { /* ignore */ } },
  };

  // Shopify CDN photos can be resized with ?width=. Our own /img/ photos are already small.
  function imgUrl(u, w = 700) {
    if (!u) return '/assets/img/placeholder.svg';
    if (u.startsWith('https://cdn.shopify.com/')) return `${u}${u.includes('?') ? '&' : '?'}width=${w}`;
    if (w <= 600 && /^\/img\/[^/]+\.[a-z]+$/.test(u) && !u.includes('-sm.')) return u.replace(/\.([a-z]+)$/, '-sm.$1');
    return u;
  }

  const ICON = {
    bag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 7h12l-1 13H7L6 7Z"/><path d="M9 7a3 3 0 0 1 6 0"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
    wa: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z"/></svg>',
  };

  // ---------------- catalog ----------------
  let catalogPromise = null;
  function loadCatalog() {
    if (catalogPromise) return catalogPromise;
    const cached = sess.get('rmd_cat');
    const fresh = fetch('/api/products')
      .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then((d) => { sess.set('rmd_cat', { at: Date.now(), d }); return d; });
    catalogPromise = cached && Date.now() - cached.at < 60000 ? Promise.resolve(cached.d) : fresh.catch((e) => { if (cached) return cached.d; throw e; });
    return catalogPromise;
  }
  const findProduct = (cat, handle) => cat.products.find((p) => p.handle === handle || (p.oldHandles || []).includes(handle));
  function variantOf(p, variantId) {
    if (!p.variants || !p.variants.length) return null;
    return p.variants.find((v) => v.id === variantId) || (p.variants.length === 1 ? p.variants[0] : null);
  }
  function unitPrice(p, v) { return v ? Number(v.price ?? p.price) : Number(p.price); }
  function unitMrp(p, v) { return v ? Number(v.mrp ?? p.mrp) : Number(p.mrp); }

  // ---------------- cart ----------------
  const cart = {
    items() { return store.get('rmd_cart', []); },
    save(items) { store.set('rmd_cart', items); updateCartCount(); },
    add(handle, variantId, qty) {
      const items = cart.items();
      const found = items.find((i) => i.handle === handle && (i.variantId || '') === (variantId || ''));
      if (found) found.qty = Math.min(10, found.qty + qty);
      else items.push({ handle, variantId: variantId || '', qty: Math.min(10, qty) });
      cart.save(items);
    },
    setQty(idx, qty) {
      const items = cart.items();
      if (!items[idx]) return;
      if (qty < 1) items.splice(idx, 1);
      else items[idx].qty = Math.min(10, qty);
      cart.save(items);
    },
    clear() { cart.save([]); },
    count() { return cart.items().reduce((s, i) => s + i.qty, 0); },
  };
  function updateCartCount() {
    const n = cart.count();
    $$('[data-cart-count]').forEach((el) => { el.textContent = n; el.hidden = n === 0; });
  }

  // ---------------- meta pixel ----------------
  let pixelReady = false;
  function initPixel(id) {
    if (!id || pixelReady) return;
    pixelReady = true;
    /* eslint-disable */
    !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');
    /* eslint-enable */
    window.fbq('init', id);
    window.fbq('track', 'PageView');
  }
  function track(event, data, opts) {
    try { if (window.fbq) window.fbq('track', event, data || {}, opts || {}); } catch { /* ignore */ }
  }

  // ---------------- ui bits ----------------
  let toastTimer;
  function toast(html) {
    let el = $('#toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'toast';
      el.className = 'toast';
      el.setAttribute('role', 'status');
      document.body.appendChild(el);
    }
    el.innerHTML = html;
    requestAnimationFrame(() => el.classList.add('show'));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 4200);
  }

  function ageGate() {
    if (store.get('rmd_18', false)) return;
    const box = document.createElement('div');
    box.className = 'age-gate';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-labelledby', 'age-title');
    box.innerHTML = `<div class="age-box">
      <div class="logo"><b>RMD</b><span>HERBAL</span></div>
      <h2 id="age-title">Are you 18 or older?</h2>
      <p>This store sells adult intimate products. You must be 18 or older to enter.</p>
      <button class="btn btn-primary" type="button" id="age-yes">Yes, I am 18 or older</button>
      <a class="leave" href="https://www.google.com">No, take me away</a>
    </div>`;
    document.body.appendChild(box);
    document.body.style.overflow = 'hidden';
    const yes = $('#age-yes', box);
    yes.focus();
    yes.addEventListener('click', () => {
      store.set('rmd_18', true);
      box.remove();
      document.body.style.overflow = '';
    });
  }

  function fillContact(settings) {
    const phone = settings.phone || '';
    const wa = settings.whatsapp || '';
    $$('[data-phone]').forEach((el) => { el.textContent = phone.replace(/(\d{5})(\d{5})/, '$1 $2'); if (el.tagName === 'A') el.href = 'tel:+91' + phone; });
    $$('[data-email]').forEach((el) => { el.textContent = settings.email; if (el.tagName === 'A') el.href = 'mailto:' + settings.email; });
    $$('[data-wa]').forEach((el) => { el.href = `https://wa.me/${wa}?text=${encodeURIComponent(el.dataset.wa || 'Hi RMD Herbal, I have a question.')}`; });
    $$('[data-announce]').forEach((el) => { if (settings.announcement) el.textContent = settings.announcement; else el.hidden = true; });
    $$('[data-delivery]').forEach((el) => { el.textContent = settings.deliveryText || 'Delivered in 3–7 working days'; });
    $$('[data-founder-name]').forEach((el) => { el.textContent = settings.founderName || 'Dr. Malik'; });
    $$('img[data-founder-img]').forEach((el) => { if (settings.founderImage) el.src = imgUrl(settings.founderImage, 700); });
    $$('img[data-hero-img]').forEach((el) => { if (settings.heroImage) el.src = imgUrl(settings.heroImage, 900); });
    const fo = settings.firstOrderDiscount || {};
    $$('[data-first-offer]').forEach((el) => {
      if (fo.enabled && fo.percent > 0) el.innerHTML = `First order: <b>${Number(fo.percent)}% off</b>`;
      else el.hidden = true;
    });
    if (wa && !$('.wa-float')) {
      const a = document.createElement('a');
      a.className = 'wa-float';
      a.href = `https://wa.me/${wa}?text=${encodeURIComponent('Hi RMD Herbal, I have a question.')}`;
      a.target = '_blank';
      a.rel = 'noopener';
      a.setAttribute('aria-label', 'Chat with us on WhatsApp');
      a.innerHTML = ICON.wa;
      document.body.appendChild(a);
    }
  }

  function cardHTML(p) {
    const pct = off(p.price, p.mrp);
    const needsChoice = p.variants && p.variants.length > 1;
    const cta = !p.available
      ? '<button class="btn btn-ghost" disabled>Sold out</button>'
      : needsChoice
        ? `<a class="btn btn-dark" href="/products/${esc(p.handle)}">Choose ${esc((p.optionName || 'option').toLowerCase())}</a>`
        : `<button class="btn btn-dark" type="button" data-add="${esc(p.handle)}">Add to cart</button>`;
    return `<article class="card">
      <a class="card-img" href="/products/${esc(p.handle)}" aria-label="${esc(p.title)}">
        <img src="${esc(imgUrl(p.images[0], 600))}" alt="" loading="lazy" width="600" height="600">
        ${pct ? `<span class="card-off">${pct}% off</span>` : ''}
        ${!p.available ? '<span class="card-sold">Sold out</span>' : ''}
      </a>
      <div class="card-body">
        <a class="card-title" href="/products/${esc(p.handle)}">${esc(p.title)}</a>
        <div class="price-row"><span class="price-now price">${rupees(p.price)}</span>${p.mrp > p.price ? `<span class="price-was price">${rupees(p.mrp)}</span>` : ''}</div>
        ${cta}
      </div>
    </article>`;
  }

  function bindAddButtons(root, cat) {
    root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-add]');
      if (!b) return;
      const p = findProduct(cat, b.dataset.add);
      if (!p) return;
      const v = variantOf(p, '');
      cart.add(p.handle, v ? v.id : '', 1);
      track('AddToCart', { content_ids: [p.sku || p.handle], content_name: p.title, content_type: 'product', value: unitPrice(p, v), currency: 'INR' });
      toast(`<p>Added ${esc(p.title)}</p><a class="btn btn-blush" href="/cart">View cart</a>`);
    });
  }

  function skeletonGrid(n = 4) {
    return Array.from({ length: n }, () => '<div class="skeleton" style="aspect-ratio:3/4"></div>').join('');
  }

  // ---------------- pages ----------------
  const pages = {};

  pages.home = async (cat) => {
    const grid = $('#featured');
    const list = cat.products.filter((p) => p.featured).slice(0, 8);
    grid.innerHTML = (list.length ? list : cat.products.slice(0, 8)).map(cardHTML).join('');
    bindAddButtons(grid, cat);
    const chips = $('#home-cats');
    if (chips) chips.innerHTML = (cat.settings.categories || []).map((c) => `<a class="chip" href="/collections/${esc(c.slug)}">${esc(c.name)}</a>`).join('');
  };

  pages.shop = async (cat) => {
    const grid = $('#shop-grid');
    const chips = $('#shop-cats');
    const sortSel = $('#shop-sort');
    const pathCat = location.pathname.startsWith('/collections/') ? location.pathname.split('/')[2] : '';
    let current = new URLSearchParams(location.search).get('c') || (pathCat && pathCat !== 'all' ? pathCat : '');
    const cats = cat.settings.categories || [];
    function render() {
      const c = cats.find((x) => x.slug === current);
      $('#shop-title').textContent = c ? c.name : 'All products';
      $('#shop-blurb').textContent = c ? c.blurb || '' : 'Every product ships in a plain parcel with cash on delivery.';
      document.title = `${c ? c.name : 'All products'} – RMD Herbal`;
      chips.innerHTML = [`<button class="chip" type="button" data-cat="" aria-pressed="${!current}">All</button>`]
        .concat(cats.map((x) => `<button class="chip" type="button" data-cat="${esc(x.slug)}" aria-pressed="${current === x.slug}">${esc(x.name)}</button>`))
        .join('');
      let list = cat.products.filter((p) => !current || p.category === current);
      const s = sortSel.value;
      if (s === 'low') list = [...list].sort((a, b) => a.price - b.price);
      if (s === 'high') list = [...list].sort((a, b) => b.price - a.price);
      list = [...list].sort((a, b) => Number(b.available) - Number(a.available));
      grid.innerHTML = list.length ? list.map(cardHTML).join('') : '<p class="empty">No products here yet.</p>';
    }
    chips.addEventListener('click', (e) => {
      const b = e.target.closest('[data-cat]');
      if (!b) return;
      current = b.dataset.cat;
      history.replaceState(null, '', current ? `/collections/${current}` : '/collections/all');
      render();
    });
    sortSel.addEventListener('change', render);
    bindAddButtons(grid, cat);
    render();
  };

  pages.product = async (cat) => {
    const root = $('#pdp');
    const handle = decodeURIComponent(location.pathname.split('/products/')[1] || new URLSearchParams(location.search).get('handle') || '').replace(/\/$/, '');
    const p = findProduct(cat, handle);
    if (!p) {
      root.innerHTML = `<div class="empty"><p>We could not find this product.</p><a class="btn btn-primary" href="/collections/all">See all products</a></div>`;
      document.title = 'Product not found – RMD Herbal';
      return;
    }
    if (p.handle !== handle) history.replaceState(null, '', `/products/${p.handle}`);
    document.title = `${p.title} – RMD Herbal`;
    const metaDesc = $('meta[name="description"]');
    if (metaDesc) metaDesc.content = `${p.title} at ${rupees(p.price)}. Cash on delivery, plain parcel, delivered in 3–7 working days.`;
    const catName = (cat.settings.categories || []).find((c) => c.slug === p.category)?.name;

    let variantId = p.variants && p.variants.length === 1 ? p.variants[0].id : '';
    let qty = 1;
    let imgIdx = 0;

    function currentVariant() { return variantOf(p, variantId); }
    function render() {
      const v = currentVariant();
      const price = unitPrice(p, v);
      const mrp = unitMrp(p, v);
      const pct = off(price, mrp);
      const available = p.available && (!v || v.available !== false);
      const needs = p.variants && p.variants.length > 1 && !v;
      root.innerHTML = `
        <nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/collections/${esc(p.category || 'all')}">${esc(catName || 'Shop')}</a> / <span>${esc(p.title)}</span></nav>
        <div class="pdp">
          <div class="gallery">
            <div class="gallery-main"><img src="${esc(imgUrl(p.images[imgIdx], 1000))}" alt="${esc(p.title)}" width="1000" height="1000"></div>
            ${p.images.length > 1 ? `<div class="thumbs">${p.images.map((u, i) => `<button type="button" data-img="${i}" aria-current="${i === imgIdx}" aria-label="Photo ${i + 1}"><img src="${esc(imgUrl(u, 160))}" alt="" loading="lazy"></button>`).join('')}</div>` : ''}
          </div>
          <div>
            <h1>${esc(p.title)}</h1>
            <div class="price-row"><span class="price-now price">${rupees(price)}</span>${mrp > price ? `<span class="price-was price">${rupees(mrp)}</span><span class="save-pill">Save ${rupees(mrp - price)} (${pct}%)</span>` : ''}</div>
            <p class="tax-line">${Number(cat.settings.shippingFee) > 0 || Number(cat.settings.codFee) > 0 ? 'Any delivery charge is shown at checkout.' : 'Free delivery.'} Pay in cash when it arrives.</p>
            ${p.variants && p.variants.length > 1 ? `<p class="opt-label">${esc(p.optionName || 'Option')}${v ? `: <span style="font-weight:500">${esc(v.title)}</span>` : ''}</p>
              <div class="opts" role="group" aria-label="${esc(p.optionName || 'Option')}">${p.variants.map((x) => `<button type="button" data-var="${esc(x.id)}" aria-pressed="${x.id === variantId}" ${x.available === false ? 'disabled' : ''}>${esc(x.title)}</button>`).join('')}</div>` : ''}
            ${p.variants && p.variants.length === 1 && p.optionName ? `<p class="opt-label">${esc(p.optionName)}: <span style="font-weight:500">${esc(p.variants[0].title)}</span></p>` : ''}
            ${p.lowStock ? `<p class="low-stock">Only ${p.lowStock} left</p>` : ''}
            ${available ? `
              <div class="buy-row">
                <div class="qty" aria-label="Quantity"><button type="button" data-q="-1" aria-label="One less">−</button><input type="number" min="1" max="10" value="${qty}" aria-label="Quantity" id="pdp-qty"><button type="button" data-q="1" aria-label="One more">+</button></div>
                <button class="btn btn-dark" type="button" id="pdp-add" ${needs ? 'disabled' : ''}>${needs ? `Choose ${esc((p.optionName || 'option').toLowerCase())}` : 'Add to cart'}</button>
              </div>
              <button class="btn btn-primary btn-block" type="button" id="pdp-buy" ${needs ? 'disabled' : ''}>Buy now, pay on delivery</button>`
              : '<button class="btn btn-ghost btn-block" disabled>Sold out for now</button><p class="sum-note">Message us on WhatsApp and we will tell you when it is back.</p>'}
            ${p.note ? `<div class="note-box">${esc(p.note)}</div>` : ''}
            <ul class="perks">
              <li>${ICON.check}<span>Cash on delivery, no advance payment</span></li>
              <li>${ICON.check}<span>Plain parcel, no product name on the outside</span></li>
              <li>${ICON.check}<span data-delivery>${esc(cat.settings.deliveryText || 'Delivered in 3–7 working days')}</span></li>
            </ul>
            ${p.description ? `<div class="desc">${esc(p.description)}</div>` : ''}
          </div>
        </div>`;
      const sticky = $('#sticky-buy');
      if (sticky) {
        sticky.innerHTML = available
          ? `<button class="btn btn-dark" type="button" data-sticky="add" ${needs ? 'disabled' : ''}>Add · ${rupees(price)}</button><button class="btn btn-primary" type="button" data-sticky="buy" ${needs ? 'disabled' : ''}>Buy now (COD)</button>`
          : '<button class="btn btn-ghost" disabled>Sold out</button>';
        document.body.classList.add('has-sticky');
      }
    }

    function add(goCheckout) {
      const v = currentVariant();
      if (p.variants && p.variants.length > 1 && !v) return;
      cart.add(p.handle, v ? v.id : '', qty);
      track('AddToCart', { content_ids: [p.sku || p.handle], content_name: p.title, content_type: 'product', value: unitPrice(p, v) * qty, currency: 'INR' });
      if (goCheckout) { location.href = '/checkout'; return; }
      toast(`<p>Added to cart</p><a class="btn btn-blush" href="/checkout">Checkout</a>`);
    }

    document.addEventListener('click', (e) => {
      const t = e.target.closest('[data-img],[data-var],[data-q],#pdp-add,#pdp-buy,[data-sticky]');
      if (!t) return;
      if (t.dataset.img) { imgIdx = Number(t.dataset.img); render(); return; }
      if (t.dataset.var) { variantId = t.dataset.var; render(); return; }
      if (t.dataset.q) { qty = Math.max(1, Math.min(10, qty + Number(t.dataset.q))); $('#pdp-qty').value = qty; return; }
      if (t.id === 'pdp-add' || t.dataset.sticky === 'add') add(false);
      if (t.id === 'pdp-buy' || t.dataset.sticky === 'buy') add(true);
    });
    root.addEventListener('change', (e) => {
      if (e.target.id === 'pdp-qty') { qty = Math.max(1, Math.min(10, Math.floor(Number(e.target.value)) || 1)); e.target.value = qty; }
    });
    render();
    track('ViewContent', { content_ids: [p.sku || p.handle], content_name: p.title, content_type: 'product', value: p.price, currency: 'INR' });
    const ld = document.createElement('script');
    ld.type = 'application/ld+json';
    ld.textContent = JSON.stringify({
      '@context': 'https://schema.org', '@type': 'Product', name: p.title, image: p.images.map((u) => new URL(imgUrl(u, 1000), location.origin).href),
      description: p.description, sku: p.sku, brand: { '@type': 'Brand', name: 'RMD Herbal' },
      offers: { '@type': 'Offer', priceCurrency: 'INR', price: p.price, availability: p.available ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock', url: location.href },
    });
    document.head.appendChild(ld);
  };

  function cartLines(cat) {
    const lines = [];
    const items = cart.items();
    items.forEach((i, idx) => {
      const p = findProduct(cat, i.handle);
      if (!p) return;
      const v = variantOf(p, i.variantId);
      lines.push({ idx, p, v, qty: i.qty, price: unitPrice(p, v), mrp: unitMrp(p, v), ok: p.available && (!v || v.available !== false) });
    });
    // drop items that no longer exist
    if (lines.length !== items.length) cart.save(lines.map((l) => ({ handle: l.p.handle, variantId: l.v ? l.v.id : '', qty: l.qty })));
    return lines;
  }

  pages.cart = async (cat) => {
    const root = $('#cart-root');
    function render() {
      const lines = cartLines(cat);
      if (!lines.length) {
        root.innerHTML = `<div class="empty"><p>Your cart is empty.</p><a class="btn btn-primary" href="/collections/all">Start shopping</a></div>`;
        return;
      }
      const sub = lines.reduce((s, l) => s + l.price * l.qty, 0);
      const mrp = lines.reduce((s, l) => s + l.mrp * l.qty, 0);
      const bad = lines.some((l) => !l.ok);
      root.innerHTML = `<div class="two-col">
        <section class="panel" aria-label="Items in your cart">
          ${lines.map((l, i) => `<div class="cart-line">
            <a href="/products/${esc(l.p.handle)}"><img src="${esc(imgUrl(l.p.images[0], 200))}" alt=""></a>
            <div>
              <a class="t" href="/products/${esc(l.p.handle)}">${esc(l.p.title)}</a>
              ${l.v && l.p.variants.length > 1 ? `<div class="v">${esc(l.p.optionName || 'Option')}: ${esc(l.v.title)}</div>` : ''}
              ${!l.ok ? '<div class="v" style="color:#b00020;font-weight:700">Sold out – please remove</div>' : ''}
              <div class="qty"><button type="button" data-cq="${i}" data-d="-1" aria-label="One less">−</button><input type="number" value="${l.qty}" min="1" max="10" data-ci="${i}" aria-label="Quantity"><button type="button" data-cq="${i}" data-d="1" aria-label="One more">+</button></div>
            </div>
            <div style="text-align:right"><div class="price-now price">${rupees(l.price * l.qty)}</div><button class="link-btn" type="button" data-rm="${i}">Remove</button></div>
          </div>`).join('')}
        </section>
        <aside class="panel">
          <h2>Order summary</h2>
          <div class="sum-row"><span>Items (${lines.reduce((s, l) => s + l.qty, 0)})</span><span class="price">${rupees(sub)}</span></div>
          ${mrp > sub ? `<div class="sum-row discount"><span>You save on MRP</span><span class="price">${rupees(mrp - sub)}</span></div>` : ''}
          <div class="sum-row total"><span>Subtotal</span><span class="price">${rupees(sub)}</span></div>
          <p class="sum-note">${cat.settings.firstOrderDiscount?.enabled ? `First order? ${cat.settings.firstOrderDiscount.percent}% off is added at checkout. ` : ''}Delivery and COD charges are shown at checkout.</p>
          <a class="btn btn-primary btn-block" href="/checkout" style="margin-top:16px" ${bad ? 'aria-disabled="true" onclick="return false"' : ''}>Checkout – pay on delivery</a>
        </aside>
      </div>`;
    }
    root.addEventListener('click', (e) => {
      const lines = cartLines(cat);
      const q = e.target.closest('[data-cq]');
      const rm = e.target.closest('[data-rm]');
      if (q) { const l = lines[Number(q.dataset.cq)]; cart.setQty(l.idx, l.qty + Number(q.dataset.d)); render(); }
      if (rm) { const l = lines[Number(rm.dataset.rm)]; cart.setQty(l.idx, 0); render(); }
    });
    root.addEventListener('change', (e) => {
      if (e.target.dataset.ci === undefined) return;
      const l = cartLines(cat)[Number(e.target.dataset.ci)];
      cart.setQty(l.idx, Math.floor(Number(e.target.value)) || 1);
      render();
    });
    render();
  };

  const STATES = ['Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal'];
  const STATE_ALIAS = { orissa: 'Odisha', pondicherry: 'Puducherry', chattisgarh: 'Chhattisgarh', chhatisgarh: 'Chhattisgarh', uttaranchal: 'Uttarakhand', newdelhi: 'Delhi', nctofdelhi: 'Delhi', dadraandnagarhaveli: 'Dadra and Nagar Haveli and Daman and Diu', damananddiu: 'Dadra and Nagar Haveli and Daman and Diu' };
  const normState = (v) => String(v || '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z]/g, '');
  const matchState = (v) => STATES.find((s) => normState(s) === normState(v)) || STATE_ALIAS[normState(v)] || '';
  const FI = {
    user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="10" r="3.2"/><path d="M5.9 18.5a7.4 7.4 0 0 1 12.2 0"/></svg>',
    phone: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6.6 10.8a15.2 15.2 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25c1.1.37 2.3.57 3.6.57a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1L6.6 10.8Z"/></svg>',
    pin: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7Zm0 9.6A2.6 2.6 0 1 1 12 6.4a2.6 2.6 0 0 1 0 5.2Z"/></svg>',
    bag: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 7V6a4 4 0 0 1 8 0v1h2.2a1 1 0 0 1 1 .92l1 12A1 1 0 0 1 19.2 21H4.8a1 1 0 0 1-1-1.08l1-12A1 1 0 0 1 5.8 7H8Zm2 0h4V6a2 2 0 1 0-4 0v1Zm-1 3.2a1 1 0 1 0 0 2 1 1 0 0 0 0-2Zm6 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z"/></svg>',
  };
  const rs = (n) => 'Rs. ' + (Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  pages.checkout = async (cat) => {
    const root = $('#checkout-root');
    const lines = cartLines(cat);
    if (!lines.length) {
      root.innerHTML = `<div class="empty"><p>Your cart is empty.</p><a class="btn btn-primary" href="/collections/all">Start shopping</a></div>`;
      return;
    }
    const s = cat.settings;
    if (s.storeOpen === false) {
      root.innerHTML = `<div class="empty"><p>${esc(s.closedMessage)}</p></div>`;
      return;
    }
    let token = sess.get('rmd_ct');
    if (!token) { token = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random()).replace(/-/g, '').slice(0, 32); sess.set('rmd_ct', token); }
    store.set('rmd_me', null);
    const startTotal = lines.reduce((a, l) => a + l.price * l.qty, 0);
    track('InitiateCheckout', { value: startTotal, currency: 'INR', num_items: lines.reduce((a, l) => a + l.qty, 0) });

    const req = '<span class="req" aria-hidden="true">*</span>';
    root.innerHTML = `<form class="two-col co-layout" id="co-form" novalidate>
      <section class="panel co-form">
        <h2>Delivery details</h2>
        <div id="co-error" class="form-error" hidden></div>
        <div class="co-fields">
          <div class="field" data-f="name"><label for="f-name">Full Name${req}</label>
            <div class="ig"><span class="ic">${FI.user}</span><input id="f-name" name="name" autocomplete="name" required maxlength="80" placeholder="First and Last name"></div><div class="err"></div></div>
          <div class="field" data-f="phone"><label for="f-phone">Mobile Number${req}</label>
            <div class="ig"><span class="ic">${FI.phone}</span><input id="f-phone" name="phone" type="tel" inputmode="numeric" autocomplete="tel-national" maxlength="14" required placeholder="Mobile Number"></div><div class="err"></div></div>
          <div class="field" data-f="line1"><label for="f-line1">Complete Full Address${req}</label>
            <div class="ig"><span class="ic">${FI.pin}</span><input id="f-line1" name="line1" autocomplete="street-address" required maxlength="200" placeholder="House No. / Building Name / Street"></div><div class="err"></div></div>
          <div class="field" data-f="landmark"><label for="f-land">Landmark (Famous Spot Nearby)</label>
            <div class="ig"><span class="ic">${FI.pin}</span><input id="f-land" name="landmark" maxlength="120" placeholder="Nearby School, Hospital, Shop ..."></div><div class="err"></div></div>
          <div class="field" data-f="pincode"><label for="f-pin">Pincode${req}</label>
            <div class="ig"><span class="ic ic-hash" aria-hidden="true">#</span><input id="f-pin" name="pincode" inputmode="numeric" autocomplete="postal-code" maxlength="6" required placeholder="Enter 6 Digit Pincode"></div><div class="err"></div><div class="hint" id="pin-hint"></div></div>
          <div class="field" data-f="state"><label for="f-state">State${req}</label>
            <select id="f-state" name="state" class="sel" required autocomplete="address-level1"><option value="">State</option>${STATES.map((x) => `<option>${esc(x)}</option>`).join('')}</select><div class="err"></div></div>
          <div class="field" data-f="city"><label for="f-city">City${req}</label>
            <select id="f-city" class="sel" required><option value="">City</option><option value="__other">My city is not listed – type it</option></select>
            <div class="ig city-other" id="city-other" hidden><span class="ic">${FI.pin}</span><input id="f-city-other" autocomplete="address-level2" maxlength="60" placeholder="Type your city / district"></div>
            <div class="hint" id="city-hint">Enter your pincode and we fill your city.</div><div class="err"></div></div>
          <div class="hp" aria-hidden="true"><label>Website <input name="website" tabindex="-1" autocomplete="off"></label></div>
          <button class="buy-btn" type="submit" id="co-submit">${FI.bag}<span>BUY IT NOW - ${rs(startTotal)}</span></button>
          <p class="secure-line"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>Cash on delivery. Plain parcel. Your details are only shared with the courier.</p>
        </div>
      </section>
      <aside class="panel">
        <h2>Your order</h2>
        <div class="mini-lines">${lines.map((l) => `<div class="mini-line"><img src="${esc(imgUrl(l.p.images[0], 120))}" alt=""><div><div>${esc(l.p.title)}</div><div class="q">${l.v && l.p.variants.length > 1 ? esc(l.v.title) + ' · ' : ''}Qty ${l.qty}</div></div><div class="price">${rupees(l.price * l.qty)}</div></div>`).join('')}</div>
        <label for="f-coupon" class="sr-only">Coupon code</label>
        <div class="coupon-row"><input id="f-coupon" placeholder="Coupon code" maxlength="30" autocomplete="off"><button type="button" id="coupon-apply">Apply</button></div>
        <p class="coupon-msg" id="coupon-msg" hidden></p>
        <div id="co-sum"></div>
      </aside>
    </form>`;

    const form = $('#co-form');
    const f = (n) => form.elements[n];
    const citySel = $('#f-city');
    const cityOther = $('#f-city-other');
    const stateSel = $('#f-state');

    let lastQuote = null;
    let coupon = '';
    let quoteSeq = 0;
    let placing = false;
    const cleanPhone = (v) => { let p = String(v || '').replace(/\D/g, ''); if (p.length === 12 && p.startsWith('91')) p = p.slice(2); if (p.length === 11 && p.startsWith('0')) p = p.slice(1); return p; };

    async function refreshQuote() {
      const seq = ++quoteSeq;
      const phone = cleanPhone(f('phone').value);
      const body = { items: cart.items(), phone: /^[6-9]\d{9}$/.test(phone) ? phone : '', coupon };
      try {
        const r = await fetch('/api/quote', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((x) => x.json());
        if (seq !== quoteSeq) return;
        if (!r.ok) { showError(r.error); $('#co-submit').disabled = true; return; }
        lastQuote = r.quote;
        renderSummary();
      } catch {
        if (seq === quoteSeq) showError('Could not load prices. Check your internet and refresh the page.');
      }
    }

    function setButton() {
      const btn = $('#co-submit');
      const q = lastQuote;
      if (placing) { btn.disabled = true; btn.innerHTML = `${FI.bag}<span>Placing your order…</span>`; return; }
      btn.disabled = Boolean(q && q.minOrderError);
      btn.innerHTML = `${FI.bag}<span>${q && q.minOrderError ? esc(q.minOrderError) : `BUY IT NOW - ${rs(q ? q.total : startTotal)}`}</span>`;
    }

    function renderSummary() {
      const q = lastQuote;
      if (!q) return;
      $('#co-sum').innerHTML = `
        <div class="sum-row"><span>Items</span><span class="price">${rupees(q.subtotal)}</span></div>
        ${q.discount ? `<div class="sum-row discount"><span>${esc(q.discountLabel)}</span><span class="price">− ${rupees(q.discount)}</span></div>` : ''}
        <div class="sum-row"><span>Delivery</span><span class="price">${q.shipping ? rupees(q.shipping) : 'Free'}</span></div>
        ${q.codFee ? `<div class="sum-row"><span>COD charge</span><span class="price">${rupees(q.codFee)}</span></div>` : ''}
        <div class="sum-row total"><span>Pay on delivery</span><span class="price">${rupees(q.total)}</span></div>
        ${!q.discount && s.firstOrderDiscount?.enabled ? `<p class="sum-note">Enter your mobile number to check your first-order ${s.firstOrderDiscount.percent}% off.</p>` : ''}
        ${q.savings > 0 ? `<p class="sum-note" style="color:var(--ok);font-weight:700">You save ${rupees(q.savings)} on this order</p>` : ''}`;
      const msg = $('#coupon-msg');
      if (coupon) {
        msg.hidden = false;
        if (q.coupon) { msg.className = 'coupon-msg ok'; msg.textContent = `Coupon ${q.coupon} applied.`; }
        else { msg.className = 'coupon-msg bad'; msg.textContent = q.couponError || 'This coupon did not apply.'; }
      } else msg.hidden = true;
      setButton();
    }

    function showError(msg) {
      const el = $('#co-error');
      el.textContent = msg;
      el.hidden = !msg;
      if (msg) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    function setFieldError(name, msg) {
      const box = form.querySelector(`[data-f="${name}"]`);
      if (!box) return;
      box.classList.toggle('bad', Boolean(msg));
      $('.err', box).textContent = msg || '';
    }

    let phoneTimer;
    f('phone').addEventListener('input', () => {
      clearTimeout(phoneTimer);
      phoneTimer = setTimeout(() => { if (/^[6-9]\d{9}$/.test(cleanPhone(f('phone').value)) || !f('phone').value) refreshQuote(); }, 350);
    });
    $('#coupon-apply').addEventListener('click', () => { coupon = $('#f-coupon').value.trim().toUpperCase(); refreshQuote(); });
    $('#f-coupon').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('#coupon-apply').click(); } });

    // City: a list from the pincode, or the customer types it.
    function setCities(list) {
      const uniq = [...new Set(list.map((c) => String(c || '').trim()).filter((c) => c && c.toUpperCase() !== 'NA'))];
      citySel.innerHTML = `<option value="">City</option>${uniq.map((c) => `<option>${esc(c)}</option>`).join('')}<option value="__other">My city is not listed – type it</option>`;
      if (uniq.length) citySel.value = uniq[0];
      syncCity();
    }
    function syncCity() {
      const other = citySel.value === '__other';
      $('#city-other').hidden = !other;
      if (other) cityOther.focus();
    }
    form.addEventListener('input', (e) => { const box = e.target.closest('[data-f]'); if (box && box.classList.contains('bad')) setFieldError(box.dataset.f, ''); });
    citySel.addEventListener('change', () => { syncCity(); setFieldError('city', ''); });
    stateSel.addEventListener('change', () => setFieldError('state', ''));
    const cityValue = () => (citySel.value === '__other' ? cityOther.value.trim() : citySel.value);

    let pinSeq = 0;
    f('pincode').addEventListener('input', async () => {
      const pin = f('pincode').value.replace(/\D/g, '').slice(0, 6);
      f('pincode').value = pin;
      const hint = $('#pin-hint');
      if (pin.length !== 6) { hint.textContent = ''; return; }
      const seq = ++pinSeq;
      hint.textContent = 'Checking pincode…';
      try {
        const res = await fetch(`https://api.postalpincode.in/pincode/${pin}`).then((r) => r.json());
        if (seq !== pinSeq) return;
        const offices = (res && res[0] && res[0].Status === 'Success' && res[0].PostOffice) || [];
        if (offices.length) {
          const po = offices[0];
          let st = matchState(po.State);
          if (!st && po.State) { stateSel.insertAdjacentHTML('beforeend', `<option>${esc(po.State)}</option>`); st = po.State; }
          if (st) stateSel.value = st;
          setCities([po.District, ...offices.map((o) => o.Block)]);
          $('#city-hint').textContent = '';
          setFieldError('state', ''); setFieldError('city', ''); setFieldError('pincode', '');
          hint.textContent = `${po.District}, ${po.State}`;
        } else {
          hint.textContent = 'We could not find this pincode. Please check it, or choose your state and type your city.';
          setCities([]);
        }
      } catch {
        if (seq === pinSeq) { hint.textContent = ''; $('#city-hint').textContent = 'Choose "My city is not listed" and type your city.'; }
      }
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (placing) return;
      showError('');
      ['name', 'phone', 'line1', 'pincode', 'city', 'state'].forEach((n) => setFieldError(n, ''));
      const data = Object.fromEntries(new FormData(form).entries());
      data.city = cityValue();
      data.state = stateSel.value;
      const phone = cleanPhone(data.phone);
      const errs = {};
      if (String(data.name).trim().length < 2) errs.name = 'Please enter your full name.';
      if (!/^[6-9]\d{9}$/.test(phone)) errs.phone = 'Please enter a valid 10-digit mobile number.';
      if (String(data.line1).trim().length < 6) errs.line1 = 'Please enter your complete address (house no., street, area).';
      if (!/^[1-9]\d{5}$/.test(data.pincode)) errs.pincode = 'Please enter a valid 6-digit pincode.';
      if (!data.state) errs.state = 'Please choose your state.';
      if (!data.city) errs.city = citySel.value === '__other' ? 'Please type your city.' : 'Please choose your city.';
      if (Object.keys(errs).length) {
        Object.entries(errs).forEach(([k, v]) => setFieldError(k, v));
        form.querySelector('.field.bad input, .field.bad select')?.focus();
        return;
      }
      if (!lastQuote || cleanPhone(f('phone').value) !== phone) await refreshQuote();
      placing = true;
      setButton();
      const payload = {
        customer: { name: data.name, phone, altPhone: '', email: '' },
        address: { line1: data.line1, line2: '', landmark: data.landmark, city: data.city, state: data.state, pincode: data.pincode },
        items: cart.items(),
        coupon,
        note: '',
        website: data.website,
        clientToken: token,
        expectedTotal: lastQuote ? lastQuote.total : undefined,
      };
      try {
        const res = await fetch('/api/order', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
        const r = await res.json();
        if (!r.ok) {
          placing = false;
          if (r.fields) Object.entries(r.fields).forEach(([k, v]) => setFieldError(k, v));
          if (r.priceChanged && r.quote) lastQuote = r.quote;
          showError(r.error || 'Order could not be placed. Please try again.');
          renderSummary();
          setButton();
          return;
        }
        sess.set('rmd_last_order', r.order);
        sess.del('rmd_ct');
        cart.clear();
        track('Purchase', { value: r.order.total, currency: 'INR', content_type: 'product', content_ids: r.order.items.map((i) => i.sku), num_items: r.order.items.reduce((a, i) => a + i.qty, 0) }, { eventID: r.order.id });
        location.href = `/thank-you?order=${encodeURIComponent(r.order.id)}`;
      } catch {
        placing = false;
        showError('No internet connection. Your order was not placed yet. Please try again.');
        setButton();
      }
    });

    refreshQuote();
  };

  pages.thankyou = async (cat) => {
    const root = $('#ty-root');
    const id = new URLSearchParams(location.search).get('order') || '';
    const o = sess.get('rmd_last_order', null);
    const order = o && o.id === id ? o : null;
    const s = cat.settings;
    const waText = order
      ? `Hi RMD Herbal, I placed order ${order.id} for ${rupees(order.total)} (Cash on Delivery). Please confirm my order.`
      : `Hi RMD Herbal, I placed order ${id}. Please confirm my order.`;
    root.innerHTML = `<div class="ty">
      <div class="ty-mark">${ICON.check}</div>
      <h1>Order placed${order ? `, ${esc(order.name.split(' ')[0])}` : ''}!</h1>
      <div class="oid">Order ${esc(id)}</div>
      ${order ? `<p class="pay">Keep <b class="price">${rupees(order.total)}</b> ready in cash when it arrives.</p>` : '<p class="pay">Pay when your parcel arrives.</p>'}
      <div class="actions">
        <a class="btn btn-wa" target="_blank" rel="noopener" href="https://wa.me/${esc(s.whatsapp)}?text=${encodeURIComponent(waText)}">${ICON.wa} Confirm my order on WhatsApp</a>
        <a class="btn btn-ghost" href="/track?order=${encodeURIComponent(id)}">Track this order</a>
      </div>
      <ol class="steps">
        <li><h3>We confirm your order</h3><p>We call or WhatsApp you on ${order ? esc(order.phone) : 'your number'} within one working day.</p></li>
        <li><h3>We pack it in a plain box</h3><p>No product name or brand photo on the outside.</p></li>
        <li><h3>You pay when it arrives</h3><p>${esc(s.deliveryText || 'Delivered in 3–7 working days')}. Pay the delivery person in cash.</p></li>
      </ol>
    </div>`;
  };

  pages.track = async () => {
    const form = $('#track-form');
    const out = $('#track-out');
    const params = new URLSearchParams(location.search);
    if (params.get('order')) form.elements.orderId.value = params.get('order');
    const saved = store.get('rmd_me', null);
    if (saved?.phone) form.elements.phone.value = saved.phone;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      out.innerHTML = '<p>Checking…</p>';
      try {
        const r = await fetch('/api/track', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ orderId: form.elements.orderId.value, phone: form.elements.phone.value }) }).then((x) => x.json());
        if (!r.ok) { out.innerHTML = `<div class="form-error">${esc(r.error)}</div>`; return; }
        const o = r.order;
        const flow = ['new', 'confirmed', 'packed', 'shipped', 'delivered'];
        const reached = flow.indexOf(o.status);
        const labels = { new: 'Order placed', confirmed: 'Confirmed', packed: 'Packed', shipped: 'Shipped', delivered: 'Delivered' };
        const when = (st) => { const h = o.history.filter((x) => x.status === st).pop(); return h ? new Date(h.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : ''; };
        const stopped = o.status === 'cancelled' || o.status === 'rto';
        out.innerHTML = `<div class="panel" style="margin-top:22px">
          <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:center"><h2 style="margin:0">Order ${esc(o.id)}</h2><span class="status-pill">${esc(o.statusLabel)}</span></div>
          <p class="sum-note">Placed ${new Date(o.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })} · Delivery to ${esc(o.city)} ${esc(o.pincode)}</p>
          ${stopped ? `<p>This order is ${esc(o.statusLabel.toLowerCase())}. Message us on WhatsApp if you have a question.</p>` : `<ol class="timeline">${flow.map((st, i) => `<li class="${i <= reached ? 'done' : ''}"><b>${labels[st]}</b><div class="when">${esc(when(st))}</div></li>`).join('')}</ol>`}
          ${o.tracking ? `<p><b>Courier:</b> ${esc(o.tracking.courier || '')} · <b>AWB:</b> ${esc(o.tracking.awb)}${o.tracking.url ? ` · <a href="${esc(o.tracking.url)}" target="_blank" rel="noopener">Track with courier</a>` : ` · <a href="https://shiprocket.co/tracking/${encodeURIComponent(o.tracking.awb)}" target="_blank" rel="noopener">Track with courier</a>`}</p>` : ''}
          <div class="mini-lines" style="margin-top:14px">${o.items.map((i) => `<div class="mini-line"><img src="${esc(imgUrl(i.image, 120))}" alt=""><div><div>${esc(i.title)}</div><div class="q">${i.variant ? esc(i.variant) + ' · ' : ''}Qty ${i.qty}</div></div><div class="price">${rupees(i.lineTotal)}</div></div>`).join('')}</div>
          <div class="sum-row total"><span>To pay on delivery</span><span class="price">${rupees(o.total)}</span></div>
        </div>`;
      } catch {
        out.innerHTML = '<div class="form-error">No internet connection. Please try again.</div>';
      }
    });
    if (form.elements.orderId.value && form.elements.phone.value) form.requestSubmit();
  };

  pages.contact = async () => {
    const form = $('#contact-form');
    if (!form) return;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = form.querySelector('button[type=submit]');
      btn.disabled = true;
      try {
        const body = JSON.stringify(Object.fromEntries(new FormData(form).entries()));
        const r = await fetch('/api/contact', { method: 'POST', headers: { 'content-type': 'application/json' }, body });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j.ok) throw new Error(j.error || '');
        form.innerHTML = '<p style="font-weight:700;color:var(--ok)">Thank you. We got your message and will reply soon.</p>';
      } catch (err) {
        btn.disabled = false;
        alertBox(form, (err && err.message) || 'Message could not be sent. Please WhatsApp us instead.');
      }
    });
  };
  function alertBox(el, msg) {
    let b = $('.form-error', el);
    if (!b) { b = document.createElement('div'); b.className = 'form-error'; el.prepend(b); }
    b.textContent = msg;
  }

  // ---------------- boot ----------------
  document.addEventListener('DOMContentLoaded', async () => {
    updateCartCount();
    ageGate();
    const menu = $('.menu-btn');
    if (menu) menu.addEventListener('click', () => {
      const nav = $('.nav');
      const open = nav.classList.toggle('open');
      menu.setAttribute('aria-expanded', String(open));
    });
    const page = document.body.dataset.page;
    const needsCatalog = ['home', 'shop', 'product', 'cart', 'checkout', 'thankyou'].includes(page);
    if (needsCatalog) {
      const g = $('#featured') || $('#shop-grid');
      if (g && !g.children.length) g.innerHTML = skeletonGrid(page === 'home' ? 4 : 8);
    }
    try {
      const cat = await loadCatalog();
      fillContact(cat.settings);
      initPixel(cat.settings.metaPixelId);
      if (pages[page]) await pages[page](cat);
    } catch (err) {
      console.error(err);
      const main = $('main');
      if (needsCatalog && main) {
        const box = document.createElement('div');
        box.className = 'wrap';
        box.innerHTML = '<div class="form-error" style="margin:24px 0">The store could not load. Check your internet and refresh the page.</div>';
        main.prepend(box);
      } else if (pages[page]) {
        pages[page]({ settings: {}, products: [] });
      }
    }
  });
})();
