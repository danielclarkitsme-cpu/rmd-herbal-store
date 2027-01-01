// Builds the static HTML pages in /public from one shared layout.
// Run after changing text here:  npm run build:pages
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const V = '20270101';
const SITE = 'https://rmdherbal.org.in';

const ICON = {
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  cash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.6"/><path d="M6 9.5v5M18 9.5v5"/></svg>',
  box: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5v-9Z"/><path d="M3.5 7.5 12 12l8.5-4.5M12 12v9"/></svg>',
  truck: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 6h11v10h-11zM13.5 9.5h4l3 3.5V16h-7"/><circle cx="6.5" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/></svg>',
  bag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 7h12l-1 13H7L6 7Z"/><path d="M9 7a3 3 0 0 1 6 0"/></svg>',
  menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
  wa: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z"/></svg>',
};

const NAV = [
  ['/collections/all', 'Shop', 'shop'],
  ['/track', 'Track order', 'track'],
  ['/pages/about-us', 'About', 'about'],
  ['/pages/contact', 'Contact', 'contact'],
];

function layout({ page, title, description, body, noindex = false, path = '/' }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${title}</title>
<meta name="description" content="${description}">
${noindex ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${SITE}${path}">`}
<meta name="theme-color" content="#7980fc">
<meta property="og:site_name" content="RMD Herbal">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:type" content="website">
<link rel="icon" href="/assets/img/favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="preconnect" href="https://cdn.shopify.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Albert+Sans:wght@400;500;600;700;800&family=Bodoni+Moda:ital,opsz,wght@0,6..96,500;0,6..96,700;1,6..96,500&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/css/site.css?v=${V}">
<script src="/assets/js/site.js?v=${V}" defer></script>
</head>
<body data-page="${page}">
<a class="sr-only" href="#main">Skip to content</a>
<div class="announce" data-announce>Flat 20% off your first order</div>
<header class="site-header on-dark">
  <div class="wrap">
    <a class="logo" href="/" aria-label="RMD Herbal home"><b>RMD</b><span>HERBAL</span></a>
    <nav class="nav" aria-label="Main">
      ${NAV.map(([href, label, id]) => `<a href="${href}"${id === page ? ' aria-current="page"' : ''}>${label}</a>`).join('\n      ')}
    </nav>
    <button class="menu-btn" type="button" aria-label="Menu" aria-expanded="false">${ICON.menu}</button>
    <a class="cart-link" href="/cart" aria-label="Cart">${ICON.bag}<span class="cart-word">Cart</span><span class="cart-count" data-cart-count hidden>0</span></a>
  </div>
</header>
<main id="main">
${body}
</main>
<footer class="site-footer on-dark">
  <div class="wrap">
    <div class="cols">
      <div>
        <a class="logo" href="/"><b>RMD</b><span>HERBAL</span></a>
        <p style="max-width:36ch;margin:0 0 14px">Intimate products in a plain parcel, with cash on delivery across India. For adults 18 and over.</p>
        <a class="btn btn-wa" data-wa href="#" target="_blank" rel="noopener" style="padding:11px 18px;font-size:15px">${ICON.wa} WhatsApp us</a>
      </div>
      <div>
        <h3>Shop</h3>
        <ul>
          <li><a href="/collections/all">All products</a></li>
          <li><a href="/collections/silicone-condoms">Silicone condoms</a></li>
          <li><a href="/collections/massagers-toys">Massagers & toys</a></li>
          <li><a href="/track">Track your order</a></li>
        </ul>
      </div>
      <div>
        <h3>Help</h3>
        <ul>
          <li>Call: <a data-phone href="tel:+919412572226">94125 72226</a></li>
          <li>Email: <a data-email href="mailto:furqanmalik5600@gmail.com">furqanmalik5600@gmail.com</a></li>
          <li><a href="/policies/shipping-policy">Shipping policy</a></li>
          <li><a href="/policies/refund-policy">Returns & refunds</a></li>
          <li><a href="/policies/privacy-policy">Privacy policy</a></li>
          <li><a href="/policies/terms-of-service">Terms of service</a></li>
        </ul>
      </div>
    </div>
    <div class="fine"><span>© <span id="yr">2027</span> RMD Herbal. All rights reserved.</span><span>18+ only</span></div>
  </div>
</footer>
<script>document.getElementById('yr').textContent=new Date().getFullYear()</script>
</body>
</html>
`;
}

const pages = {};

pages['index.html'] = layout({
  page: 'home',
  path: '/',
  title: 'RMD Herbal – Intimate products, cash on delivery, plain parcel',
  description: 'Premium silicone intimate products for men and women. Cash on delivery across India, delivered in a plain parcel in 3–7 working days.',
  body: `
<section class="hero on-dark">
  <div class="wrap">
    <div>
      <h1>Intimate products, delivered in a plain box.</h1>
      <p class="lead">Premium silicone products for men and women. Order in a minute and pay in cash when the parcel reaches your door.</p>
      <div class="hero-actions">
        <a class="btn btn-blush" href="/collections/all">Shop all products</a>
        <a class="btn btn-ghost" data-wa href="#" target="_blank" rel="noopener">${ICON.wa} Ask on WhatsApp</a>
      </div>
      <ul class="promise-list">
        <li>${ICON.cash}Cash on delivery</li>
        <li>${ICON.box}Plain, unmarked parcel</li>
        <li>${ICON.truck}<span data-delivery>Delivered in 3–7 working days</span></li>
      </ul>
    </div>
    <div class="arch">
      <img data-hero-img src="https://cdn.shopify.com/s/files/1/0636/0036/1585/files/rn-image_picker_lib_temp_574f8b86-b99a-4d1d-ba9b-486c69c47d08.jpg?width=900" alt="RMD Herbal product" width="880" height="1100" fetchpriority="high">
      <span class="arch-tag" data-first-offer>First order: <b>20% off</b></span>
    </div>
  </div>
</section>

<section class="section grad-sec">
  <div class="wrap">
    <div class="section-head">
      <div><h2>Bestsellers</h2><p>Cash on delivery on every order.</p></div>
      <a href="/collections/all">See all products</a>
    </div>
    <nav class="chips" id="home-cats" aria-label="Categories"></nav>
    <div class="grid" id="featured"></div>
  </div>
</section>

<section class="section parcel-sec">
  <div class="wrap">
    <div class="parcel" aria-hidden="true">
      <div class="label">
        <div class="row"><span class="k">Deliver to</span><span class="v">Your name</span></div>
        <div class="row"><span class="k">Address</span><span class="v">Your address, pincode</span></div>
        <div class="row"><span class="k">Contents</span><span class="v">Personal care product</span></div>
        <div class="row"><span class="k">Payment</span><span class="v">Cash on delivery</span></div>
        <div class="bars"></div>
      </div>
    </div>
    <div>
      <h2>This is all the delivery person sees.</h2>
      <p>Every order leaves in a plain box. The label shows your name, your address and the amount to pay. The product name is written as "Personal care product".</p>
      <ul class="checks">
        <li>${ICON.check}No brand photos or product names on the outside</li>
        <li>${ICON.check}Your number and address go only to the courier</li>
        <li>${ICON.check}Nothing to pay online, ever</li>
      </ul>
    </div>
  </div>
</section>

<section class="section">
  <div class="wrap">
    <div class="section-head"><div><h2>How ordering works</h2></div></div>
    <ol class="steps">
      <li><h3>Place your order</h3><p>Add products to your cart and fill in your address. No payment now.</p></li>
      <li><h3>We confirm it</h3><p>We call or WhatsApp you to confirm, then pack it in a plain box.</p></li>
      <li><h3>Pay when it arrives</h3><p>Hand the cash to the delivery person. That's it.</p></li>
    </ol>
  </div>
</section>

<section class="section grad-sec">
  <div class="wrap founder">
    <img data-founder-img src="https://cdn.shopify.com/s/files/1/0636/0036/1585/files/WhatsApp_Image_2025-09-28_at_15.30.35_8e726623.jpg?width=700" alt="Dr. Malik, founder of RMD Herbal" width="600" height="750" loading="lazy">
    <div>
      <p class="statement">A small range, fair prices, and every order in a plain parcel that you pay for only when it reaches you.</p>
      <p class="by">RMD Herbal is founded by <b data-founder-name>Dr. Malik</b>.</p>
    </div>
  </div>
</section>

<section class="section">
  <div class="wrap">
    <div class="section-head"><div><h2>Questions people ask</h2></div></div>
    <div class="faq">
      <details><summary>Are silicone condoms the same as regular condoms?</summary><p>No. Our silicone condoms are reusable sleeves made for comfort and sensation. They are not contraceptives. They do not prevent pregnancy and do not protect against sexually transmitted infections. For protection, use a regular latex condom.</p></details>
      <details><summary>Will anyone know what I ordered?</summary><p>The parcel is a plain box and the label says "Personal care product". Only the courier sees your name, address and phone number, and only to deliver it.</p></details>
      <details><summary>Do I have to pay online?</summary><p>No. Every order is cash on delivery. You pay the delivery person when the parcel arrives.</p></details>
      <details><summary>How long does delivery take?</summary><p>Most orders arrive in 3–7 working days after we confirm them. You can check your order any time on the <a href="/track">Track order</a> page.</p></details>
      <details><summary>Can I return a product?</summary><p>Unused products in their original packaging can be returned within 30 days of delivery. Read the <a href="/policies/refund-policy">returns policy</a> for details.</p></details>
      <details><summary>How do I clean silicone products?</summary><p>Wash with mild soap and warm water before and after every use, let it dry fully, and keep it in a clean pouch.</p></details>
    </div>
  </div>
</section>`,
});

pages['shop.html'] = layout({
  page: 'shop',
  path: '/collections/all',
  title: 'All products – RMD Herbal',
  description: 'Shop silicone condoms, massagers and more. Cash on delivery, plain parcel, delivered in 3–7 working days.',
  body: `
<div class="wrap">
  <div class="section-head" style="padding-top:32px">
    <div><h1 class="display" id="shop-title" style="font-size:clamp(34px,4vw,50px)">All products</h1><p id="shop-blurb">Every product ships in a plain parcel with cash on delivery.</p></div>
    <label style="display:flex;gap:8px;align-items:center;font-weight:600">Sort
      <select id="shop-sort" style="border:1.5px solid var(--line);border-radius:10px;padding:9px 12px;background:#fff">
        <option value="featured">Featured</option><option value="low">Price: low to high</option><option value="high">Price: high to low</option>
      </select>
    </label>
  </div>
  <div class="chips" id="shop-cats"></div>
  <div class="grid" id="shop-grid" style="padding-bottom:64px"></div>
</div>`,
});

pages['product.html'] = layout({
  page: 'product',
  path: '/collections/all',
  title: 'RMD Herbal',
  description: 'Cash on delivery, plain parcel, delivered in 3–7 working days.',
  body: `<div class="wrap" id="pdp"><div class="pdp"><div class="skeleton" style="aspect-ratio:1"></div><div><div class="skeleton" style="height:48px;margin-bottom:16px"></div><div class="skeleton" style="height:32px;width:50%"></div></div></div></div>
<div class="sticky-buy" id="sticky-buy"></div>`,
});

pages['cart.html'] = layout({
  page: 'cart',
  noindex: true,
  title: 'Your cart – RMD Herbal',
  description: 'Your RMD Herbal cart.',
  body: `<div class="wrap"><h1 class="page-title">Your cart</h1><div id="cart-root"><div class="skeleton" style="height:240px"></div></div></div>`,
});

pages['checkout.html'] = layout({
  page: 'checkout',
  noindex: true,
  title: 'Checkout – RMD Herbal',
  description: 'Cash on delivery checkout.',
  body: `<div class="wrap"><h1 class="page-title">Checkout</h1><div id="checkout-root"><div class="skeleton" style="height:420px"></div></div></div>`,
});

pages['thank-you.html'] = layout({
  page: 'thankyou',
  noindex: true,
  title: 'Order placed – RMD Herbal',
  description: 'Thank you for your order.',
  body: `<div class="wrap" id="ty-root"><div class="skeleton" style="height:320px;margin:48px 0"></div></div>`,
});

pages['track.html'] = layout({
  page: 'track',
  path: '/track',
  title: 'Track your order – RMD Herbal',
  description: 'Check the status of your RMD Herbal order with your order number and mobile number.',
  body: `<div class="wrap" style="padding-bottom:72px">
  <h1 class="page-title">Track your order</h1>
  <form class="panel track-form" id="track-form">
    <div class="form-grid">
      <div class="field full"><label for="t-id">Order number</label><input id="t-id" name="orderId" placeholder="For example RMD1001" required autocomplete="off"></div>
      <div class="field full"><label for="t-phone">Mobile number used for the order</label><input id="t-phone" name="phone" inputmode="numeric" maxlength="14" required></div>
    </div>
    <button class="btn btn-primary btn-block" type="submit" style="margin-top:16px">Check status</button>
  </form>
  <div id="track-out" class="track-form"></div>
</div>`,
});

pages['about.html'] = layout({
  page: 'about',
  path: '/pages/about-us',
  title: 'About us – RMD Herbal',
  description: 'RMD Herbal sells intimate products for adults, shipped in plain parcels with cash on delivery.',
  body: `<div class="wrap prose">
  <h1 class="page-title">About RMD Herbal</h1>
  <div class="founder" style="margin-bottom:28px">
    <img data-founder-img src="https://cdn.shopify.com/s/files/1/0636/0036/1585/files/WhatsApp_Image_2025-09-28_at_15.30.35_8e726623.jpg?width=700" alt="Dr. Malik, founder of RMD Herbal" width="600" height="750">
    <div>
      <p>RMD Herbal is founded by <b data-founder-name>Dr. Malik</b>. We sell intimate products for adults that many people feel shy to buy in a shop.</p>
      <p>We keep our range small and our prices fair. Every order is packed in a plain box, the label says "Personal care product", and you pay in cash only when it reaches you.</p>
      <p>Have a question before you order? <a data-wa href="#" target="_blank" rel="noopener">Message us on WhatsApp</a> and we will help you choose.</p>
    </div>
  </div>
</div>`,
});

pages['contact.html'] = layout({
  page: 'contact',
  path: '/pages/contact',
  title: 'Contact us – RMD Herbal',
  description: 'Call, WhatsApp or email RMD Herbal for help with an order.',
  body: `<div class="wrap prose" style="max-width:980px">
  <h1 class="page-title">Contact us</h1>
  <p style="margin-top:0">Need help with an order or a product? Reach us the way you like.</p>
  <div class="contact-cards">
    <a data-wa href="#" target="_blank" rel="noopener"><span>WhatsApp</span><b>Chat with us</b></a>
    <a data-phone href="tel:+919412572226"><span>Call</span><b>94125 72226</b></a>
    <a data-email href="mailto:furqanmalik5600@gmail.com"><span>Email</span><b>furqanmalik5600@gmail.com</b></a>
  </div>
  <h2>Send us a message</h2>
  <form class="panel" id="contact-form" name="contact" method="POST" data-netlify="true" netlify-honeypot="bot-field" style="max-width:620px">
    <input type="hidden" name="form-name" value="contact">
    <p class="hp"><label>Leave this empty <input name="bot-field"></label></p>
    <div class="form-grid">
      <div class="field"><label for="c-name">Your name</label><input id="c-name" name="name" required maxlength="80"></div>
      <div class="field"><label for="c-phone">Mobile number</label><input id="c-phone" name="phone" inputmode="numeric" required maxlength="14"></div>
      <div class="field full"><label for="c-order">Order number <small>(if you have one)</small></label><input id="c-order" name="order" maxlength="20"></div>
      <div class="field full"><label for="c-msg">Message</label><textarea id="c-msg" name="message" rows="4" required maxlength="1500"></textarea></div>
    </div>
    <button class="btn btn-primary" type="submit" style="margin-top:16px">Send message</button>
  </form>
</div>`,
});

pages['404.html'] = layout({
  page: 'notfound',
  noindex: true,
  title: 'Page not found – RMD Herbal',
  description: 'This page does not exist.',
  body: `<div class="wrap empty"><h1 class="page-title">This page does not exist</h1><p>The link may be old or mistyped.</p><a class="btn btn-primary" href="/collections/all">See all products</a></div>`,
});

// ---------------- policies ----------------
const policy = (slug, title, description, html) => {
  pages[`policies/${slug}.html`] = layout({
    page: 'policy',
    path: `/policies/${slug}`,
    title: `${title} – RMD Herbal`,
    description,
    body: `<div class="wrap prose"><h1 class="page-title">${title}</h1><p class="sum-note" style="margin-top:-8px">Last updated: 1 January 2027</p>${html}</div>`,
  });
};

policy('shipping-policy', 'Shipping policy', 'How RMD Herbal ships orders: cash on delivery, plain parcel, 3–7 working days.', `
<h2>Where we deliver</h2><p>We deliver across India through our courier partners. If your pincode cannot be served, we will call you before shipping.</p>
<h2>Payment</h2><p>All orders are cash on delivery. You pay the delivery person when the parcel arrives. We never ask for payment before delivery.</p>
<h2>Delivery time</h2><p>After we confirm your order by call or WhatsApp, most orders arrive in 3–7 working days. Remote areas can take a little longer.</p>
<h2>Shipping charges</h2><p>Any delivery or COD charge is shown clearly at checkout before you place the order. If none is shown, delivery is free.</p>
<h2>Plain packaging</h2><p>Every order is packed in a plain box. The label shows your name, address, phone number and the amount to pay. The product is described as "Personal care product".</p>
<h2>Tracking</h2><p>Once your order ships, you can see its status on the <a href="/track">Track order</a> page using your order number and mobile number.</p>
<h2>If you are not at home</h2><p>The courier will usually try again or call you. Please keep your phone reachable. Orders refused at the door cannot be re-sent for free.</p>`);

policy('refund-policy', 'Returns & refunds', 'RMD Herbal returns and refund policy.', `
<h2>30-day returns for unused items</h2><p>You can ask for a return within 30 days of receiving your order. The item must be unused and in its original packaging. Because these are intimate products, we cannot accept items that have been opened and used.</p>
<h2>Wrong, damaged or missing item</h2><p>If something arrives damaged or is not what you ordered, message us on WhatsApp within 48 hours of delivery with photos of the item and the parcel. We will replace it or refund you.</p>
<h2>How to start a return</h2><p>WhatsApp or call us with your order number. We will tell you how to send the item back. Items sent back without asking us first cannot be accepted.</p>
<h2>How refunds are paid</h2><p>Because you paid in cash, we refund to your bank account or UPI ID after the returned item reaches us and is checked. Refunds are usually sent within 7 working days of that.</p>
<h2>Cancelling an order</h2><p>You can cancel any time before the order ships by calling or messaging us. There is no charge.</p>`);

policy('privacy-policy', 'Privacy policy', 'How RMD Herbal collects and uses your information.', `
<h2>What we collect</h2><p>When you order, we collect your name, mobile number, delivery address and, if you give it, your email. We also keep a record of what you ordered.</p>
<h2>How we use it</h2><ul><li>To confirm, pack and deliver your order</li><li>To call or message you about your order</li><li>To stop fake orders and misuse</li></ul>
<h2>Who we share it with</h2><p>We share your name, address and phone number only with the courier company that delivers your parcel. We do not sell or rent your information to anyone.</p>
<h2>Cookies and ads</h2><p>Our website uses your browser's storage to remember your cart. We use the Meta (Facebook) pixel to measure our ads, which may set cookies. You can block these in your browser settings.</p>
<h2>Keeping your data safe</h2><p>Order details are stored on secure servers and can only be seen by us with a password.</p>
<h2>Your choices</h2><p>To see, correct or delete your information, contact us on WhatsApp, phone or email with your order number.</p>
<h2>Age</h2><p>This website is only for adults aged 18 and over.</p>`);

policy('terms-of-service', 'Terms of service', 'Terms for using the RMD Herbal website and buying from us.', `
<h2>Who can buy</h2><p>You must be 18 or older to use this website and buy our products.</p>
<h2>Orders</h2><p>Placing an order on the website is a request to buy. We may call or message you to confirm it. We can cancel an order if we cannot reach you, if the details look fake, or if a product is out of stock.</p>
<h2>Prices</h2><p>Prices are in Indian rupees. The amount you pay is the total shown on the checkout page when you placed the order.</p>
<h2>Product use</h2><p>Read the care and use notes for each product. Our silicone condoms are reusable sleeves for comfort and sensation. They are not contraceptives and do not protect against pregnancy or sexually transmitted infections. Stop using any product that causes pain or irritation, and see a doctor if it does not go away.</p>
<h2>Returns</h2><p>Returns follow our <a href="/policies/refund-policy">returns policy</a>.</p>
<h2>Contact</h2><p>Questions about these terms? Call or WhatsApp <span data-phone>94125 72226</span> or email <span data-email>furqanmalik5600@gmail.com</span>.</p>`);

for (const [file, html] of Object.entries(pages)) {
  const out = join(root, file);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, html);
}
console.log('Built', Object.keys(pages).length, 'pages');
