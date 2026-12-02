// The 6-digit password reset code, handled on the server only.
//
// It used to be made with Math.random, kept as plain text in password_resets,
// and sent back to the browser, which emailed it - so anybody who asked for a
// code could read it and take over any account. Now:
//
//   - it is made with crypto.randomInt (unpredictable),
//   - password_resets keeps only a keyed fingerprint of it (HMAC-SHA256 of the
//     email and the code), so a copy of the table reveals no working code,
//   - the server emails it itself, and the browser never sees it.
//
// SERVER ONLY.

import crypto from 'crypto';
import { siteOrigin } from '@/lib/socialCard';
import { emailReady, sendEmail } from '@/lib/mailer';
import { EC, EF, esc, shell } from '@/lib/emailLayout';

// The key for the fingerprint. RESET_CODE_SECRET when set; otherwise the
// service-role key, which only the server holds (the same fallback the other
// server secrets use).
const SECRET = process.env.RESET_CODE_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || 'sanctuaryhub-reset-code';

export const CODE_MINUTES = 10;
export const newResetCode = () => String(crypto.randomInt(100000, 1000000));
export const codeHash = (email, code) => crypto.createHmac('sha256', SECRET)
  .update(`${String(email).trim().toLowerCase()}:${String(code).trim()}`).digest('hex');

/** Does the typed code match the stored fingerprint? Compared in constant time. */
export function codeMatches(stored, email, code) {
  if (!stored || !/^\d{6}$/.test(String(code || '').trim())) return false;
  const a = Buffer.from(String(stored));
  const b = Buffer.from(codeHash(email, code));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function resetEmail(name, email, code) {
  const origin = siteOrigin();
  const body = `
<tr><td style="padding:30px 28px 0;font-family:${EF};">
<span style="display:inline-block;background:${EC.tint};color:${EC.gold};font-size:13px;font-weight:600;line-height:1;padding:7px 12px;border-radius:999px;">Password reset</span>
<h1 style="margin:16px 0 8px;color:${EC.ink};font-size:28px;line-height:1.2;font-weight:700;">Here is your code, ${esc(name)}</h1>
<p style="margin:0;color:${EC.body};font-size:16px;line-height:1.6;">Type it on the reset page to choose a new password for <strong style="color:${EC.ink};">${esc(email)}</strong>.</p>
</td></tr>
<tr><td style="padding:22px 28px 0;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${EC.tint};border:2px dashed ${EC.tintLine};border-radius:14px;">
<tr><td align="center" style="padding:24px 12px;">
<div style="font-family:Consolas,'SF Mono',Menlo,'Courier New',monospace;color:${EC.ink};font-size:38px;font-weight:700;letter-spacing:10px;line-height:1.1;padding-left:10px;">${code}</div>
<div style="font-family:${EF};color:${EC.gold};font-size:14px;font-weight:600;line-height:1.5;margin-top:10px;">Works for ${CODE_MINUTES} minutes</div>
</td></tr>
</table>
</td></tr>
<tr><td style="padding:22px 28px 28px;font-family:${EF};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${EC.grey};border-radius:12px;">
<tr><td style="padding:14px 16px;color:${EC.body};font-size:14px;line-height:1.6;font-family:${EF};"><strong style="color:${EC.ink};">Did not ask for this?</strong> You can ignore this email, and your password stays the same. Our church team will never ask you for this code.</td></tr>
</table>
</td></tr>`;
  return {
    subject: 'Your password reset code',
    html: shell(origin, `Your code is ${code}. It works for ${CODE_MINUTES} minutes.`, body,
      `You are getting this because someone asked to reset the password for ${esc(email)} on the Joyful Sound Church website.`),
    text: `Your password reset code is ${code}. It works for ${CODE_MINUTES} minutes.\n\nDid not ask for this? Ignore this email; your password stays the same.`,
  };
}

// The church's own reset template in EmailJS (the one the browser used to
// fill), for a server where the one-template HTML email is not set up yet.
async function sendWithResetTemplate(to, name, code) {
  const service = process.env.EMAILJS_SERVICE_ID || process.env.NEXT_PUBLIC_EMAILJS_SERVICE_ID;
  const template = process.env.EMAILJS_TEMPLATE_ID || process.env.NEXT_PUBLIC_EMAILJS_TEMPLATE_ID;
  const publicKey = process.env.EMAILJS_PUBLIC_KEY || process.env.NEXT_PUBLIC_EMAILJS_PUBLIC_KEY;
  const privateKey = process.env.EMAILJS_PRIVATE_KEY;
  if (!service || !template || !publicKey || !privateKey) return { sent: false, reason: 'not set up' };
  try {
    const res = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        service_id: service, template_id: template, user_id: publicKey, accessToken: privateKey,
        template_params: { to_email: to, title: 'Password Reset Code', name, email: to, otp: code },
      }),
    });
    return res.ok ? { sent: true } : { sent: false, reason: `EmailJS ${res.status}` };
  } catch (e) {
    return { sent: false, reason: e.message };
  }
}

export const resetEmailReady = () => emailReady() || !!(process.env.EMAILJS_PRIVATE_KEY
  && (process.env.EMAILJS_TEMPLATE_ID || process.env.NEXT_PUBLIC_EMAILJS_TEMPLATE_ID));

/** Email the code from the server. { sent, reason? } - never throws. */
export async function sendResetCode(user, code) {
  const name = String(user.firstname || '').trim() || 'friend';
  if (emailReady()) {
    const { subject, html, text } = resetEmail(name, user.email, code);
    const out = await sendEmail({ to: user.email, subject, html, text });
    if (out.sent) return out;
  }
  return sendWithResetTemplate(user.email, name, code);
}
