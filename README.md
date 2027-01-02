# RMD Herbal – Cloudflare Website (Setup Guide)

Ye aapki website hai: **store + COD checkout + backend + admin dashboard**, sab **Cloudflare Pages** par, **bina monthly fee** ke.

- Live link: **https://rmdherbal.org.in** (backup link: https://rmd-herbal.pages.dev)
- Dashboard: **https://rmdherbal.org.in/admin** (password se login)
- Customer order karega → order **database (Cloudflare D1)** me save hoga → aapko **Gmail par email** aayega.
- Website ke pages aur photos ke liye Cloudflare me **koi credit ya bandwidth limit nahi** hai. Deploy bhi free hai.

---

## Abhi kya ho chuka hai ✅

| Kaam | Status |
|---|---|
| Cloudflare database `rmd-herbal-db` (Asia Pacific) | ✅ Ban gaya, website se juda hai |
| Cloudflare Pages project `rmd-herbal` (GitHub `rmd-herbal-store`, branch `main`) | ✅ Live |
| 10 products, prices, 20% first-order discount, coupons, pages, redirects | ✅ Live site par check kiye |
| Netlify ki auto-builds | ✅ Band (ab Netlify ke credits kharch nahi honge) |
| Domain `rmdherbal.org.in` | ✅ Nayi site par live (2 Jan 2027). `www` aur `http` apne aap `https://rmdherbal.org.in` par jaate hain |
| Admin password, Gmail email alerts, photos copy | ✅ Ho gaya (2 Jan 2027) |

---

## Setup ke steps (ab sab ho chuke hain, sirf test order aur Shopify band karna baaki)

### 1. Do password daaliye (zaroori)
Cloudflare Dashboard → **Workers & Pages → rmd-herbal → Settings → Variables and secrets → + Add** (Type: **Secret**):

| Name | Value |
|---|---|
| `ADMIN_PASSWORD` | Dashboard ka naya password (kam se kam 8 akshar, 12+ behtar) |
| `GMAIL_APP_PASSWORD` | Gmail ka 16-akshar App Password, bina space ([yahan banaiye](https://myaccount.google.com/apppasswords) – furqanmalik5600@gmail.com se login karke) |
| `SHIPROCKET_EMAIL` / `SHIPROCKET_PASSWORD` | Optional – Shiprocket API user |

`GMAIL_USER` (furqanmalik5600@gmail.com) pehle se set hai.
Save ke baad: **Deployments → sabse upar wala → ⋯ → Retry deployment** (ya Claude ko bol dijiye).

> Password kabhi chat me ya kisi ko message me na bhejein.

### 2. Test
1. `rmd-herbal.pages.dev/admin` → login
2. **Tools → Send a test email** → Gmail check karein (Spam folder bhi)
3. Phone se ek test order → email + dashboard check → dashboard se test order delete

### 3. Photos Shopify se copy (Shopify band karne se PEHLE)
Dashboard → **Tools → Copy photos from Shopify**. Abhi photos Shopify ke server se aa rahi hain – Shopify band hone par wo hat sakti hain.

### 4. Domain rmdherbal.org.in jodiye
Domain abhi **GoDaddy** par hai aur Shopify ki taraf point karta hai.

**Step A – GoDaddy me nameserver badliye** ✅ *Ho gaya (1 Jan 2027). Neeche sirf jaankari ke liye hai.*
1. GoDaddy → **My Products → rmdherbal.org.in → DNS → Nameservers → Change Nameservers**
2. **"I'll use my own nameservers"** chuniye, purane hata kar ye 2 daaliye:
   - `bethany.ns.cloudflare.com`
   - `theo.ns.cloudflare.com`
3. Save. Agar GoDaddy **DNSSEC** on bataye, to pehle use off kijiye.
4. 1–24 ghante me Cloudflare email karega ki domain **Active** ho gaya.

**Step B – Nayi site ko domain par laiye** ✅ *Ho gaya (2 Jan 2027).*
Cloudflare → **Workers & Pages → rmd-herbal → Custom domains → Set up a custom domain** → `rmdherbal.org.in`, phir `www.rmdherbal.org.in`. (Ya Claude ko bolein "domain jod do".) Cloudflare purani Shopify wali entries apne aap badal dega. HTTPS apne aap.

**Step C – Shopify:** domain hatne ke baad Shopify se Orders/Customers/Products CSV export karke store band kar sakte hain.

---

## Cloudflare free plan – kya limit hai

| Cheez | Free limit | Aapke liye matlab |
|---|---|---|
| Pages, CSS, JS (static) | Unlimited | Kitne bhi visitors |
| Backend calls (products, order, dashboard, photos) | 1,00,000 / din | Roz lagbhag 8,000+ naye visitors tak aaram se |
| Database | 50 lakh reads, 1 lakh writes / din, 5 GB | Bahut zyada |
| Deploy (badlav) | 500 / mahina | Free |

Limit roz subah 5:30 baje (India time) reset hoti hai. Agar kabhi roz 8,000 se zyada naye visitors aane lagein, to Cloudflare **Workers Paid** ($5/mahina) le sakte hain.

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
tools/build-pages.mjs  generates public/*.html from one layout (Cloudflare build command: npm run build:pages)
tests/run-tests.mjs  end-to-end tests against `npx wrangler@4 pages dev --binding MAIL_DRY_RUN=1 --binding ADMIN_PASSWORD=localtest123`
wrangler.toml        Pages config + D1 binding (rmd-herbal-db)
```

- Cloudflare account: Pages project `rmd-herbal`, D1 `rmd-herbal-db` (`a024321f-d741-478e-9366-e88a013a3657`), zone `rmdherbal.org.in`.
- Prices are always recalculated on the server; the browser's total is checked and a changed total is shown before placing.
- Order numbers (RMD1001…) come from an atomic counter in D1; safe for simultaneous orders.
- Tables are created automatically on first request.
- Order emails are sent with `waitUntil`, so the customer sees "Order placed" without waiting for Gmail.
