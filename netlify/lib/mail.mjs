import nodemailer from 'nodemailer';
import { escapeHtml as e, rupees, istPretty } from './util.mjs';

let transporter = null;

export function mailConfigured() {
  return Boolean(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);
}

function getTransport() {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: { user: process.env.GMAIL_USER, pass: String(process.env.GMAIL_APP_PASSWORD).replace(/\s+/g, '') },
      connectionTimeout: 6000,
      greetingTimeout: 6000,
      socketTimeout: 8000,
    });
  }
  return transporter;
}

export async function sendMail({ to, subject, html, text, replyTo }) {
  if (process.env.MAIL_DRY_RUN === '1') {
    (globalThis.__sentMail ||= []).push({ to, subject, html, text });
    return { ok: true, dryRun: true };
  }
  if (!mailConfigured()) return { ok: false, error: 'Email is not set up (GMAIL_USER / GMAIL_APP_PASSWORD missing)' };
  const from = `"RMD Herbal" <${process.env.GMAIL_USER}>`;
  const send = getTransport().sendMail({ from, to, subject, html, text, replyTo });
  const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error('Email timed out')), 7000));
  try {
    await Promise.race([send, timeout]);
    return { ok: true };
  } catch (err) {
    console.error('Email failed:', err.message);
    return { ok: false, error: err.message };
  }
}

function itemsTable(o, { discreet = false } = {}) {
  const rows = o.items
    .map(
      (i) => `<tr>
        <td style="padding:8px 0;border-bottom:1px solid #eee">${e(discreet ? 'Item' : i.title)}${i.variant && !discreet ? ` <span style="color:#777">(${e(i.variant)})</span>` : ''}</td>
        <td style="padding:8px 0;border-bottom:1px solid #eee;text-align:center">${i.qty}</td>
        <td style="padding:8px 0;border-bottom:1px solid #eee;text-align:right">${rupees(i.lineTotal)}</td></tr>`
    )
    .join('');
  const line = (label, val, bold) =>
    `<tr><td colspan="2" style="padding:4px 0;${bold ? 'font-weight:700' : 'color:#555'}">${label}</td><td style="padding:4px 0;text-align:right;${bold ? 'font-weight:700' : ''}">${val}</td></tr>`;
  return `<table style="width:100%;border-collapse:collapse;font-size:14px">
    <tr><th style="text-align:left;padding:6px 0;border-bottom:2px solid #334fb4">Product</th><th style="padding:6px 0;border-bottom:2px solid #334fb4">Qty</th><th style="text-align:right;padding:6px 0;border-bottom:2px solid #334fb4">Amount</th></tr>
    ${rows}
    ${line('Subtotal', rupees(o.subtotal))}
    ${o.discount ? line(e(o.discountLabel || 'Discount'), '− ' + rupees(o.discount)) : ''}
    ${line('Shipping', o.shipping ? rupees(o.shipping) : 'Free')}
    ${o.codFee ? line('COD fee', rupees(o.codFee)) : ''}
    ${line('Cash to collect', rupees(o.total), true)}
  </table>`;
}

function wrap(inner) {
  return `<div style="background:#f3f0fb;padding:24px 12px;font-family:Arial,Helvetica,sans-serif;color:#121212">
    <div style="max-width:560px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden">
      <div style="background:#7980fc;background-image:radial-gradient(#7980fc 13%,#f7c5cc 88%,#d7ccfa 100%);color:#121212;padding:16px 22px;font-size:18px;font-weight:700;letter-spacing:.5px">RMD Herbal</div>
      <div style="padding:22px">${inner}</div>
    </div></div>`;
}

export function ownerEmail(o, siteUrl) {
  const a = o.address;
  const wa = `https://wa.me/91${o.customer.phone}?text=${encodeURIComponent(
    `Namaste ${o.customer.name}, RMD Herbal se bol rahe hain. Aapka order ${o.id} (₹${o.total}, Cash on Delivery) mila hai. Kya hum ise confirm kar dein?`
  )}`;
  const html = wrap(`
    <h2 style="margin:0 0 6px;font-size:20px">New COD order ${e(o.id)}</h2>
    <p style="margin:0 0 16px;color:#555">${e(istPretty(o.createdAt))} · ${o.firstOrder ? 'First order from this number' : 'Repeat customer'}</p>
    <p style="margin:0 0 4px"><b>${e(o.customer.name)}</b></p>
    <p style="margin:0 0 4px">📞 <a href="tel:+91${o.customer.phone}">${o.customer.phone}</a>${o.customer.altPhone ? ` · Alt: ${o.customer.altPhone}` : ''}</p>
    ${o.customer.email ? `<p style="margin:0 0 4px">✉️ ${e(o.customer.email)}</p>` : ''}
    <p style="margin:8px 0 16px;line-height:1.5">${e(a.line1)}${a.line2 ? ', ' + e(a.line2) : ''}${a.landmark ? '<br>Landmark: ' + e(a.landmark) : ''}<br>${e(a.city)}, ${e(a.state)} – <b>${e(a.pincode)}</b></p>
    ${o.note ? `<p style="background:#fff6d6;padding:10px;border-radius:8px;margin:0 0 16px"><b>Customer note:</b> ${e(o.note)}</p>` : ''}
    ${itemsTable(o)}
    <p style="margin:20px 0 0">
      <a href="${wa}" style="display:inline-block;background:#25d366;color:#fff;text-decoration:none;padding:10px 16px;border-radius:8px;font-weight:700;margin:0 8px 8px 0">WhatsApp customer to confirm</a>
      <a href="${e(siteUrl)}/admin/#order/${e(o.id)}" style="display:inline-block;background:#334fb4;color:#fff;text-decoration:none;padding:10px 16px;border-radius:8px;font-weight:700;margin:0 0 8px">Open in dashboard</a>
    </p>`);
  const text = [
    `New COD order ${o.id} – ${rupees(o.total)}`,
    `${o.customer.name} | ${o.customer.phone}${o.customer.altPhone ? ' | alt ' + o.customer.altPhone : ''}`,
    `${a.line1}, ${a.line2 ? a.line2 + ', ' : ''}${a.city}, ${a.state} - ${a.pincode}`,
    ...o.items.map((i) => `- ${i.title}${i.variant ? ' (' + i.variant + ')' : ''} x${i.qty} = ${rupees(i.lineTotal)}`),
    `Cash to collect: ${rupees(o.total)}`,
    `Dashboard: ${siteUrl}/admin/#order/${o.id}`,
  ].join('\n');
  const city = a.city ? ` (${a.city})` : '';
  return { subject: `🛒 New order ${o.id} – ${rupees(o.total)} – ${o.customer.name}${city}`, html, text };
}

export function customerEmail(o, settings, siteUrl) {
  const html = wrap(`
    <h2 style="margin:0 0 6px;font-size:20px">Thank you, ${e(o.customer.name.split(' ')[0])}!</h2>
    <p style="margin:0 0 16px;color:#444;line-height:1.5">We have received your order <b>${e(o.id)}</b>. Please keep <b>${rupees(o.total)}</b> ready in cash when it is delivered. It will come in a plain parcel with no product name on the outside.</p>
    ${itemsTable(o)}
    <p style="margin:18px 0 6px;color:#444">${e(settings.deliveryText || 'Delivered in 3–7 working days')}. You can check your order any time here:</p>
    <p style="margin:0 0 16px"><a href="${e(siteUrl)}/track?order=${e(o.id)}" style="color:#334fb4;font-weight:700">Track order ${e(o.id)}</a></p>
    <p style="margin:0;color:#777;font-size:13px">Questions? WhatsApp or call ${e(settings.phone)}.</p>`);
  const text = `Thank you! Your RMD Herbal order ${o.id} is placed. Pay ${rupees(o.total)} in cash on delivery. Track: ${siteUrl}/track?order=${o.id}`;
  return { subject: `Your order ${o.id} is placed`, html, text };
}
