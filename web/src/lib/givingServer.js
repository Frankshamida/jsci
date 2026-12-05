// Giving, on the server: the two tables (supabase/migrations/giving.sql), who
// may manage them, the campaigns and accounts shown to givers, a gift as its
// giver may see it, and the "your gift is confirmed" email.

import crypto from 'crypto';
import { revalidatePath } from 'next/cache';
import { supabaseAdmin } from '@/lib/supabase';
import { getUserRoles } from '@/lib/permissions';
import { cached, cacheInvalidate } from '@/lib/serverCache';
import { slugify } from '@/lib/serviceVideos';
import { CHURCH_FULL_NAME, PLATFORM_NAME, PLATFORM_TAGLINE, brandFor } from '@/lib/branding';
import { giftReceipt, receiptBrand, receiptClosing } from '@/lib/receiptKit';
import { readBranding } from '@/lib/brandingServer';
import { absoluteUrl, siteOrigin } from '@/lib/socialCard';
import { sendEmail } from '@/lib/mailer';
import {
  campaignOpen, jarPath, peso, receiptPath, verseFor,
} from '@/lib/giving';

export const CAMPAIGNS = 'giving_campaigns';
export const GIFTS = 'giving_gifts';
export const GIVING_ROLES = ['Admin', 'Super Admin'];
export const GIVING_MIGRATION_NOTE = 'Giving needs its database tables: run supabase/migrations/giving.sql in the Supabase SQL editor, then try again.';

export const IMAGES_MIGRATION_NOTE = 'Photos need the updated table: run supabase/migrations/giving.sql again in the Supabase SQL editor (it is safe to run twice), then try again.';
export const MAX_IMAGES = 8;

// The tables are not there yet (the migration has not been run).
export const givingTablesMissing = (error) => {
  if (!error) return false;
  const text = `${error.code || ''} ${error.message || ''}`;
  return error.code === '42P01' || error.code === 'PGRST205' || (/giving_(gifts|campaigns)/.test(text) && /does not exist|schema cache|not find/i.test(text));
};

// An Admin or a Super Admin, as the main role or an additional one.
export async function givingAdmin(actorId) {
  if (!actorId) return { error: 'Not signed in.', status: 401 };
  const { data: user } = await supabaseAdmin
    .from('users').select('id, role, additional_roles, firstname, lastname, is_active')
    .eq('id', String(actorId)).maybeSingle();
  if (!user || user.is_active === false || !getUserRoles(user).some((r) => GIVING_ROLES.includes(r))) {
    return { error: 'Access denied. Only an Admin or Super Admin can manage giving.', status: 403 };
  }
  return { user, name: [user.firstname, user.lastname].filter(Boolean).join(' ') };
}

// ---- Numbers a gift is known by ----
// The secret in a giver's links: 24 characters, never guessed.
export const newToken = () => crypto.randomBytes(18).toString('base64url');
// What the giver and the treasurer quote: G-261126-7KQ4 (no 0/O or 1/I).
const RECEIPT_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function newReceiptNo(at = new Date()) {
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: '2-digit', month: '2-digit', day: '2-digit' }).format(at).replace(/-/g, '');
  const bytes = crypto.randomBytes(4);
  const tail = [...bytes].map((b) => RECEIPT_CHARS[b % RECEIPT_CHARS.length]).join('');
  return `G-${ymd}-${tail}`;
}

// ---- Text from a form ----
export const plain = (v, max) => String(v ?? '').replace(/<[^>]*>/g, '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
export const note = (v, max) => String(v ?? '').replace(/<[^>]*>/g, '').replace(/[<>]/g, '').replace(/\r\n?/g, '\n')
  .split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
export const cleanEmail = (v) => String(v || '').trim().toLowerCase().slice(0, 200);
export const realDate = (s) => {
  const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] && +m[1] >= 2000 && +m[1] <= 2100;
};

// "jo***@gmail.com": enough for the giver to recognise, on a receipt that may be passed around.
export function maskEmail(email) {
  const [user, domain] = String(email || '').split('@');
  if (!user || !domain) return '';
  return `${user.slice(0, Math.min(2, user.length))}${'*'.repeat(Math.max(1, Math.min(4, user.length - 2)))}@${domain}`;
}

// The photos column is not there yet (giving.sql not run again since it came).
export const noImagesColumn = (error) => !!error && (error.code === '42703' || error.code === 'PGRST204') && /images/.test(String(error.message || ''));

// A drive's photos: the images column, or, before it existed, its one picture.
export const campaignImages = (c) => {
  const list = Array.isArray(c?.images) ? c.images.filter(Boolean) : [];
  return list.length ? list.slice(0, MAX_IMAGES) : c?.image_url ? [c.image_url] : [];
};

// ---- Campaigns (the donation drives) ----
const RESERVED = new Set(['my', 'receipt', 'manage', 'new', 'admin']);
export async function allocateCampaignSlug(title, exceptId = null) {
  const s = slugify(title);
  const base = (s === 'service' && !/service/i.test(String(title))) || RESERVED.has(s) ? `${s === 'service' ? 'giving' : s}-appeal` : s;
  const { data } = await supabaseAdmin.from(CAMPAIGNS).select('id, slug').like('slug', `${base}%`);
  const taken = new Set((data || []).filter((r) => r.id !== exceptId).map((r) => r.slug));
  if (!taken.has(base)) return base;
  for (let n = 2; n < 500; n += 1) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
  return `${base}-${Date.now().toString(36)}`;
}

// What each campaign has raised: confirmed gifts only.
export async function campaignTotals(ids = null) {
  let q = supabaseAdmin.from(GIFTS).select('campaign_id, amount').eq('status', 'successful').not('campaign_id', 'is', null);
  if (ids) q = q.in('campaign_id', ids);
  const { data, error } = await q;
  if (error) throw error;
  const totals = {};
  (data || []).forEach((g) => {
    const t = (totals[g.campaign_id] ||= { raised: 0, gifts: 0 });
    t.raised += Number(g.amount) || 0;
    t.gifts += 1;
  });
  return totals;
}

export const publicCampaign = (c, totals = {}) => ({
  id: c.id,
  slug: c.slug,
  title: c.title,
  summary: c.summary || '',
  story: c.story || '',
  images: campaignImages(c),
  image_url: campaignImages(c)[0] || null,
  goal_amount: c.goal_amount != null ? Number(c.goal_amount) : null,
  ends_on: c.ends_on || null,
  is_featured: c.is_featured !== false,
  is_published: c.is_published !== false,
  raised: Math.round((totals[c.id]?.raised || 0) * 100) / 100,
  gifts: totals[c.id]?.gifts || 0,
});

// Every published campaign - ended ones too, so their pages keep working -
// newest first, featured first.
async function loadPublishedCampaigns() {
  const { data, error } = await supabaseAdmin.from(CAMPAIGNS).select('*').eq('is_published', true).order('created_at', { ascending: false });
  if (error) throw error;
  const totals = await campaignTotals((data || []).map((c) => c.id));
  return (data || []).map((c) => publicCampaign(c, totals))
    .sort((a, b) => Number(b.is_featured) - Number(a.is_featured));
}
const CAMPAIGNS_KEY = 'giving:campaigns';
export const publishedCampaigns = () => cached(CAMPAIGNS_KEY, 30_000, loadPublishedCampaigns);
// Still taking gifts.
export const openCampaigns = async () => (await publishedCampaigns()).filter(campaignOpen);
// Shown beside the News, in the Community Hub and on the home page.
export const featuredCampaigns = async () => (await openCampaigns()).filter((c) => c.is_featured);

// Never throws: a page without its campaigns still lets people give.
export async function safely(fn, fallback) {
  try { return await fn(); } catch { return fallback; }
}

// ---- Where to send it: the church's accounts in Mode of Payment ----
// Bank and online channels only - cash is given in person, and card has the
// Give window's own lane (lib/givingStripe), so neither is listed here.
async function loadMethods() {
  const { data, error } = await supabaseAdmin
    .from('payment_methods')
    .select('id, category, name, account_number, account_name, logo_url, qr_url, logo_color, notes, sort_order, created_at')
    .eq('is_active', true)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data || []).filter((m) => !['cash', 'card', 'hitpay'].includes(m.category)).map(({ sort_order: _s, created_at: _c, ...m }) => m);
}
const METHODS_KEY = 'giving:methods';

// { [methodId]: { logo_url, logo_color } } for the channels some gifts went
// through, switched off or not: My giving shows each gift's own logo.
export async function methodLogos(ids) {
  const want = [...new Set((ids || []).filter(Boolean).map(String))];
  if (!want.length) return {};
  const { data, error } = await supabaseAdmin.from('payment_methods').select('id, logo_url, logo_color').in('id', want);
  if (error) return {};
  return Object.fromEntries((data || []).map((m) => [String(m.id), { logo_url: m.logo_url || null, logo_color: m.logo_color || null }]));
}
export const givingMethods = () => cached(METHODS_KEY, 60_000, loadMethods);

// One drive's jar as it is this moment - not cached - for the giver who has
// just opened the "your donation is confirmed" link.
export async function campaignNow(id) {
  if (!id) return null;
  const { data } = await supabaseAdmin.from(CAMPAIGNS).select('id, slug, title, goal_amount, is_published').eq('id', id).maybeSingle();
  if (!data) return null;
  const t = (await campaignTotals([id]))[id] || { raised: 0, gifts: 0 };
  return {
    slug: data.slug,
    title: data.title,
    goal_amount: data.goal_amount != null ? Number(data.goal_amount) : null,
    raised: Math.round(t.raised * 100) / 100,
    gifts: t.gifts,
    is_published: data.is_published !== false,
  };
}

// After a change: the donation pages at once; the News pages too when a drive
// changed (they show the featured one). Each server keeps its own short
// cache, so other places catch up within half a minute.
export function forgetGiving({ news = false } = {}) {
  cacheInvalidate(CAMPAIGNS_KEY);
  cacheInvalidate(METHODS_KEY);
  try {
    revalidatePath('/donation', 'layout');
    if (news) revalidatePath('/news', 'layout');
  } catch { /* outside a request */ }
}

// ---- A gift, as its giver may see it (the receipt, My giving, the jar) ----
export function giftView(g, { fullEmail = false } = {}) {
  return {
    receipt_no: g.receipt_no,
    token: g.token,
    amount: Number(g.amount) || 0,
    fund: g.fund,
    campaign_title: g.campaign_title || null,
    method_name: g.method_name,
    method_category: g.method_category || null,
    card_last4: g.card_last4 || null,
    reference_no: g.reference_no || null,
    status: g.status,
    status_note: g.status_note || null,
    given_at: g.given_at,
    confirmed_at: g.confirmed_at || null,
    refunded_at: g.refunded_at || null,
    donor_name: g.is_anonymous ? null : g.donor_name || null,
    is_anonymous: !!g.is_anonymous,
    donor_email: fullEmail ? g.donor_email || null : maskEmail(g.donor_email),
    has_account: !!g.user_id,
  };
}

export async function giftByToken(token) {
  if (!token || !/^[A-Za-z0-9_-]{16,64}$/.test(String(token))) return null;
  const { data, error } = await supabaseAdmin.from(GIFTS).select('*').eq('token', String(token)).maybeSingle();
  if (error) throw error;
  return data || null;
}

// ---- "Your gift is confirmed" ----
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export async function confirmedEmail(gift) {
  const brand = brandFor(await safely(readBranding, null));
  const rb = receiptBrand(brand);
  const origin = siteOrigin();
  // A donation's button goes back to its drive, where the giver's hearts drop
  // into the jar; a tithe or an offering's to its receipt.
  const drive = gift.campaign_id ? await safely(() => campaignNow(gift.campaign_id), null) : null;
  const jarUrl = drive?.is_published ? `${origin}${jarPath(drive.slug, gift.token)}` : null;
  const receiptUrl = `${origin}${receiptPath(gift.token)}`;
  // The QR is a linked picture: mail apps do not show images written into the email.
  const qrUrl = `${origin}/api/giving/receipt-qr/${encodeURIComponent(gift.token)}`;
  const logo = absoluteUrl('/assets/LOGO.png', origin);
  const first = String(gift.is_anonymous ? '' : gift.donor_name || '').trim().split(/\s+/)[0];
  const verse = verseFor(gift.receipt_no);
  // The receipt itself, worded as the receipt page words it (lib/receiptKit).
  const r = giftReceipt(giftView(gift, { fullEmail: true }));
  const closing = receiptClosing({ noun: 'gift', no: r.no, via: rb.via });
  const isDonation = gift.fund === 'Donation';
  const noun = isDonation ? 'donation' : 'gift';
  const subject = `Your ${noun} of ${peso(gift.amount)} is confirmed. Thank you!`;
  const button = jarUrl
    ? { href: jarUrl, label: 'See your gift fill the jar' }
    : { href: receiptUrl, label: 'View it online' };
  const OK = ['#E7F4EC', '#1E6A3A', '#2E8B57', '#9CCFAE'];
  const tone = {
    ok: OK,
    wait: ['#FFF3D1', '#7A5200', '#D49A00', '#EFD27A'],
    fail: ['#FCE8E6', '#9B2C1F', '#C8412F', '#F0B4AC'],
    gone: ['#EEEEF2', '#4A4A58', '#8A8A99', '#D3D3DC'],
  }[r.tone] || OK;
  // Email-safe throughout (design canvas, board "EmailReceipt"): tables, the
  // fonts every mail app has, and a border on the pill and the button so they
  // still show when the email is printed without its colours.
  const SANS = "'Segoe UI','Helvetica Neue',Helvetica,Arial,sans-serif";
  const MONO = "Consolas,Menlo,'Courier New',monospace";
  const platform = rb.mode === 'platform';
  const rowsHtml = r.rows.map((row) => `<tr>
<td valign="top" style="padding:9px 12px 9px 0;border-top:1px solid #EFE7D6;font-family:${SANS};font-size:13px;color:#6B6B7B;white-space:nowrap;">${esc(row.label)}</td>
<td valign="top" align="right" style="padding:9px 0;border-top:1px solid #EFE7D6;font-family:${row.mono ? MONO : SANS};font-size:${row.mono ? '13px' : '14px'};font-weight:${row.mono ? '400' : '600'};color:#1a1a2e;word-break:break-word;">${esc(row.value)}</td>
</tr>`).join('');
  // Only the message, no <html>/<body>: the EmailJS template places it
  // (as {{{html}}}) inside its own page, whichever editor it was saved in.
  const html = `<div style="margin:0;padding:0;background:#F6F3EC;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F6F3EC;font-family:${SANS};">
<tr><td align="center" style="padding:28px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#FFFFFF;border:1px solid #E6DCC6;border-radius:16px;">
<tr><td align="center" style="padding:28px 28px 0;">
<img src="${esc(logo)}" width="40" height="40" alt="${esc(rb.logoAlt)}" style="display:block;border:0;margin:0 auto;">
<div style="margin-top:6px;font-family:${SANS};font-size:${platform ? '20px' : '17px'};font-weight:${platform ? '800' : '700'};line-height:1.15;color:#1a1a2e;">${esc(rb.name)}</div>
<div style="margin-top:4px;font-family:${SANS};font-size:9px;font-weight:700;letter-spacing:${platform ? '0.24em' : '0.3em'};text-transform:uppercase;color:#926C15;">${esc(rb.sub)}</div>
<div style="margin-top:4px;font-family:${SANS};font-size:12px;color:#6B6B7B;">${esc(rb.line)}</div>
</td></tr>
<tr><td style="padding:14px 28px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td style="border-top:1px solid #E6D6AE;font-size:0;line-height:0;">&nbsp;</td>
<td width="24" align="center" style="font-size:9px;line-height:1;color:#926C15;">&#9670;</td>
<td style="border-top:1px solid #E6D6AE;font-size:0;line-height:0;">&nbsp;</td>
</tr></table>
</td></tr>
<tr><td align="center" style="padding:0 28px;">
<h1 style="margin:0;font-family:${SANS};font-size:24px;line-height:1.25;font-weight:700;color:#1a1a2e;">Thank you${first ? `, ${esc(first)}` : ''}!</h1>
<p style="margin:4px 0 0;font-family:${SANS};font-size:14.5px;line-height:1.5;color:#3A3A4A;">Your ${noun} is confirmed. This email is your receipt.</p>
</td></tr>
<tr><td style="padding:18px 28px 0;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #E6DCC6;border-radius:12px;">
<tr><td style="padding:18px 22px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td style="font-family:${SANS};font-size:11px;font-weight:700;letter-spacing:0.16em;text-transform:uppercase;color:#926C15;">${esc(r.kind)}</td>
<td align="right" style="font-family:${MONO};font-size:13px;color:#1a1a2e;white-space:nowrap;">No. ${esc(r.no)}</td>
</tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:14px 0 12px;">
<div style="font-family:${SANS};font-size:38px;line-height:1.15;font-weight:600;color:#1a1a2e;">${esc(r.amount)}</div>
<div style="margin-top:4px;font-family:${SANS};font-size:15px;color:#3A3A4A;">${esc(r.purpose)}</div>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:10px auto 0;"><tr>
<td style="padding:4px 12px 4px 10px;border:1px solid ${tone[3]};border-radius:999px;background:${tone[0]};font-family:${SANS};font-size:12.5px;font-weight:700;color:${tone[1]};"><span style="font-size:9px;color:${tone[2]};">&#9679;</span>&nbsp;&nbsp;${esc(r.status)}</td>
</tr></table>
</td></tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rowsHtml}</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:4px;border-top:1px dashed #E2D2A6;"><tr>
<td valign="bottom" style="padding:14px 14px 0 0;font-family:${SANS};font-size:12px;line-height:1.5;color:#5C5C6C;">${esc(closing)}</td>
<td width="120" align="center" valign="bottom" style="padding-top:14px;">
<a href="${esc(receiptUrl)}" style="text-decoration:none;"><img src="${esc(qrUrl)}" width="120" height="120" alt="QR code that opens this receipt online" style="display:block;width:120px;height:120px;border:1px solid #E6DCC6;border-radius:10px;padding:8px;box-sizing:border-box;background:#FFFFFF;"></a>
<div style="margin-top:4px;font-family:${SANS};font-size:11px;font-weight:600;color:#5C5C6C;">Scan to check it</div>
</td>
</tr></table>
</td></tr>
</table>
</td></tr>
<tr><td align="center" style="padding:18px 28px 0;">
<a href="${esc(button.href)}" style="display:inline-block;padding:12px 26px;border:1px solid #D9A400;border-radius:999px;background:#FFC300;color:#1a1a2e;text-decoration:none;font-family:${SANS};font-size:14.5px;font-weight:700;">${esc(button.label)}</a>
${jarUrl ? `<div style="margin-top:10px;font-family:${SANS};font-size:13.5px;"><a href="${esc(receiptUrl)}" style="color:#926C15;">View your receipt online</a></div>` : ''}
</td></tr>
<tr><td align="center" style="padding:18px 28px 24px;">
<div style="padding-top:14px;border-top:1px solid #F0E9DA;">
<div style="max-width:460px;margin:0 auto;font-family:${SANS};font-size:13.5px;line-height:1.55;font-style:italic;color:#3A3A4A;">&ldquo;${esc(verse.text)}&rdquo;</div>
<div style="margin-top:6px;font-family:${SANS};font-size:12px;font-weight:700;letter-spacing:0.06em;color:#926C15;">${esc(verse.ref)}</div>
</div>
</td></tr>
</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;">
<tr><td align="center" style="padding:16px 12px 0;font-family:${SANS};font-size:12px;line-height:1.55;color:#6B6B7B;">
You are getting this because a gift was sent to ${esc(CHURCH_FULL_NAME)} with this email address.<br>
${platform ? `Sent by ${esc(PLATFORM_NAME)} · ${esc(PLATFORM_TAGLINE)}, for ${esc(CHURCH_FULL_NAME)} · Cebu City, Philippines` : `${esc(CHURCH_FULL_NAME)} · Cebu City, Philippines`}
</td></tr>
</table>
</td></tr>
</table>
</div>`;
  const text = [
    `Thank you${first ? `, ${first}` : ''}!`,
    `Your ${noun} is confirmed. This email is your receipt.`,
    '',
    `${r.kind} · No. ${r.no}`,
    `${r.amount} · ${r.purpose} · ${r.status}`,
    ...r.rows.map((row) => `${row.label}: ${row.value}`),
    '',
    closing,
    '',
    jarUrl ? `See your gift fill the jar: ${jarUrl}` : null,
    `Your receipt: ${receiptUrl}`,
    '',
    `"${verse.text}" - ${verse.ref}`,
  ].filter((l) => l !== null).join('\n');
  return { subject, html, text, fromName: rb.from };
}

// Sends it and notes when. { sent, reason? }
export async function sendConfirmedEmail(gift) {
  if (!gift?.donor_email) return { sent: false, reason: 'This gift has no email address.' };
  const mail = await confirmedEmail(gift);
  const result = await sendEmail({ to: gift.donor_email, ...mail });
  if (result.sent) {
    await supabaseAdmin.from(GIFTS).update({ email_sent_at: new Date().toISOString() }).eq('id', gift.id);
  }
  return result;
}

// What the login page keeps in the browser for a signed-in account.
export const sessionUser = (u) => ({
  id: u.id,
  memberId: u.member_id,
  firstname: u.firstname,
  lastname: u.lastname,
  email: u.email,
  birthdate: u.birthdate || null,
  life_verse: u.life_verse || null,
  ministry: u.ministry || null,
  sub_role: u.sub_role || null,
  role: u.role || 'Guest',
  additional_roles: u.additional_roles || [],
  default_dashboard: u.default_dashboard || null,
  status: u.status,
  isActive: u.is_active !== false,
  isGoogleUser: !!u.google_id,
  hasPassword: u.password !== 'GOOGLE_AUTH',
  profile_picture: u.profile_picture || null,
  allowed_event_types: u.allowed_event_types || [],
});

export async function logGiving(actor, action, resourceId, details) {
  try {
    await supabaseAdmin.from('audit_logs').insert({
      user_id: actor?.user?.id || null,
      user_name: actor?.name || 'System',
      action,
      resource: 'giving',
      resource_id: resourceId ? String(resourceId) : null,
      details: details || null,
    });
  } catch { /* non-fatal */ }
}
