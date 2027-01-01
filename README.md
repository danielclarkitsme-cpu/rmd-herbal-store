# RMD Herbal – Netlify Website (Setup Guide)

Ye aapki nayi website hai: **store + COD checkout + backend + admin dashboard**, sab Netlify par, **bina monthly fee** ke.

- Customer order karega → order **dashboard me save** hoga → aapko **Gmail par email** aayega.
- Dashboard: `rmdherbal.org.in/admin` (password se login)
- Order data **Netlify Blobs** me rehta hai (Netlify ka apna database, koi alag account nahi chahiye).

---

## ⚠️ Sabse pehle: Shopify abhi band mat karein

Nayi site chalu hone aur photos copy hone tak Shopify chalne dijiye. Pehle ye backup le lijiye:

1. Shopify Admin → **Orders** → Export → CSV
2. Shopify Admin → **Customers** → Export → CSV
3. Shopify Admin → **Products** → Export → CSV

---

## Step 1 – GitHub par code daalein (10 minute)

1. [github.com](https://github.com) par account banayein (free).
2. Upar **+** → **New repository** → Name: `rmd-herbal-store` → **Private** chunein → **Create repository**.
3. **uploading an existing file** link par click karein.
4. ZIP ko apne computer par **extract** karein. Andar ke **saare files aur folders** (`public`, `netlify`, `tools`, `tests`, `package.json`, `netlify.toml`, `README.md`) GitHub page par drag karke daalein.
   - ZIP file khud upload **mat** karein, uske andar ka saman upload karein.
   - `package.json` sabse upar (root) me dikhna chahiye.
5. Neeche **Commit changes** dabayein.

## Step 2 – Netlify par website banayein (5 minute)

1. [netlify.com](https://netlify.com) → **Sign up with GitHub**.
2. **Add new project** → **Import an existing project** → **GitHub** → `rmd-herbal-store` chunein.
3. Settings apne aap aa jayengi (file `netlify.toml` se). Sirf **Deploy** dabayein.
4. 1–2 minute me aapko ek link milega, jaise `rmd-herbal-xyz.netlify.app`.

> ❌ **"Drag and drop" wala deploy use mat karein.** Usme backend (orders, email, dashboard) theek se set nahi hota. Hamesha GitHub wala tareeka use karein – har GitHub change par Netlify apne aap nayi site bana deta hai.

## Step 3 – Password aur Email set karein (zaroori)

Netlify → aapki site → **Project configuration** → **Environment variables** → **Add a variable**:

| Name | Value | Zaroori? |
|---|---|---|
| `ADMIN_PASSWORD` | Dashboard ka password (kam se kam 12 letter, jaise `Rmd@Orders2027!`) | ✅ Haan |
| `GMAIL_USER` | `furqanmalik5600@gmail.com` | ✅ Haan |
| `GMAIL_APP_PASSWORD` | Gmail ka 16-letter **App Password** (neeche dekhein) | ✅ Haan |
| `SHIPROCKET_EMAIL` | Shiprocket API user ka email | Optional |
| `SHIPROCKET_PASSWORD` | Shiprocket API user ka password | Optional |

**Gmail App Password kaise banayein:**
1. [myaccount.google.com](https://myaccount.google.com) → **Security**
2. **2-Step Verification** ON karein (agar off hai)
3. Search box me **App passwords** likhein → naam `RMD Website` → **Create**
4. Jo 16 letter ka code aaye, use `GMAIL_APP_PASSWORD` me daal dein. (Ye aapka normal Gmail password nahi hai.)

Variables daalne ke baad: **Deploys** → **Trigger deploy** → **Deploy project**. (Naye variables sirf naye deploy ke baad kaam karte hain.)

## Step 4 – Test karein

1. `aapki-site.netlify.app/admin` kholein → password daalein.
2. **Tools** → **Send a test email** → Gmail check karein (Spam folder bhi dekhein; agar wahan ho to "Not spam" kar dein).
3. Apne phone se website par ek **test order** daalein.
4. Check karein: email aaya? Dashboard me order dikha?
5. Test order kholein → **Delete order**.

## Step 5 – Photos Shopify se copy karein (Shopify band karne se PEHLE)

Dashboard → **Tools** → **Copy photos from Shopify** → kuch second me saari photos Netlify par aa jayengi.

## Step 6 – Settings bhar dein

Dashboard → **Settings**:
- **Your pickup / return address** – label aur invoice par chhapega
- Phone, WhatsApp, email check kar lein
- Delivery charge / COD charge (abhi dono ₹0 = free)
- First order discount (abhi 20% ON)

Dashboard → **Products**: har product ka description apne hisaab se theek kar lein (material, size, use). Maine short aur simple likhe hain.

## Step 7 – Apna domain rmdherbal.org.in jodein

1. Netlify → **Domain management** → **Add a domain** → `rmdherbal.org.in`
2. Netlify jo DNS records dikhaye, wahi apne domain provider (GoDaddy/Hostinger/jahan se liya) me daalein. Aam taur par:
   - `A` record, Host `@` → `75.2.60.5`
   - `CNAME` record, Host `www` → `aapki-site.netlify.app`
   - Shopify wale purane `A` / `CNAME` records hata dein.
3. Agar domain **Shopify se kharida** tha: Shopify Admin → Settings → Domains → domain → DNS settings me ye records badlein (ya domain transfer karein).
4. DNS update hone me 1–24 ghante lag sakte hain. HTTPS (🔒) Netlify apne aap laga deta hai.
5. Nayi site domain par theek chalne lage, photos copy ho jayein → **tab** Shopify plan band karein.

## Step 8 – Contact form (optional)

Netlify → **Forms** → **Enable form detection** → ek baar **Trigger deploy** karein → Forms → **Form notifications** → Email par `furqanmalik5600@gmail.com` daalein.

---

## Roz ka kaam (order aane ke baad)

1. 📧 Gmail par **"New order RMD1001"** email aayega (naam, number, address, products, amount).
2. Email me **"WhatsApp customer to confirm"** button → customer ko confirm message jayega.
3. Dashboard → order kholein → **Mark confirmed**.
4. Shipping ke 2 tareeke:
   - **Send to Shiprocket** button (agar Shiprocket variables daale hain) → order Shiprocket me ban jayega, wahan courier chunein aur label print karein.
   - Ya **Orders → Download Excel (CSV)** → Shiprocket me upload karein.
5. AWB number aaye to order me **Courier + AWB** bharein → **Save tracking** (status apne aap **Shipped** ho jayega) → **WhatsApp: shipped + tracking** button se customer ko bhej dein.
6. Delivery hone par **Delivered**, wapas aaye to **RTO / Returned**.

**Phone par dashboard:** Chrome me `rmdherbal.org.in/admin` kholein → menu → **Add to Home screen**. App ki tarah khulega. Dashboard khula ho to naye order par **awaaz** aati hai ("Turn on order alerts" dabayein).

**Fake COD orders rokne ke liye (pehle se ON):**
- Ek number se din me 3 se zyada order nahi
- Ek internet network se ghante me 8 se zyada order nahi
- Galat number (10 digit nahi) / galat pincode accept nahi
- Kisi number ko **Block** kar sakte hain (order page ya Customers page se)
- Jis pincode par delivery nahi karte, Settings me daal dein
- Customer ke double-tap se do order nahi bante

**Discreet packaging:** Label, CSV aur Shiprocket me product ka naam **"Personal Care Product"** jata hai (Settings me badal sakte hain).

---

## Netlify free plan – dhyan rakhein

- Free plan me **har mahine 300 credits** milte hain. Khatam hone par mahine ke baaki din site **band ho sakti hai**.
- Har **deploy = 15 credits**. Isliye GitHub par bar-bar changes mat daalein. Products, price, stock, photos, coupons, settings **dashboard se badlein** – usme deploy nahi hota, credits nahi katte.
- Mera andaza: photos copy hone ke baad lagbhag **15,000–20,000 page views / mahina** free me chal jayenge.
- Usage dekhne ke liye: Netlify → **Usage & billing**. Agar 80% se upar jaye aur ads chal rahe hon, to Personal plan ($9/mahina) lein.

## Backup (har hafte)

Dashboard → **Tools** → **Download backup** → file Google Drive me rakh lein. Isme saare orders, customers, products, settings hain.

---

## Purani Shopify site se kya badla

- "Only ₹449" galat text hataya (₹999 aur ₹1,999 wale products par bhi aa raha tha)
- "MY STORE" ki jagah brand ka sahi naam
- Links theek kiye: `/products/torch`, `/products/penis-ring`, `/products/dildo-for-women` (purane link apne aap naye par chale jate hain)
- "Pennis" → "Penis" spelling, "Dildo for Girls" → "Dildo for Women"
- Categories banayi: Silicone condoms, Massagers & toys, Rings & more
- Shipping policy me kapdon wali copy ("your style", "outfits") thi, nayi sahi policy likhi
- ⚠️ "Maximum safety / complete protection" wali lines hata di. Silicone condom (sleeve) pregnancy aur infection se nahi bachata. Har silicone condom page par ek saaf note hai. Isse customer ki safety bhi hai aur legal / Meta ads problem se bhi bachav hai.

**Aap ek baar zaroor padh lein (maine likha hai, aapki business policy ke hisaab se badal sakte hain):**
- `public/policies/refund-policy.html` – 30 din return (unused + original packing), damage par 48 ghante me photo, refund UPI/bank me 7 working days
- `public/policies/shipping-policy.html`, `privacy-policy.html`, `terms-of-service.html`
- Home page par founder wali line aur About page ka text

Policy badalni ho to `tools/build-pages.mjs` me text badlein aur `npm run build:pages` chalayein (ya mujhe bata dein, main badal dunga).

---

## Problem aaye to

| Problem | Kya karein |
|---|---|
| Dashboard: "Admin password is not set" | `ADMIN_PASSWORD` variable daalein (12+ letter) → Trigger deploy |
| Email nahi aa raha | Tools → Send a test email. Error aaye to App Password dobara banayein. Spam folder check karein. Order phir bhi dashboard me save rehta hai. |
| "Shiprocket login failed" | Shiprocket → Settings → API → naya API user banayein (email main login se alag ho) |
| "Shiprocket said: pickup location…" | Settings → "Shiprocket pickup location name" bilkul waisa likhein jaisa Shiprocket me hai |
| Photos nahi dikh rahi | Tools → Copy photos from Shopify (Shopify band hone se pehle) |
| Price badla par site par purana dikh raha | 1–2 minute rukiye, page refresh karein |
| Site band ho gayi | Netlify → Usage & billing → credits check karein |

---

## Developers ke liye (technical)

```
public/                 static site (HTML/CSS/JS, no build step)
  admin/                dashboard (single page app)
  assets/js/site.js     storefront logic (cart, checkout, pixel)
netlify/functions/      API: products, quote, order, track, admin, img, sitemap
netlify/lib/            db (Netlify Blobs), pricing, orders, mail (Gmail SMTP), shiprocket, auth
tools/build-pages.mjs   generates public/*.html from one layout
tools/dev-server.mjs    local preview with in-memory DB: node tools/dev-server.mjs
tests/run-tests.mjs     end-to-end backend tests: npm test
```

- Prices are always recalculated on the server; the browser's total is checked (`expectedTotal`) and a changed total is shown before placing.
- Order numbers are sequential (RMD1001…) using conditional writes, safe for simultaneous orders.
- `/api/products` is cached on Netlify's CDN and purged when products/settings change.
- Photos in Blobs are served from `/img/*` with 1-year cache; a `-sm` copy is used for cards.
