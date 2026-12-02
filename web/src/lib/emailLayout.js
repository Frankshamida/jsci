// The email layout from the Email Redesign Kit: the gift email's night-band
// header with the logo, the cream page, the gold pill button and the footer
// that says why the email came. Every email the server writes uses it, so
// they all look like one church.

export const EF = "'Outfit','Segoe UI',Helvetica,Arial,sans-serif";
export const EC = { ink: '#1a1a2e', body: '#4a4a57', muted: '#6b6b76', faint: '#8a8a95', gold: '#926c15', yellow: '#ffc300', paper: '#f6f3ec', line: '#ece6d8', line2: '#f0ebe0', night: '#16161f', tint: '#fdf6df', tintLine: '#f1dc9c', ok: '#1e7b3c', okbg: '#e6f5ea', grey: '#f5f4f7', warn: '#8a5a00', warnbg: '#fff4d6' };
const FILL = '&#847;&zwnj;&nbsp;'.repeat(30);
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const button = (href, label) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto;">
<tr><td align="center" bgcolor="${EC.yellow}" style="background:${EC.yellow};border-radius:999px;">
<a href="${href}" style="display:inline-block;padding:14px 30px;font-family:${EF};font-size:16px;font-weight:700;line-height:1.2;color:${EC.ink};text-decoration:none;border-radius:999px;">${label}</a>
</td></tr>
</table>`;

export const shell = (origin, preheader, body, foot) => `<div style="margin:0;padding:0;background:${EC.paper};">
<div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;mso-hide:all;font-size:1px;line-height:1px;color:${EC.paper};">${esc(preheader)}${FILL}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${EC.paper};">
<tr><td align="center" style="padding:28px 12px 32px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background:#ffffff;border:1px solid ${EC.line};border-radius:16px;font-family:${EF};">
<tr><td style="background:${EC.night};border-radius:15px 15px 0 0;padding:20px 28px;border-bottom:3px solid ${EC.yellow};">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td style="vertical-align:middle;"><img src="${origin}/assets/LOGO.png" width="44" height="44" alt="Joyful Sound Church" style="display:block;border:0;outline:none;"></td>
<td style="vertical-align:middle;padding-left:12px;font-family:${EF};">
<div style="color:#ffffff;font-size:17px;font-weight:700;line-height:1.2;">Joyful Sound Church</div>
<div style="color:${EC.yellow};font-size:12px;font-weight:500;letter-spacing:.06em;line-height:1.5;">International</div>
</td>
</tr></table>
</td></tr>
${body}
<tr><td style="padding:18px 28px 24px;border-top:1px solid ${EC.line2};color:${EC.faint};font-size:12px;line-height:1.6;font-family:${EF};">${foot}</td></tr>
</table>
<p style="margin:16px 0 0;color:${EC.faint};font-size:12px;line-height:1.6;font-family:${EF};">Joyful Sound Church &ndash; International &middot; Cebu City, Philippines<br><a href="${origin}" style="color:${EC.gold};">${esc(origin.replace(/^https?:\/\//, ''))}</a></p>
</td></tr>
</table>
</div>`;

