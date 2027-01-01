// Contact form on /pages/contact: saves the message and emails it to you.
import { getSettings } from '../../lib/catalog.mjs';
import { sendMail } from '../../lib/mail.mjs';
import { updateJSON, incr } from '../../lib/db.mjs';
import { handle, json, readBody, fail, clean, normPhone, clientIp, escapeHtml as e } from '../../lib/util.mjs';

export const onRequestPost = handle(async (req, context) => {
  const body = await readBody(req, 10_000);
  if (body['bot-field'] || body.website) return json({ ok: true });
  const msg = {
    at: new Date().toISOString(),
    name: clean(body.name, 80),
    phone: normPhone(body.phone),
    order: clean(body.order, 20),
    message: String(body.message ?? '').slice(0, 1500).trim(),
  };
  if (msg.name.length < 2 || !msg.message) return fail('Please write your name and message.', 400);
  const ip = clientIp(req);
  const n = await incr(`rl/contact/${ip}/${Math.floor(Date.now() / 3_600_000)}`, 2 * 3_600_000);
  if (n > 5) return fail('Too many messages. Please WhatsApp us instead.', 429);
  await updateJSON('messages', (list) => [msg, ...list].slice(0, 300), []);
  const settings = await getSettings();
  const to = settings.notifyEmail || settings.email;
  if (to) {
    const job = sendMail({
      to,
      subject: `Website message from ${msg.name}${msg.order ? ' (order ' + msg.order + ')' : ''}`,
      html: `<p><b>${e(msg.name)}</b> · ${e(msg.phone)}${msg.order ? ' · Order ' + e(msg.order) : ''}</p><p style="white-space:pre-line">${e(msg.message)}</p>`,
      text: `${msg.name} | ${msg.phone} | ${msg.order}\n\n${msg.message}`,
    });
    if (context.waitUntil) context.waitUntil(job);
    else await job;
  }
  return json({ ok: true });
});
