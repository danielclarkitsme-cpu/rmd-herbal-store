# RMD Herbal – Cloudflare Website (Setup Guide)

Ye aapki website hai: **store + COD checkout + backend + admin dashboard**, sab **Cloudflare Pages** par, **bina monthly fee** ke.

- Customer order karega → order **database (Cloudflare D1)** me save hoga → aapko **Gmail par email** aayega.
- Dashboard: `aapki-site/admin` (password se login)
- Website ke pages aur photos ke liye Cloudflare me **koi credit ya bandwidth limit nahi** hai. Deploy bhi free hai.

---

## Cloudflare free plan – kya limit hai

| Cheez | Free limit | Aapke liye matlab |
|---|---|---|
| Pages, CSS, JS (static) | Unlimited | Kitne bhi visitors |
| Backend calls (products, order, dashboard, photos) | 1,00,000 / din | Roz lagbhag 8,000+ naye visitors tak aaram se |
| Database | 50 lakh reads, 1 lakh writes / din, 5 GB | Bahut zyada |
| Deploy (badlav) | 500 / mahina | Free |

Limit roz raat 5:30 baje (India time) reset hoti hai. Agar kabhi roz 8,000 se zyada naye visitors aane lagein, to Cloudflare **Workers Paid** ($5/mahina) le sakte hain.

---

## Setup (ek baar)

### 1. Database banaiye
Cloudflare Dashboard → **Storage & Databases → D1 SQL Database → Create** → naam `rmd-herbal-db` → Create.
Database ka **ID** copy karke `wrangler.toml` me `database_id = "..."` ki jagah daaliye (ye kaam Claude ne kar diya hai).

### 2. Website banaiye (GitHub se)
Cloudflare Dashboard → **Workers & Pages → Create → Pages → Connect to Git** → GitHub → `rmd-herbal-store` repository →
- Production branch: `main`
- Build command: *(khaali)*
- Build output directory: `public`
→ **Save and Deploy**.

### 3. Password daaliye (zaroori)
Project → **Settings → Variables and Secrets → Add** (Type: **Secret**):

| Name | Value |
|---|---|
| `ADMIN_PASSWORD` | Dashboard ka password (12+ akshar) |
| `GMAIL_APP_PASSWORD` | Gmail ka 16-akshar App Password ([yahan banaiye](https://myaccount.google.com/apppasswords)) |
| `SHIPROCKET_EMAIL` / `SHIPROCKET_PASSWORD` | Optional – Shiprocket API user |

`GMAIL_USER` (furqanmalik5600@gmail.com) `wrangler.toml` me pehle se hai.
Password daalne ke baad **Deployments → latest → ⋯ → Retry deployment**.

### 4. Test
1. `aapki-site.pages.dev/admin` → login
2. **Tools → Send a test email** → Gmail check karein (Spam bhi)
3. Phone se ek test order → email + dashboard check → test order delete

### 5. Photos Shopify se copy (Shopify band karne se PEHLE)
Dashboard → **Tools → Copy photos from Shopify**.

### 6. Apna domain rmdherbal.org.in
Cloudflare Pages par main domain (bina www) jodne ke liye domain ko Cloudflare me add karna hota hai:
1. Cloudflare Dashboard → **Add a domain** → `rmdherbal.org.in` → Free plan.
2. Cloudflare 2 nameservers dega. Domain provider (GoDaddy/Hostinger/Shopify) me purane nameservers hata kar ye 2 daaliye.
3. Pages project → **Custom domains → Set up a domain** → `rmdherbal.org.in` (aur `www.rmdherbal.org.in`).
4. 1–24 ghante me site aapke domain par chalu. HTTPS apne aap.

---

## Roz ka kaam
1. 📧 Gmail par **"New order RMD1001"** email → **WhatsApp customer to confirm** button.
2. Dashboard → order → **Mark confirmed**.
3. **Send to Shiprocket** (agar jude hain) ya **Orders → Download Excel (CSV)**.
4. AWB daaliye → **Save tracking** (Shipped) → **WhatsApp: shipped + tracking**.
5. **Delivered** ya **RTO / Returned**.

Phone par dashboard: Chrome → `/admin` → menu → **Add to Home screen**.

**Fake COD se bachav (pehle se ON):** ek number se din me 3 order, ek network se ghante me 8, galat number/pincode band, number block, double-tap se do order nahi.

**Discreet packaging:** label, CSV aur Shiprocket me product ka naam **"Personal Care Product"**.

**Backup:** Dashboard → Tools → **Download backup** (har hafte).

---

## Problem aaye to

| Problem | Kya karein |
|---|---|
| "Admin password is not set" | `ADMIN_PASSWORD` secret daalein → Retry deployment |
| Email nahi aa raha | Tools → Send a test email. Error aaye to naya App Password banayein. Order phir bhi dashboard me save rehta hai. |
| "Database is not connected" | `wrangler.toml` me `database_id` sahi hai? |
| Photos nahi dikh rahi | Tools → Copy photos from Shopify |

---

## Developers ke liye

```
public/              static site (HTML/CSS/JS), _redirects, _headers
  admin/             dashboard (single page app)
functions/           Cloudflare Pages Functions: api/products, quote, order, track, contact, admin, img/*, sitemap.xml
lib/                 D1 data layer, pricing, orders, mail (Gmail SMTP via worker-mailer), shiprocket, auth (Web Crypto)
tools/build-pages.mjs  generates public/*.html from one layout
tests/run-tests.mjs  end-to-end tests against `npx wrangler pages dev --binding MAIL_DRY_RUN=1 --binding ADMIN_PASSWORD=localtest123`
wrangler.toml        Pages config + D1 binding
```

- Prices are always recalculated on the server; the browser's total is checked and a changed total is shown before placing.
- Order numbers (RMD1001…) come from an atomic counter in D1; safe for simultaneous orders.
- Tables are created automatically on first request.
- Order emails are sent with `waitUntil`, so the customer sees "Order placed" without waiting for Gmail.
