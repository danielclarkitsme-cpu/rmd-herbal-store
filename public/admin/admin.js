/* RMD Herbal admin dashboard */
(() => {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const rupees = (n) => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');
  const when = (iso) => (iso ? new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');
  const shortWhen = (iso) => (iso ? new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '');
  const img = (u, w = 200) => {
    if (!u) return '/assets/img/placeholder.svg';
    if (u.startsWith('https://cdn.shopify.com/')) return `${u}${u.includes('?') ? '&' : '?'}width=${w}`;
    if (/^\/img\/[^/]+\.[a-z]+$/.test(u) && !u.includes('-sm.')) return u.replace(/\.([a-z]+)$/, '-sm.$1');
    return u;
  };
  const root = $('#root');

  const TOKEN_KEY = 'rmd_admin_token';
  let token = localStorage.getItem(TOKEN_KEY) || '';
  let STATUSES = [
    { id: 'new', label: 'New' }, { id: 'confirmed', label: 'Confirmed' }, { id: 'packed', label: 'Packed' }, { id: 'shipped', label: 'Shipped' },
    { id: 'delivered', label: 'Delivered' }, { id: 'cancelled', label: 'Cancelled' }, { id: 'rto', label: 'RTO / Returned' },
  ];
  const sLabel = (id) => STATUSES.find((s) => s.id === id)?.label || id;
  const pill = (id) => `<span class="pill s-${esc(id)}">${esc(sLabel(id))}</span>`;
  const NEXT = { new: 'confirmed', confirmed: 'packed', packed: 'shipped', shipped: 'delivered' };
  const NEXT_LABEL = { new: 'Mark confirmed', confirmed: 'Mark packed', packed: 'Mark shipped', shipped: 'Mark delivered' };

  let known = { latestId: null, counts: {} };
  let settingsCache = null;

  // ---------------- api ----------------
  async function api(action, data = {}) {
    let res;
    try {
      res = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
        body: JSON.stringify({ action, ...data }),
      });
    } catch {
      throw new Error('No internet connection.');
    }
    let j;
    try { j = await res.json(); } catch { j = { ok: false, error: 'Server error (' + res.status + ')' }; }
    if (res.status === 401 && action !== 'login') { logout(); throw new Error(j.error || 'Please log in again.'); }
    if (!j.ok) throw new Error(j.error || 'Something went wrong.');
    return j;
  }

  let toastT;
  function toast(msg, bad = false) {
    const t = $('#toast');
    t.textContent = msg;
    t.className = 'toast show' + (bad ? ' bad' : '');
    clearTimeout(toastT);
    toastT = setTimeout(() => (t.className = 'toast'), bad ? 5000 : 2600);
  }
  const fail = (e) => toast(e.message || String(e), true);

  function download(name, text, type) {
    const blob = new Blob([text], { type });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  // ---------------- alerts for new orders ----------------
  let audio = null;
  function beep() {
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      const play = (f, t0, d) => {
        const o = audio.createOscillator();
        const g = audio.createGain();
        o.frequency.value = f;
        o.connect(g); g.connect(audio.destination);
        g.gain.setValueAtTime(0.0001, audio.currentTime + t0);
        g.gain.exponentialRampToValueAtTime(0.3, audio.currentTime + t0 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + t0 + d);
        o.start(audio.currentTime + t0); o.stop(audio.currentTime + t0 + d + 0.05);
      };
      play(880, 0, 0.18); play(1320, 0.2, 0.28);
    } catch { /* no audio */ }
  }
  document.addEventListener('click', () => { try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch { /* */ } }, { once: true });

  function setBadges(counts) {
    known.counts = counts || {};
    const n = counts?.new || 0;
    const b = $('#nav-new');
    if (b) { b.textContent = n; b.hidden = !n; }
    document.title = (n ? `(${n}) ` : '') + 'Dashboard – RMD Herbal';
  }

  async function poll() {
    if (!token || document.visibilityState !== 'visible') return;
    try {
      const s = await api('ping');
      setBadges({ ...known.counts, new: s.newCount });
      if (known.latestId && s.latestId && s.latestId !== known.latestId) {
        beep();
        const r = await api('orders', { status: 'all', page: 1, pageSize: 5 }).catch(() => null);
        const o = r && r.orders && r.orders[0];
        toast(`New order ${o ? o.id + ' – ' + rupees(o.total) : s.latestId}`);
        if ('Notification' in window && Notification.permission === 'granted' && o) {
          try { new Notification('New order ' + o.id, { body: `${o.customer.name} · ${rupees(o.total)} · ${o.address.city}`, icon: '/assets/img/favicon.svg' }); } catch { /* */ }
        }
        if (location.hash === '' || location.hash === '#dashboard') route();
      }
      known.latestId = s.latestId;
    } catch { /* ignore polling errors */ }
  }
  setInterval(poll, 60000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') poll(); });

  // ---------------- layout ----------------
  const NAV = [
    ['dashboard', 'Home'],
    ['orders', 'Orders'],
    ['products', 'Products'],
    ['customers', 'Customers'],
    ['coupons', 'Coupons'],
    ['settings', 'Settings'],
    ['tools', 'Tools'],
  ];
  function shell(active, html) {
    root.innerHTML = `<div class="app">
      <aside class="side">
        <div class="brand"><b>RMD</b><span>HERBAL</span></div>
        <nav>${NAV.map(([id, label]) => `<a href="#${id}" class="${active === id ? 'on' : ''}">${label}${id === 'orders' ? ' <span class="badge" id="nav-new" hidden>0</span>' : ''}</a>`).join('')}</nav>
        <div class="foot"><a href="/" target="_blank" rel="noopener">Open website</a><button type="button" id="logout">Log out</button></div>
      </aside>
      <section class="main">${html}</section>
    </div>`;
    $('#logout')?.addEventListener('click', logout);
    setBadges(known.counts);
  }
  const loading = (active) => shell(active, '<div class="loading">Loading…</div>');

  function logout() {
    token = '';
    localStorage.removeItem(TOKEN_KEY);
    showLogin();
  }

  function showLogin() {
    root.innerHTML = `<div class="login"><form id="login-form">
      <div class="brand" style="padding:0;color:var(--aub)"><b>RMD</b><span style="color:var(--rose)">HERBAL</span></div>
      <h1>Dashboard login</h1>
      <div class="f"><label for="pw">Password</label><input id="pw" type="password" autocomplete="current-password" required></div>
      <button class="btn rose" type="submit">Log in</button>
      <p class="muted small" style="margin:0">The password is the ADMIN_PASSWORD you set in Cloudflare.</p>
    </form></div>`;
    $('#pw').focus();
    $('#login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = e.target.querySelector('button');
      btn.disabled = true;
      try {
        const r = await api('login', { password: $('#pw').value });
        token = r.token;
        localStorage.setItem(TOKEN_KEY, token);
        if (!location.hash || location.hash === '#login') location.hash = '#dashboard';
        route();
      } catch (err) { fail(err); btn.disabled = false; }
    });
  }

  // ---------------- dashboard ----------------
  async function viewDashboard() {
    loading('dashboard');
    const s = await api('stats');
    known.latestId = s.latestId;
    setBadges(s.counts);
    const max = Math.max(1, ...s.chart.map((d) => d.orders));
    const today = s.chart[s.chart.length - 1]?.day;
    const notif = 'Notification' in window && Notification.permission !== 'granted';
    shell('dashboard', `
      <div class="top"><h1>Namaste 👋</h1><div class="btns">${notif ? '<button class="btn light" id="notif">Turn on order alerts</button>' : ''}<a class="btn rose" href="#orders">See all orders</a></div></div>
      ${!s.config.email ? '<div class="alert warn">Email alerts are not set up yet. Add GMAIL_APP_PASSWORD in Cloudflare (Settings → Variables and Secrets). Orders are still saved here.</div>' : ''}
      <div class="stats">
        <div class="stat"><a href="#orders"><div class="l">Today</div><div class="n">${s.today.orders}</div><div class="muted">${rupees(s.today.value)}</div></a></div>
        <div class="stat"><div class="l">Yesterday</div><div class="n">${s.yesterday.orders}</div><div class="muted">${rupees(s.yesterday.value)}</div></div>
        <div class="stat"><a href="#orders/new"><div class="l">Waiting to confirm</div><div class="n" style="color:var(--rose)">${s.counts.new || 0}</div><div class="muted">new orders</div></a></div>
        <div class="stat"><a href="#orders/shipped"><div class="l">Cash on the way</div><div class="n">${rupees(s.cashOnTheWay)}</div><div class="muted">${s.counts.shipped || 0} shipped</div></a></div>
        <div class="stat"><a href="#orders/rto"><div class="l">RTO rate</div><div class="n">${s.rtoRate}%</div><div class="muted">${s.counts.delivered || 0} delivered · ${s.counts.rto || 0} RTO</div></a></div>
      </div>
      <div class="grid2">
        <div class="card"><h2>Latest orders</h2>${s.latest.length ? ordersTable(s.latest, false) : '<div class="empty-state">No orders yet. They will show here the moment someone orders.</div>'}</div>
        <div class="card"><h2>Orders per day (last 14 days)</h2>
          <div class="chart">${s.chart.map((d) => `<div class="bar ${d.day === today ? 'today' : ''}" title="${d.day}: ${d.orders} orders"><b>${d.orders || ''}</b><i style="height:${Math.round((d.orders / max) * 100)}%"></i><span>${Number(d.day.slice(8))}</span></div>`).join('')}</div>
        </div>
      </div>`);
    $('#notif')?.addEventListener('click', async () => {
      const p = await Notification.requestPermission();
      toast(p === 'granted' ? 'Order alerts are on for this browser.' : 'Alerts were blocked in the browser.', p !== 'granted');
      viewDashboard();
    });
    bindRows();
  }

  function ordersTable(list, selectable) {
    return `<div class="table-wrap"><table class="t stack"><thead><tr>${selectable ? '<th><input type="checkbox" id="sel-all" aria-label="Select all"></th>' : ''}<th>Order</th><th>Customer</th><th class="hide-m">City</th><th>Status</th><th class="num">Amount</th></tr></thead><tbody>
      ${list.map((o) => `<tr class="click" data-id="${esc(o.id)}">
        ${selectable ? `<td><input type="checkbox" class="sel" value="${esc(o.id)}" aria-label="Select ${esc(o.id)}"></td>` : ''}
        <td><b>${esc(o.id)}</b><div class="muted small">${esc(shortWhen(o.createdAt))}</div></td>
        <td>${esc(o.customer.name)}<div class="muted small">${esc(o.customer.phone)}</div></td>
        <td class="hide-m">${esc(o.address.city)}<div class="muted small">${esc(o.address.pincode)}</div></td>
        <td>${pill(o.status)}</td>
        <td class="num"><b>${rupees(o.total)}</b><div class="muted small">${o.items.reduce((a, i) => a + i.qty, 0)} item(s)</div></td>
      </tr>`).join('')}
    </tbody></table></div>`;
  }
  function bindRows() {
    $$('tr.click').forEach((tr) => tr.addEventListener('click', (e) => {
      if (e.target.closest('input,button,a')) return;
      location.hash = '#order/' + tr.dataset.id;
    }));
  }

  // ---------------- orders list ----------------
  const ordersState = { status: 'all', page: 1, q: '', from: '', to: '' };
  async function viewOrders(status) {
    if (status) { ordersState.status = status; ordersState.page = 1; }
    loading('orders');
    const [r, s] = await Promise.all([api('orders', ordersState), api('stats').catch(() => null)]);
    if (r.statuses) STATUSES = r.statuses;
    const counts = s?.counts || known.counts;
    if (s) { setBadges(s.counts); known.latestId = s.latestId; }
    const st = ordersState;
    shell('orders', `
      <div class="top"><h1>Orders</h1><div class="btns"><button class="btn light" id="export">Download Excel (CSV)</button></div></div>
      <div class="tabs">${[{ id: 'all', label: 'All' }, ...STATUSES].map((x) => `<button type="button" data-st="${x.id}" class="${st.status === x.id ? 'on' : ''}">${esc(x.label)}<span>${counts[x.id] ?? ''}</span></button>`).join('')}</div>
      <form class="filters" id="filters">
        <input type="search" name="q" placeholder="Search order no., mobile, name or city" value="${esc(st.q)}">
        <label class="small muted">From <input type="date" name="from" value="${esc(st.from)}"></label>
        <label class="small muted">To <input type="date" name="to" value="${esc(st.to)}"></label>
        <button class="btn sm" type="submit">Search</button>
        ${st.q || st.from || st.to ? '<button class="btn sm light" type="button" id="clear">Clear</button>' : ''}
      </form>
      <div class="filters" id="bulk" hidden><b id="bulk-n"></b><select id="bulk-status">${STATUSES.map((x) => `<option value="${x.id}">${esc(x.label)}</option>`).join('')}</select><button class="btn sm" id="bulk-go" type="button">Change status</button></div>
      ${r.orders.length ? ordersTable(r.orders, true) : `<div class="card empty-state">${st.q ? 'No orders match this search.' : 'No orders here yet.'}</div>`}
      ${r.pages > 1 ? `<div class="pager"><span class="muted">Page ${r.page} of ${r.pages} · ${r.total} orders</span><button class="btn sm light" id="prev" ${r.page <= 1 ? 'disabled' : ''}>Previous</button><button class="btn sm light" id="next" ${r.page >= r.pages ? 'disabled' : ''}>Next</button></div>` : `<p class="muted small" style="text-align:right">${r.total} order(s)</p>`}
    `);
    bindRows();
    $$('[data-st]').forEach((b) => b.addEventListener('click', () => { st.status = b.dataset.st; st.page = 1; location.hash = '#orders' + (st.status === 'all' ? '' : '/' + st.status); }));
    $('#filters').addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      st.q = fd.get('q').trim(); st.from = fd.get('from'); st.to = fd.get('to'); st.page = 1;
      viewOrders();
    });
    $('#clear')?.addEventListener('click', () => { st.q = ''; st.from = ''; st.to = ''; viewOrders(); });
    $('#prev')?.addEventListener('click', () => { st.page--; viewOrders(); });
    $('#next')?.addEventListener('click', () => { st.page++; viewOrders(); });
    $('#export').addEventListener('click', async (e) => {
      const btn = e.target;
      btn.disabled = true;
      try {
        const settings = await getSettingsCached();
        const orders = [];
        for (let page = 1; page <= 200; page++) {
          const x = await api('exportOrders', { ...st, page });
          orders.push(...x.orders);
          btn.textContent = `Preparing… ${orders.length}`;
          if (page >= x.pages) break;
        }
        if (!orders.length) { toast('No orders to download for this filter.', true); return; }
        download(`rmd-orders-${st.status}-${new Date().toISOString().slice(0, 10)}.csv`, buildCsv(orders, settings), 'text/csv;charset=utf-8');
        toast(`Downloaded ${orders.length} orders`);
      } catch (err) { fail(err); } finally { btn.disabled = false; btn.textContent = 'Download Excel (CSV)'; }
    });
    const updateBulk = () => {
      const n = $$('.sel:checked').length;
      $('#bulk').hidden = !n;
      $('#bulk-n').textContent = `${n} selected`;
    };
    $$('.sel').forEach((c) => c.addEventListener('change', updateBulk));
    $('#sel-all')?.addEventListener('change', (e) => { $$('.sel').forEach((c) => (c.checked = e.target.checked)); updateBulk(); });
    $('#bulk-go').addEventListener('click', async () => {
      const ids = $$('.sel:checked').map((c) => c.value);
      const status = $('#bulk-status').value;
      if (!confirm(`Change ${ids.length} order(s) to "${sLabel(status)}"?`)) return;
      try { await api('bulkStatus', { ids, status }); toast('Updated'); viewOrders(); } catch (e) { fail(e); }
    });
  }

  // ---------------- CSV (works in Excel; columns match what Shiprocket asks for) ----------------
  function csvCell(v) {
    const t = String(v ?? '');
    return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  }
  function buildCsv(orders, settings) {
    const discreet = settings.useDiscreetName !== false;
    const header = [
      'Order ID', 'Order Date (IST)', 'Status', 'Payment Method', 'Customer Name', 'Mobile', 'Alternate Mobile', 'Email',
      'Address Line 1', 'Address Line 2', 'Landmark', 'City', 'State', 'Pincode', 'Country',
      'Product Name (on label)', 'Actual Product', 'SKU', 'Quantity', 'Unit Price', 'Line Total',
      'Order Subtotal', 'Discount', 'Shipping', 'COD Fee', 'COD Amount To Collect',
      'Weight (kg)', 'Length (cm)', 'Breadth (cm)', 'Height (cm)', 'Courier', 'AWB', 'Admin Note',
    ];
    const rows = [header.join(',')];
    for (const o of orders) {
      for (const i of o.items) {
        const actual = `${i.title}${i.variant ? ' - ' + i.variant : ''}`;
        rows.push([
          o.id, when(o.createdAt), sLabel(o.status), 'COD', o.customer.name, o.customer.phone, o.customer.altPhone, o.customer.email,
          o.address.line1, o.address.line2, o.address.landmark, o.address.city, o.address.state, o.address.pincode, 'India',
          discreet ? settings.discreetName : actual, actual, `${i.sku}${i.variantId ? '-' + i.variantId : ''}`.toUpperCase(), i.qty, i.price, i.lineTotal,
          o.subtotal, o.discount, o.shipping, o.codFee, o.total,
          settings.parcelWeightKg, settings.parcelLength, settings.parcelBreadth, settings.parcelHeight,
          o.tracking?.courier, o.tracking?.awb, o.adminNote,
        ].map(csvCell).join(','));
      }
    }
    return '\uFEFF' + rows.join('\r\n');
  }

  // ---------------- order detail ----------------
  function waLink(o, kind) {
    const first = o.customer.name.split(' ')[0];
    const t = o.tracking || {};
    const trackUrl = t.url || (t.awb ? `https://shiprocket.co/tracking/${t.awb}` : `${location.origin}/track?order=${o.id}`);
    const msgs = {
      confirm: `Namaste ${first} ji, RMD Herbal se bol rahe hain. Aapka order ${o.id} (${rupees(o.total)}, Cash on Delivery) mila hai. Kya hum ise confirm kar dein? Reply YES karein.`,
      shipped: `Namaste ${first} ji, aapka RMD Herbal order ${o.id} ship ho gaya hai.${t.courier ? ' Courier: ' + t.courier + '.' : ''}${t.awb ? ' AWB: ' + t.awb + '.' : ''} Track: ${trackUrl} . Delivery par ${rupees(o.total)} cash dena hoga.`,
      address: `Namaste ${first} ji, RMD Herbal se. Aapke order ${o.id} ka address poora nahi lag raha. Kripya apna poora address aur landmark bhej dijiye.`,
    };
    return `https://wa.me/91${o.customer.phone}?text=${encodeURIComponent(msgs[kind])}`;
  }

  async function viewOrder(id) {
    loading('orders');
    const r = await api('order', { id });
    if (r.statuses) STATUSES = r.statuses;
    const o = r.order;
    const a = o.address;
    const cust = r.customer || {};
    const addrText = `${o.customer.name}\n${a.line1}${a.line2 ? ', ' + a.line2 : ''}${a.landmark ? '\nLandmark: ' + a.landmark : ''}\n${a.city}, ${a.state} - ${a.pincode}\nPhone: ${o.customer.phone}`;
    const srOn = settingsCache ? true : true;
    shell('orders', `
      <div class="top">
        <div><a href="#orders" class="small">← All orders</a><h1 style="margin-top:4px">${esc(o.id)} ${pill(o.status)}</h1><div class="muted">${esc(when(o.createdAt))} · ${o.firstOrder ? 'First order' : `Repeat customer (${cust.placed || 0} orders)`}${cust.blocked ? ' · <b style="color:var(--bad)">Blocked number</b>' : ''}</div></div>
        <div class="btns"><button class="btn light" id="print-inv">Print invoice</button><button class="btn light" id="print-label">Print label</button></div>
      </div>
      <div class="grid2">
        <div class="cards">
          <div class="card">
            <h2>Status</h2>
            <div class="flow">${STATUSES.map((s) => `<button type="button" data-set="${s.id}" class="${o.status === s.id ? 'on' : ''}">${esc(s.label)}</button>`).join('')}</div>
            ${NEXT[o.status] ? `<div class="btns" style="margin-top:12px"><button class="btn rose" data-set="${NEXT[o.status]}">${NEXT_LABEL[o.status]}</button></div>` : ''}
          </div>
          <div class="card">
            <h2>Items</h2>
            <table class="items">${o.items.map((i) => `<tr><td style="width:56px"><img src="${esc(img(i.image, 120))}" alt="" style="width:46px;height:46px;object-fit:cover;border-radius:8px"></td><td>${esc(i.title)}${i.variant ? ` <span class="muted">(${esc(i.variant)})</span>` : ''}<div class="muted small">${esc(i.sku)} · ${rupees(i.price)} × ${i.qty}</div></td><td class="num"><b>${rupees(i.lineTotal)}</b></td></tr>`).join('')}</table>
            <div class="sum">
              <div><span>Subtotal</span><span>${rupees(o.subtotal)}</span></div>
              ${o.discount ? `<div style="color:var(--ok)"><span>${esc(o.discountLabel)}</span><span>− ${rupees(o.discount)}</span></div>` : ''}
              <div><span>Shipping</span><span>${o.shipping ? rupees(o.shipping) : 'Free'}</span></div>
              ${o.codFee ? `<div><span>COD fee</span><span>${rupees(o.codFee)}</span></div>` : ''}
              <div class="total"><span>Cash to collect</span><span>${rupees(o.total)}</span></div>
            </div>
            ${o.note ? `<div class="alert warn" style="margin:12px 0 0">Customer note: ${esc(o.note)}</div>` : ''}
          </div>
          <div class="card">
            <h2>Shipping</h2>
            <form class="form" id="track-form">
              <div class="row3">
                <div class="f"><label for="t-courier">Courier</label><input id="t-courier" value="${esc(o.tracking?.courier)}" placeholder="Delhivery, Xpressbees…"></div>
                <div class="f"><label for="t-awb">AWB / tracking no.</label><input id="t-awb" value="${esc(o.tracking?.awb)}"></div>
                <div class="f"><label for="t-url">Tracking link <small>(optional)</small></label><input id="t-url" value="${esc(o.tracking?.url)}"></div>
              </div>
              <div class="btns"><button class="btn" type="submit">Save tracking</button><label class="check small"><input type="checkbox" id="t-ship" ${o.status === 'shipped' || o.status === 'delivered' ? 'disabled' : 'checked'}> Also mark as shipped</label></div>
            </form>
            <div style="margin-top:14px;padding-top:14px;border-top:1px solid var(--line)">
              ${o.shiprocket?.orderId ? `<div class="alert ok" style="margin:0">Sent to Shiprocket · Order ID ${esc(o.shiprocket.orderId)} · Shipment ID ${esc(o.shiprocket.shipmentId || '')}. Choose a courier and print the label in Shiprocket.</div>`
                : `<button class="btn light" id="sr-push" ${srOn ? '' : 'disabled'}>Send to Shiprocket</button> <span class="muted small">Creates this order in Shiprocket with the discreet product name.</span>`}
            </div>
          </div>
          <div class="card">
            <h2>Private note</h2>
            <form id="note-form" class="form"><div class="f"><textarea id="admin-note" rows="3" placeholder="Only you can see this. E.g. called at 4 pm, will confirm tomorrow">${esc(o.adminNote)}</textarea></div><div><button class="btn" type="submit">Save note</button></div></form>
          </div>
        </div>
        <div class="cards">
          <div class="card">
            <h2>Customer</h2>
            <dl class="kv">
              <dt>Name</dt><dd><b>${esc(o.customer.name)}</b></dd>
              <dt>Mobile</dt><dd><a href="tel:+91${esc(o.customer.phone)}">${esc(o.customer.phone)}</a></dd>
              ${o.customer.altPhone ? `<dt>Alternate</dt><dd><a href="tel:+91${esc(o.customer.altPhone)}">${esc(o.customer.altPhone)}</a></dd>` : ''}
              ${o.customer.email ? `<dt>Email</dt><dd>${esc(o.customer.email)}</dd>` : ''}
              <dt>Address</dt><dd>${esc(a.line1)}${a.line2 ? '<br>' + esc(a.line2) : ''}${a.landmark ? '<br>Landmark: ' + esc(a.landmark) : ''}<br>${esc(a.city)}, ${esc(a.state)}<br><b>${esc(a.pincode)}</b></dd>
            </dl>
            <div class="btns" style="margin-top:14px">
              <a class="btn wa" target="_blank" rel="noopener" href="${waLink(o, 'confirm')}">WhatsApp: confirm order</a>
              <a class="btn light" href="tel:+91${esc(o.customer.phone)}">Call</a>
              <button class="btn light" id="copy-addr">Copy address</button>
            </div>
            <div class="btns" style="margin-top:8px">
              ${o.tracking?.awb ? `<a class="btn light sm" target="_blank" rel="noopener" href="${waLink(o, 'shipped')}">WhatsApp: shipped + tracking</a>` : ''}
              <a class="btn light sm" target="_blank" rel="noopener" href="${waLink(o, 'address')}">WhatsApp: ask for full address</a>
              <button class="btn light sm" id="edit-addr">Edit address</button>
            </div>
            <form id="addr-form" class="form" hidden style="margin-top:14px">
              <div class="row2"><div class="f"><label>Name</label><input name="name" value="${esc(o.customer.name)}"></div><div class="f"><label>Alternate mobile</label><input name="altPhone" value="${esc(o.customer.altPhone)}"></div></div>
              <div class="f"><label>House, street</label><input name="line1" value="${esc(a.line1)}"></div>
              <div class="f"><label>Area</label><input name="line2" value="${esc(a.line2)}"></div>
              <div class="row2"><div class="f"><label>Landmark</label><input name="landmark" value="${esc(a.landmark)}"></div><div class="f"><label>Pincode</label><input name="pincode" value="${esc(a.pincode)}"></div></div>
              <div class="row2"><div class="f"><label>City</label><input name="city" value="${esc(a.city)}"></div><div class="f"><label>State</label><input name="state" value="${esc(a.state)}"></div></div>
              <div class="btns"><button class="btn" type="submit">Save address</button></div>
            </form>
          </div>
          <div class="card">
            <h2>History</h2>
            <ul class="hist">${o.history.map((h) => `<li><time>${esc(when(h.at))}</time><span>${pill(h.status)} <span class="muted small">by ${esc(h.by)}</span>${h.note ? '<br>' + esc(h.note) : ''}</span></li>`).join('')}</ul>
            <p class="small muted" style="margin:14px 0 0">Email alert: ${esc(o.email?.owner || '')} ${String(o.email?.owner || '').startsWith('failed') ? '<button class="btn sm light" id="resend">Send again</button>' : ''}<br>Customer email: ${esc(o.email?.customer || '')}</p>
          </div>
          <div class="card">
            <h2>Danger zone</h2>
            <div class="btns">
              <button class="btn danger" id="block">${cust.blocked ? 'Unblock this number' : 'Block this number (fake orders)'}</button>
              <button class="btn danger" id="delete">Delete order</button>
            </div>
            <p class="muted small" style="margin:8px 0 0">Delete only test orders. For real orders use Cancelled.</p>
          </div>
        </div>
      </div>`);

    const save = async (changes, msg = 'Saved') => {
      try { await api('updateOrder', { id: o.id, changes }); toast(msg); viewOrder(o.id); } catch (e) { fail(e); }
    };
    $$('[data-set]').forEach((b) => b.addEventListener('click', () => {
      const s = b.dataset.set;
      if (s === o.status) return;
      if ((s === 'cancelled' || s === 'rto') && !confirm(`Mark ${o.id} as ${sLabel(s)}?`)) return;
      save({ status: s }, `Marked ${sLabel(s)}`);
    }));
    $('#track-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const changes = { tracking: { courier: $('#t-courier').value, awb: $('#t-awb').value, url: $('#t-url').value } };
      if ($('#t-ship').checked && !$('#t-ship').disabled && $('#t-awb').value.trim()) changes.status = 'shipped';
      save(changes, 'Tracking saved');
    });
    $('#note-form').addEventListener('submit', (e) => { e.preventDefault(); save({ adminNote: $('#admin-note').value }, 'Note saved'); });
    $('#copy-addr').addEventListener('click', async () => { try { await navigator.clipboard.writeText(addrText); toast('Address copied'); } catch { prompt('Copy this address:', addrText); } });
    $('#edit-addr').addEventListener('click', () => { $('#addr-form').hidden = !$('#addr-form').hidden; });
    $('#addr-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      save({ customer: { name: f.name, altPhone: f.altPhone }, address: { line1: f.line1, line2: f.line2, landmark: f.landmark, pincode: f.pincode, city: f.city, state: f.state } }, 'Address saved');
    });
    $('#sr-push')?.addEventListener('click', async (e) => {
      e.target.disabled = true;
      try { await api('shiprocket', { id: o.id }); toast('Order created in Shiprocket'); viewOrder(o.id); } catch (err) { fail(err); e.target.disabled = false; }
    });
    $('#resend')?.addEventListener('click', async () => { try { await api('resendEmail', { id: o.id }); toast('Email sent'); viewOrder(o.id); } catch (e) { fail(e); } });
    $('#block').addEventListener('click', async () => {
      if (!confirm(cust.blocked ? 'Allow orders from this number again?' : `Block ${o.customer.phone}? This number will not be able to order again.`)) return;
      try { await api('blockCustomer', { phone: o.customer.phone, blocked: !cust.blocked }); toast('Done'); viewOrder(o.id); } catch (e) { fail(e); }
    });
    $('#delete').addEventListener('click', async () => {
      if (!confirm(`Delete ${o.id} forever? This cannot be undone. Use this only for test orders.`)) return;
      try { await api('deleteOrder', { id: o.id }); toast('Order deleted'); location.hash = '#orders'; } catch (e) { fail(e); }
    });
    $('#print-inv').addEventListener('click', () => printDoc(invoiceHTML(o)));
    $('#print-label').addEventListener('click', () => printDoc(labelHTML(o)));
  }

  async function getSettingsCached() {
    if (!settingsCache) settingsCache = (await api('settings')).settings;
    return settingsCache;
  }

  function printDoc(htmlPromise) {
    const w = window.open('', '_blank');
    if (!w) return toast('Allow pop-ups to print.', true);
    Promise.resolve(htmlPromise).then((html) => {
      w.document.write(html);
      w.document.close();
      setTimeout(() => w.print(), 400);
    });
  }

  async function invoiceHTML(o) {
    const s = await getSettingsCached();
    const a = o.address;
    return `<!doctype html><html><head><meta charset="utf-8"><title>Invoice ${esc(o.id)}</title><style>
      body{font-family:Arial,sans-serif;color:#222;margin:32px;font-size:14px} h1{font-size:22px;margin:0} table{width:100%;border-collapse:collapse;margin-top:18px}
      th,td{padding:8px;border-bottom:1px solid #ddd;text-align:left} .r{text-align:right} .top{display:flex;justify-content:space-between;gap:20px} .tot td{font-weight:700;font-size:16px;border-top:2px solid #222}
      </style></head><body>
      <div class="top"><div><h1>${esc(s.storeName || 'RMD Herbal')}</h1><div>${esc(s.returnAddress || '')}</div><div>Phone: ${esc(s.phone)} · ${esc(s.email)}</div></div>
      <div class="r"><b>Invoice / Order ${esc(o.id)}</b><br>${esc(when(o.createdAt))}<br>Payment: Cash on delivery</div></div>
      <p style="margin-top:22px"><b>Bill to:</b><br>${esc(o.customer.name)}<br>${esc(a.line1)}${a.line2 ? ', ' + esc(a.line2) : ''}<br>${esc(a.city)}, ${esc(a.state)} - ${esc(a.pincode)}<br>Phone: ${esc(o.customer.phone)}</p>
      <table><tr><th>Product</th><th class="r">Price</th><th class="r">Qty</th><th class="r">Amount</th></tr>
      ${o.items.map((i) => `<tr><td>${esc(i.title)}${i.variant ? ' (' + esc(i.variant) + ')' : ''}</td><td class="r">${rupees(i.price)}</td><td class="r">${i.qty}</td><td class="r">${rupees(i.lineTotal)}</td></tr>`).join('')}
      <tr><td colspan="3" class="r">Subtotal</td><td class="r">${rupees(o.subtotal)}</td></tr>
      ${o.discount ? `<tr><td colspan="3" class="r">${esc(o.discountLabel)}</td><td class="r">− ${rupees(o.discount)}</td></tr>` : ''}
      <tr><td colspan="3" class="r">Shipping</td><td class="r">${o.shipping ? rupees(o.shipping) : 'Free'}</td></tr>
      ${o.codFee ? `<tr><td colspan="3" class="r">COD fee</td><td class="r">${rupees(o.codFee)}</td></tr>` : ''}
      <tr class="tot"><td colspan="3" class="r">Total (cash on delivery)</td><td class="r">${rupees(o.total)}</td></tr></table>
      <p style="margin-top:28px;color:#666">Thank you for shopping with us.</p></body></html>`;
  }

  async function labelHTML(o) {
    const s = await getSettingsCached();
    const a = o.address;
    const contents = s.useDiscreetName !== false ? s.discreetName || 'Personal Care Product' : o.items.map((i) => i.title).join(', ');
    return `<!doctype html><html><head><meta charset="utf-8"><title>Label ${esc(o.id)}</title><style>
      @page{size:4in 6in;margin:0} body{margin:0;font-family:Arial,sans-serif} .l{width:4in;height:6in;box-sizing:border-box;padding:.25in;border:1px dashed #999;display:flex;flex-direction:column;gap:10px}
      .cod{border:3px solid #000;padding:8px;text-align:center;font-size:22px;font-weight:800} .to{font-size:16px;line-height:1.35} .to b{font-size:18px} .small{font-size:12px;color:#333} .row{display:flex;justify-content:space-between}
      </style></head><body><div class="l">
      <div class="cod">COD – COLLECT ${rupees(o.total)}</div>
      <div class="row small"><span>Order: <b>${esc(o.id)}</b></span><span>${esc(new Date(o.createdAt).toLocaleDateString('en-IN'))}</span></div>
      <div class="to"><div class="small">DELIVER TO</div><b>${esc(o.customer.name)}</b><br>${esc(a.line1)}${a.line2 ? '<br>' + esc(a.line2) : ''}${a.landmark ? '<br>Near ' + esc(a.landmark) : ''}<br>${esc(a.city)}, ${esc(a.state)}<br><b>PIN ${esc(a.pincode)}</b><br>Ph: ${esc(o.customer.phone)}${o.customer.altPhone ? ' / ' + esc(o.customer.altPhone) : ''}</div>
      <div class="small">Contents: ${esc(contents)} · Qty ${o.items.reduce((x, i) => x + i.qty, 0)}</div>
      <div class="small" style="margin-top:auto;border-top:1px solid #000;padding-top:8px">FROM / RETURN TO: ${esc(s.storeName || 'RMD Herbal')}${s.returnAddress ? ', ' + esc(s.returnAddress) : ''} · Ph ${esc(s.phone)}</div>
      </div></body></html>`;
  }

  // ---------------- products ----------------
  async function viewProducts() {
    loading('products');
    const r = await api('products');
    const cats = Object.fromEntries((r.categories || []).map((c) => [c.slug, c.name]));
    const shopify = r.products.some((p) => (p.images || []).some((u) => u.startsWith('https://cdn.shopify.com/')));
    shell('products', `
      <div class="top"><h1>Products</h1><div class="btns"><a class="btn rose" href="#product/new">Add product</a></div></div>
      ${shopify ? '<div class="alert warn">Some photos still load from Shopify. Go to <a href="#tools">Tools</a> and click "Copy photos from Shopify" before you close your Shopify store.</div>' : ''}
      <div class="table-wrap"><table class="t stack"><thead><tr><th></th><th>Product</th><th class="hide-m">Category</th><th class="num">Price</th><th class="hide-m">Stock</th><th>On site</th><th class="hide-m">Order</th></tr></thead><tbody>
      ${r.products.map((p, i) => `<tr class="click" data-pid="${esc(p.id)}">
        <td><img class="thumb" src="${esc(img(p.images[0], 100))}" alt=""></td>
        <td><b>${esc(p.title)}</b><div class="muted small">/products/${esc(p.handle)}${p.variants?.length > 1 ? ` · ${p.variants.length} ${esc((p.optionName || 'options').toLowerCase())}` : ''}</div></td>
        <td class="hide-m">${esc(cats[p.category] || p.category || '—')}</td>
        <td class="num"><b>${rupees(p.price)}</b><div class="muted small"><s>${p.mrp > p.price ? rupees(p.mrp) : ''}</s></div></td>
        <td class="hide-m">${!p.available ? '<span class="pill s-cancelled">Sold out</span>' : typeof p.stock === 'number' ? `${p.stock} left` : '<span class="muted">Not counted</span>'}</td>
        <td>${p.active ? (p.featured ? '<span class="pill s-delivered">Shown + home</span>' : '<span class="pill s-confirmed">Shown</span>') : '<span class="pill s-cancelled">Hidden</span>'}</td>
        <td class="hide-m"><div class="btns"><button class="btn sm light" data-up="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Move up">↑</button><button class="btn sm light" data-down="${i}" ${i === r.products.length - 1 ? 'disabled' : ''} aria-label="Move down">↓</button></div></td>
      </tr>`).join('')}
      </tbody></table></div>`);
    $$('tr[data-pid]').forEach((tr) => tr.addEventListener('click', (e) => { if (!e.target.closest('button')) location.hash = '#product/' + tr.dataset.pid; }));
    const move = async (i, d) => {
      const ids = r.products.map((p) => p.id);
      [ids[i], ids[i + d]] = [ids[i + d], ids[i]];
      try { await api('reorderProducts', { ids }); viewProducts(); } catch (e) { fail(e); }
    };
    $$('[data-up]').forEach((b) => b.addEventListener('click', () => move(Number(b.dataset.up), -1)));
    $$('[data-down]').forEach((b) => b.addEventListener('click', () => move(Number(b.dataset.down), 1)));
  }

  async function compressImage(file) {
    const url = URL.createObjectURL(file);
    try {
      const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('This file is not a photo.')); i.src = url; });
      const render = (max, q) => {
        const scale = Math.min(1, max / Math.max(im.width, im.height));
        const c = document.createElement('canvas');
        c.width = Math.round(im.width * scale);
        c.height = Math.round(im.height * scale);
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(im, 0, 0, c.width, c.height);
        const webp = c.toDataURL('image/webp', q);
        return webp.startsWith('data:image/webp') ? webp : c.toDataURL('image/jpeg', q);
      };
      const big = render(1200, 0.82);
      let small = render(520, 0.8);
      // keep both copies the same format so the file names match
      if (big.slice(5, 15) !== small.slice(5, 15)) small = '';
      return { dataUrl: big, smallDataUrl: small };
    } finally { URL.revokeObjectURL(url); }
  }

  async function viewProduct(id) {
    loading('products');
    const r = await api('products');
    const isNew = id === 'new';
    const p = isNew
      ? { id: '', title: '', handle: '', sku: '', category: r.categories[0]?.slug || '', price: '', mrp: '', images: [], description: '', note: '', badge: '', optionName: '', variants: [], available: true, stock: null, featured: true, active: true }
      : r.products.find((x) => x.id === id);
    if (!p) { shell('products', '<div class="card empty-state">Product not found. <a href="#products">Back to products</a></div>'); return; }
    let images = [...(p.images || [])];
    let variants = (p.variants || []).map((v) => ({ ...v }));

    shell('products', `
      <div class="top"><div><a href="#products" class="small">← Products</a><h1 style="margin-top:4px">${isNew ? 'Add product' : esc(p.title)}</h1></div>
        <div class="btns">${!isNew ? `<a class="btn light" href="/products/${esc(p.handle)}" target="_blank" rel="noopener">View on site</a>` : ''}<button class="btn rose" id="save-p">Save product</button></div></div>
      <div class="grid2">
        <div class="cards">
          <div class="card form">
            <div class="f"><label for="p-title">Product name</label><input id="p-title" value="${esc(p.title)}" maxlength="120"></div>
            <div class="row2">
              <div class="f"><label for="p-price">Selling price (₹)</label><input id="p-price" type="number" min="1" value="${esc(p.price)}"></div>
              <div class="f"><label for="p-mrp">MRP (₹) <small>shown crossed out</small></label><input id="p-mrp" type="number" min="0" value="${esc(p.mrp)}"></div>
            </div>
            <div class="f"><label for="p-desc">Description</label><textarea id="p-desc" rows="5">${esc(p.description)}</textarea><div class="hint">Material, size, how to use. Plain text; new lines are kept.</div></div>
            <div class="f"><label for="p-note">Important note <small>(yellow box on the product page)</small></label><textarea id="p-note" rows="3">${esc(p.note)}</textarea></div>
          </div>
          <div class="card">
            <h2>Photos</h2>
            <div class="imgs" id="imgs"></div>
            <div class="btns" style="margin-top:12px">
              <label class="btn light" style="cursor:pointer">Upload photos<input type="file" id="p-files" accept="image/*" multiple hidden></label>
              <button class="btn light" type="button" id="p-url">Add photo link</button>
            </div>
            <p class="muted small">The first photo is the main photo. Photos are made smaller automatically before upload.</p>
          </div>
          <div class="card">
            <h2>Options <small class="muted">(colour, size, style)</small></h2>
            <div class="f" style="max-width:280px"><label for="p-opt">Option name</label><input id="p-opt" value="${esc(p.optionName)}" placeholder="e.g. Style or Size"></div>
            <div id="vars" style="margin-top:12px"></div>
            <button class="btn light sm" type="button" id="add-var" style="margin-top:10px">Add option</button>
            <p class="muted small">Leave empty if the product has only one version.</p>
          </div>
        </div>
        <div class="cards">
          <div class="card form">
            <label class="check"><input type="checkbox" id="p-active" ${p.active ? 'checked' : ''}> Show on website</label>
            <label class="check"><input type="checkbox" id="p-featured" ${p.featured ? 'checked' : ''}> Show on home page (bestsellers)</label>
            <label class="check"><input type="checkbox" id="p-avail" ${p.available ? 'checked' : ''}> In stock (can be ordered)</label>
            <div class="f"><label for="p-stock">Stock count <small>(optional)</small></label><input id="p-stock" type="number" min="0" value="${p.stock ?? ''}" placeholder="Leave empty = not counted"><div class="hint">If you enter a number, it goes down with every order and the product shows "Sold out" at 0.</div></div>
            <div class="f"><label for="p-cat">Category</label><select id="p-cat">${r.categories.map((c) => `<option value="${esc(c.slug)}" ${c.slug === p.category ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}<option value="" ${!p.category ? 'selected' : ''}>No category</option></select></div>
            <div class="f"><label for="p-badge">Badge <small>(optional)</small></label><input id="p-badge" value="${esc(p.badge)}" maxlength="30"></div>
            <div class="f"><label for="p-handle">Link</label><input id="p-handle" value="${esc(p.handle)}" placeholder="made from the name"><div class="hint">rmdherbal.org.in/products/<b id="h-prev">${esc(p.handle)}</b>. Changing it keeps the old link working.</div></div>
            <div class="f"><label for="p-sku">SKU <small>(for Shiprocket)</small></label><input id="p-sku" value="${esc(p.sku)}" maxlength="40"></div>
          </div>
          ${!isNew ? '<div class="card"><button class="btn danger" id="del-p">Delete product</button><p class="muted small">To stop selling for a while, untick "Show on website" instead.</p></div>' : ''}
        </div>
      </div>`);

    function drawImgs() {
      $('#imgs').innerHTML = images.length
        ? images.map((u, i) => `<div class="im"><img src="${esc(img(u, 200))}" alt="">${i === 0 ? '<span class="first">Main</span>' : ''}<div class="ctl"><button type="button" data-l="${i}" aria-label="Move left">←</button><button type="button" data-x="${i}" aria-label="Remove">✕</button><button type="button" data-r="${i}" aria-label="Move right">→</button></div></div>`).join('')
        : '<p class="muted">No photos yet.</p>';
    }
    function drawVars() {
      $('#vars').innerHTML = variants.length
        ? `<table class="items"><tr><td class="muted small">Name</td><td class="muted small">Price</td><td class="muted small">MRP</td><td class="muted small">In stock</td><td></td></tr>${variants.map((v, i) => `<tr>
            <td><input data-vt="${i}" value="${esc(v.title)}" style="width:100%;border:1.5px solid var(--line);border-radius:8px;padding:7px"></td>
            <td><input data-vp="${i}" type="number" value="${esc(v.price)}" style="width:90px;border:1.5px solid var(--line);border-radius:8px;padding:7px"></td>
            <td><input data-vm="${i}" type="number" value="${esc(v.mrp)}" style="width:90px;border:1.5px solid var(--line);border-radius:8px;padding:7px"></td>
            <td><input data-va="${i}" type="checkbox" ${v.available !== false ? 'checked' : ''}></td>
            <td><button type="button" class="btn sm light" data-vx="${i}">Remove</button></td></tr>`).join('')}</table>`
        : '';
    }
    drawImgs();
    drawVars();

    $('#imgs').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const i = Number(b.dataset.l ?? b.dataset.x ?? b.dataset.r);
      if (b.dataset.x !== undefined) images.splice(i, 1);
      if (b.dataset.l !== undefined && i > 0) [images[i - 1], images[i]] = [images[i], images[i - 1]];
      if (b.dataset.r !== undefined && i < images.length - 1) [images[i + 1], images[i]] = [images[i], images[i + 1]];
      drawImgs();
    });
    $('#p-files').addEventListener('change', async (e) => {
      const files = [...e.target.files];
      for (const f of files) {
        try {
          toast(`Uploading ${f.name}…`);
          const pair = await compressImage(f);
          const u = await api('uploadImage', pair);
          images.push(u.url);
          drawImgs();
        } catch (err) { fail(err); }
      }
      e.target.value = '';
      if (files.length) toast('Photos added. Click "Save product".');
    });
    $('#p-url').addEventListener('click', () => {
      const u = prompt('Paste the photo link (must start with https://)');
      if (u && /^https:\/\//.test(u.trim())) { images.push(u.trim()); drawImgs(); }
    });
    $('#vars').addEventListener('input', (e) => {
      const t = e.target;
      if (t.dataset.vt) variants[t.dataset.vt].title = t.value;
      if (t.dataset.vp) variants[t.dataset.vp].price = t.value;
      if (t.dataset.vm) variants[t.dataset.vm].mrp = t.value;
      if (t.dataset.va) variants[t.dataset.va].available = t.checked;
    });
    $('#vars').addEventListener('change', (e) => { if (e.target.dataset.va) variants[e.target.dataset.va].available = e.target.checked; });
    $('#vars').addEventListener('click', (e) => { const b = e.target.closest('[data-vx]'); if (b) { variants.splice(Number(b.dataset.vx), 1); drawVars(); } });
    $('#add-var').addEventListener('click', () => { variants.push({ id: '', title: '', price: $('#p-price').value, mrp: $('#p-mrp').value, available: true }); drawVars(); });
    $('#p-handle').addEventListener('input', (e) => { $('#h-prev').textContent = e.target.value; });

    $('#save-p').addEventListener('click', async (e) => {
      const stockRaw = $('#p-stock').value.trim();
      const product = {
        id: p.id || undefined,
        title: $('#p-title').value,
        handle: $('#p-handle').value || $('#p-title').value,
        sku: $('#p-sku').value,
        category: $('#p-cat').value,
        price: $('#p-price').value,
        mrp: $('#p-mrp').value,
        description: $('#p-desc').value,
        note: $('#p-note').value,
        badge: $('#p-badge').value,
        optionName: $('#p-opt').value,
        variants: variants.filter((v) => String(v.title).trim()),
        images,
        available: $('#p-avail').checked,
        featured: $('#p-featured').checked,
        active: $('#p-active').checked,
        stock: stockRaw === '' ? null : stockRaw,
        sort: p.sort,
      };
      if (!images.length && !confirm('This product has no photo. Save anyway?')) return;
      e.target.disabled = true;
      try {
        const res = await api('saveProduct', { product });
        toast('Product saved. The website updates within a minute.');
        location.hash = '#product/' + res.product.id;
        if (!isNew) viewProduct(res.product.id);
      } catch (err) { fail(err); e.target.disabled = false; }
    });
    $('#del-p')?.addEventListener('click', async () => {
      if (!confirm(`Delete "${p.title}" forever? Old orders keep their details.`)) return;
      try { await api('deleteProduct', { id: p.id }); toast('Product deleted'); location.hash = '#products'; } catch (e) { fail(e); }
    });
  }

  // ---------------- coupons ----------------
  async function viewCoupons() {
    loading('coupons');
    const r = await api('coupons');
    let list = r.coupons.map((c) => ({ ...c }));
    const s = await getSettingsCached().catch(() => null);
    function draw() {
      shell('coupons', `
        <div class="top"><h1>Coupons</h1><div class="btns"><button class="btn light" id="add-c">Add coupon</button><button class="btn rose" id="save-c">Save coupons</button></div></div>
        ${s?.firstOrderDiscount?.enabled ? `<div class="alert ok">First-order ${s.firstOrderDiscount.percent}% off is on and applies by itself (no code needed). Change it in <a href="#settings">Settings</a>. If a customer also enters a coupon, the bigger discount is used.</div>` : ''}
        ${list.length ? `<div class="table-wrap"><table class="t"><thead><tr><th>Code</th><th>Type</th><th>Value</th><th>Min. order (₹)</th><th>Max. discount (₹)</th><th>Ends on</th><th>Once per number</th><th>On</th><th></th></tr></thead><tbody>
          ${list.map((c, i) => `<tr>
            <td><input data-k="code" data-i="${i}" value="${esc(c.code)}" style="width:120px;text-transform:uppercase"></td>
            <td><select data-k="type" data-i="${i}"><option value="percent" ${c.type === 'percent' ? 'selected' : ''}>% off</option><option value="flat" ${c.type === 'flat' ? 'selected' : ''}>₹ off</option></select></td>
            <td><input data-k="value" data-i="${i}" type="number" value="${esc(c.value)}" style="width:80px"></td>
            <td><input data-k="minOrder" data-i="${i}" type="number" value="${esc(c.minOrder || '')}" style="width:90px"></td>
            <td><input data-k="maxDiscount" data-i="${i}" type="number" value="${esc(c.maxDiscount || '')}" style="width:90px"></td>
            <td><input data-k="expires" data-i="${i}" type="date" value="${esc(c.expires || '')}"></td>
            <td><input data-k="oncePerPhone" data-i="${i}" type="checkbox" ${c.oncePerPhone ? 'checked' : ''}></td>
            <td><input data-k="active" data-i="${i}" type="checkbox" ${c.active !== false ? 'checked' : ''}></td>
            <td><button class="btn sm light" data-rm="${i}">Remove</button></td></tr>`).join('')}
          </tbody></table></div>` : '<div class="card empty-state">No coupons yet. Click "Add coupon".</div>'}`);
      $('#add-c').addEventListener('click', () => { list.push({ code: '', type: 'percent', value: 10, minOrder: 0, maxDiscount: 0, expires: '', oncePerPhone: false, active: true }); draw(); });
      $$('[data-rm]').forEach((b) => b.addEventListener('click', () => { list.splice(Number(b.dataset.rm), 1); draw(); }));
      $$('[data-k]').forEach((el) => el.addEventListener(el.type === 'checkbox' ? 'change' : 'input', () => {
        list[el.dataset.i][el.dataset.k] = el.type === 'checkbox' ? el.checked : el.value;
      }));
      $('#save-c').addEventListener('click', async () => {
        try { const x = await api('saveCoupons', { coupons: list }); list = x.coupons; toast('Coupons saved'); draw(); } catch (e) { fail(e); }
      });
    }
    draw();
  }

  // ---------------- customers ----------------
  const custState = { page: 1, q: '' };
  async function viewCustomers() {
    loading('customers');
    const r = await api('customers', custState);
    shell('customers', `
      <div class="top"><h1>Customers</h1></div>
      <form class="filters" id="cf"><input type="search" name="q" placeholder="Search name, mobile or city" value="${esc(custState.q)}"><button class="btn sm">Search</button></form>
      ${r.customers.length ? `<div class="table-wrap"><table class="t stack"><thead><tr><th>Customer</th><th class="hide-m">City</th><th class="num">Orders</th><th class="hide-m">Last order</th><th></th></tr></thead><tbody>
        ${r.customers.map((c) => `<tr><td><b>${esc(c.name || '—')}</b><div class="muted small"><a href="tel:+91${esc(c.phone)}">${esc(c.phone)}</a></div></td><td class="hide-m">${esc(c.city || '')}</td><td class="num">${c.placed}</td><td class="hide-m">${esc(shortWhen(c.lastAt))}</td>
          <td><div class="btns"><a class="btn sm light" href="#orders" data-q="${esc(c.phone)}">Orders</a><button class="btn sm ${c.blocked ? '' : 'danger'}" data-block="${esc(c.phone)}" data-b="${c.blocked ? 0 : 1}">${c.blocked ? 'Unblock' : 'Block'}</button></div></td></tr>`).join('')}
      </tbody></table></div>` : '<div class="card empty-state">No customers yet.</div>'}
      ${r.pages > 1 ? `<div class="pager"><span class="muted">Page ${r.page} of ${r.pages}</span><button class="btn sm light" id="cprev" ${r.page <= 1 ? 'disabled' : ''}>Previous</button><button class="btn sm light" id="cnext" ${r.page >= r.pages ? 'disabled' : ''}>Next</button></div>` : ''}`);
    $('#cf').addEventListener('submit', (e) => { e.preventDefault(); custState.q = new FormData(e.target).get('q').trim(); custState.page = 1; viewCustomers(); });
    $$('[data-q]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); ordersState.q = a.dataset.q; ordersState.status = 'all'; ordersState.from = ''; ordersState.to = ''; location.hash = '#orders'; }));
    $$('[data-block]').forEach((b) => b.addEventListener('click', async () => {
      const block = b.dataset.b === '1';
      if (block && !confirm(`Block ${b.dataset.block}? They will not be able to order.`)) return;
      try { await api('blockCustomer', { phone: b.dataset.block, blocked: block }); toast('Done'); viewCustomers(); } catch (e) { fail(e); }
    }));
    $('#cprev')?.addEventListener('click', () => { custState.page--; viewCustomers(); });
    $('#cnext')?.addEventListener('click', () => { custState.page++; viewCustomers(); });
  }

  // ---------------- settings ----------------
  async function viewSettings() {
    loading('settings');
    const r = await api('settings');
    const s = r.settings;
    settingsCache = s;
    let cats = (s.categories || []).map((c) => ({ ...c }));
    const text = (k, label, hint = '', type = 'text') => `<div class="f"><label for="s-${k}">${label}</label><input id="s-${k}" data-s="${k}" type="${type}" value="${esc(s[k] ?? '')}">${hint ? `<div class="hint">${hint}</div>` : ''}</div>`;
    const num = (k, label, hint = '') => text(k, label, hint, 'number');
    const chk = (k, label) => `<label class="check"><input type="checkbox" data-s="${k}" ${s[k] ? 'checked' : ''}> ${label}</label>`;
    shell('settings', `
      <div class="top"><h1>Settings</h1><button class="btn rose" id="save-s">Save settings</button></div>
      <div class="grid2">
        <div class="cards">
          <div class="card form"><h2>Store</h2>
            ${chk('storeOpen', 'Store is open for orders')}
            ${text('closedMessage', 'Message when the store is closed')}
            ${text('announcement', 'Top bar message', 'Leave empty to hide the bar.')}
            ${text('deliveryText', 'Delivery time text')}
            <div class="row2">${text('phone', 'Phone number')}${text('whatsapp', 'WhatsApp number', '10 digits is fine; 91 is added.')}</div>
            <div class="row2">${text('email', 'Email shown on site')}${text('notifyEmail', 'Send new order alerts to', 'Usually your Gmail.')}</div>
            ${text('returnAddress', 'Your pickup / return address', 'Printed on labels and invoices.')}
            <div class="row2">${text('founderName', 'Founder name')}${text('metaPixelId', 'Meta Pixel ID')}</div>
          </div>
          <div class="card form"><h2>Categories</h2><div id="cats"></div><div><button class="btn light sm" type="button" id="add-cat">Add category</button></div></div>
        </div>
        <div class="cards">
          <div class="card form"><h2>Money</h2>
            <div class="row2">${num('shippingFee', 'Delivery charge (₹)', '0 = free delivery')}${num('freeShippingAbove', 'Free delivery above (₹)', '0 = not used')}</div>
            <div class="row2">${num('codFee', 'COD charge (₹)', '0 = no charge')}${num('minOrder', 'Minimum order (₹)', '0 = no minimum')}</div>
            <label class="check"><input type="checkbox" id="fo-on" ${s.firstOrderDiscount?.enabled ? 'checked' : ''}> First-order discount (automatic)</label>
            <div class="row2"><div class="f"><label for="fo-pct">Discount %</label><input id="fo-pct" type="number" min="0" max="90" value="${esc(s.firstOrderDiscount?.percent ?? 20)}"></div><div class="f"><label for="fo-max">Max discount (₹)</label><input id="fo-max" type="number" min="0" value="${esc(s.firstOrderDiscount?.maxAmount || '')}" placeholder="0 = no limit"></div></div>
          </div>
          <div class="card form"><h2>Fake order protection</h2>
            <div class="row3">${num('maxOrdersPerPhonePerDay', 'Orders per number / day')}${num('maxOrdersPerIpPerHour', 'Orders per network / hour')}${num('maxQtyPerItem', 'Max qty per product')}</div>
            <div class="f"><label for="s-bp">Blocked mobile numbers</label><textarea id="s-bp" rows="3" placeholder="One number per line">${esc((s.blockedPhones || []).join('\n'))}</textarea></div>
            <div class="f"><label for="s-bpin">Pincodes you don't deliver to</label><textarea id="s-bpin" rows="2" placeholder="One pincode per line">${esc((s.blockedPincodes || []).join('\n'))}</textarea></div>
          </div>
          <div class="card form"><h2>Shipping</h2>
            ${chk('useDiscreetName', 'Use a plain product name on labels, CSV and Shiprocket')}
            ${text('discreetName', 'Plain product name')}
            <div class="row2">${num('parcelWeightKg', 'Parcel weight (kg)')}${text('shiprocketPickup', 'Shiprocket pickup location name', 'Exactly as in Shiprocket > Settings > Pickup address.')}</div>
            <div class="row3">${num('parcelLength', 'Length (cm)')}${num('parcelBreadth', 'Breadth (cm)')}${num('parcelHeight', 'Height (cm)')}</div>
          </div>
        </div>
      </div>`);
    function drawCats() {
      $('#cats').innerHTML = cats.map((c, i) => `<div class="row3" style="align-items:end"><div class="f"><label>Name</label><input data-cn="${i}" value="${esc(c.name)}"></div><div class="f"><label>Link</label><input data-cs="${i}" value="${esc(c.slug)}"></div><div class="f"><label>Short line</label><input data-cb="${i}" value="${esc(c.blurb || '')}"></div></div><div style="margin:-6px 0 4px"><button type="button" class="btn sm light" data-cx="${i}">Remove</button></div>`).join('');
    }
    drawCats();
    $('#cats').addEventListener('input', (e) => {
      const t = e.target;
      if (t.dataset.cn) cats[t.dataset.cn].name = t.value;
      if (t.dataset.cs) cats[t.dataset.cs].slug = t.value;
      if (t.dataset.cb) cats[t.dataset.cb].blurb = t.value;
    });
    $('#cats').addEventListener('click', (e) => { const b = e.target.closest('[data-cx]'); if (b && confirm('Remove this category? Products in it will show under "All".')) { cats.splice(Number(b.dataset.cx), 1); drawCats(); } });
    $('#add-cat').addEventListener('click', () => { cats.push({ name: '', slug: '', blurb: '' }); drawCats(); });
    $('#save-s').addEventListener('click', async () => {
      const out = {};
      $$('[data-s]').forEach((el) => { out[el.dataset.s] = el.type === 'checkbox' ? el.checked : el.value; });
      out.firstOrderDiscount = { enabled: $('#fo-on').checked, percent: $('#fo-pct').value, maxAmount: $('#fo-max').value };
      out.blockedPhones = $('#s-bp').value.split(/[\s,]+/).filter(Boolean);
      out.blockedPincodes = $('#s-bpin').value.split(/[\s,]+/).filter(Boolean);
      out.categories = cats;
      try { const x = await api('saveSettings', { settings: out }); settingsCache = x.settings; toast('Settings saved. The website updates within a minute.'); viewSettings(); } catch (e) { fail(e); }
    });
  }

  // ---------------- tools ----------------
  async function viewTools() {
    loading('tools');
    const [stats, prods, st] = await Promise.all([api('stats'), api('products'), api('settings')]);
    const shopifyLeft = prods.products.reduce((n, p) => n + (p.images || []).filter((u) => u.startsWith('https://cdn.shopify.com/')).length, 0)
      + ['founderImage', 'heroImage'].filter((k) => String(st.settings[k] || '').startsWith('https://cdn.shopify.com/')).length;
    shell('tools', `
      <div class="top"><h1>Tools</h1></div>
      <div class="grid2">
        <div class="cards">
          <div class="card"><h2>Copy photos from Shopify</h2>
            <p>${shopifyLeft ? `<b>${shopifyLeft}</b> photos still load from Shopify. Copy them to your own website <b>before</b> you close your Shopify store, or they may stop showing.` : 'All photos are saved on your website. Nothing to do.'}</p>
            ${shopifyLeft ? '<button class="btn rose" id="imp">Copy photos from Shopify</button> <span id="imp-msg" class="muted"></span>' : ''}
          </div>
          <div class="card"><h2>Backup</h2><p>Download all orders, customers, products and settings as one file. Keep a copy every week.</p><button class="btn" id="bk">Download backup</button></div>
        </div>
        <div class="cards">
          <div class="card"><h2>Setup check</h2>
            <ul class="hist">
              <li>${stats.config.email ? '✅' : '⚠️'} <span>Email alerts ${stats.config.email ? 'are set up' : 'are not set up (add GMAIL_APP_PASSWORD in Cloudflare)'}</span></li>
              <li>${stats.config.shiprocket ? '✅' : '➖'} <span>Shiprocket ${stats.config.shiprocket ? 'is connected' : 'is not connected (optional; CSV download always works)'}</span></li>
              <li>${shopifyLeft ? '⚠️' : '✅'} <span>${shopifyLeft ? 'Photos still on Shopify' : 'Photos saved on your website'}</span></li>
            </ul>
            <div class="btns" style="margin-top:14px"><button class="btn light" id="te">Send a test email</button></div>
          </div>
        </div>
      </div>`);
    $('#bk').addEventListener('click', async () => {
      try {
        const meta = await api('backup', { part: 'meta' });
        const out = { exportedAt: new Date().toISOString(), settings: meta.settings, products: meta.products, coupons: meta.coupons, messages: meta.messages, orders: [], customers: [] };
        for (const part of ['orders', 'customers']) {
          for (let page = 1; page <= 500; page++) {
            const x = await api('backup', { part, page });
            out[part].push(...x.items);
            if (!x.more) break;
          }
        }
        download(`rmd-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(out, null, 1), 'application/json');
        toast(`Backup downloaded (${out.orders.length} orders)`);
      } catch (e) { fail(e); }
    });
    $('#te').addEventListener('click', async () => { try { const x = await api('testEmail'); toast('Test email sent to ' + x.to); } catch (e) { fail(e); } });
    $('#imp')?.addEventListener('click', async (e) => {
      e.target.disabled = true;
      const msg = $('#imp-msg');
      let done = 0;
      try {
        for (let round = 0; round < 40; round++) {
          const x = await api('importImages');
          done += x.done;
          msg.textContent = `${done} copied, ${x.remaining} left…`;
          if (x.errors.length) console.warn(x.errors);
          if (!x.remaining) break;
          if (x.stop) { toast('Some photos could not be copied: ' + x.errors[0], true); break; }
        }
        toast('Photos copied');
        viewTools();
      } catch (err) { fail(err); e.target.disabled = false; }
    });
  }

  // ---------------- router ----------------
  async function route() {
    if (!token) return showLogin();
    const h = location.hash.replace(/^#/, '');
    const [name, arg] = [h.split('/')[0], h.split('/').slice(1).join('/')];
    try {
      if (!name || name === 'dashboard' || name === 'login') return await viewDashboard();
      if (name === 'orders') return await viewOrders(arg || (ordersState.q || ordersState.from || ordersState.to ? '' : 'all'));
      if (name === 'order') return await viewOrder(arg);
      if (name === 'products') return await viewProducts();
      if (name === 'product') return await viewProduct(arg);
      if (name === 'coupons') return await viewCoupons();
      if (name === 'customers') return await viewCustomers();
      if (name === 'settings') return await viewSettings();
      if (name === 'tools') return await viewTools();
      return await viewDashboard();
    } catch (err) {
      if (!token) return;
      shell(name || 'dashboard', `<div class="alert bad">${esc(err.message)}</div><button class="btn" onclick="location.reload()">Try again</button>`);
    }
  }
  window.addEventListener('hashchange', route);
  route();
})();
