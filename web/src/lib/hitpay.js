// HitPay: GCash, Maya (through QR Ph) and QR Ph, on HitPay's own checkout page
// (server only).
//
// One checkout, three uses: a gift (lib/givingHitpay), an event registration
// (lib/eventHitpay) and a church service booking (lib/bookingsHitpay). Each
// opens a HitPay payment request through openCheckout() below. What the payment
// is for is kept HERE, in the hitpay_checkouts table, under a random token of
// our own - not in HitPay's metadata, and not in the query string HitPay adds
// when it sends the payer back (its docs say anyone can make that up).
//
// Nothing is ever marked paid from what a browser says. The webhook
// (/api/hitpay/webhook) and the payer coming back (/api/hitpay/return) both do
// the same thing: find our row, ask HitPay for the payment request with the API
// key (fetchRequest), and settle from HitPay's own answer. Settling is safe to
// repeat: each kind writes its rows once.
//
// Env (server only, never NEXT_PUBLIC_):
//   HITPAY_API_KEY         Settings > API Keys. A sandbox key starts "test_".
//                          Without it, the GCash / Maya / QR Ph choice is hidden.
//   HITPAY_SALT            the salt shown with that API key: signs the
//                          form-encoded webhook (the `hmac` field)
//   HITPAY_WEBHOOK_SALT    optional: the salt of the webhook endpoint made in
//                          Developers > Webhook Endpoints (signs the
//                          Hitpay-Signature header). HITPAY_SALT is tried too.
//   HITPAY_PAYMENT_METHODS optional, comma list. Live default: gcash,qrph_netbank.
//                          Sandbox default: none, so HitPay shows every method
//                          the (Singapore) sandbox has - it has no GCash or QR Ph.
//   HITPAY_CURRENCY        optional, default PHP
//   HITPAY_API_BASE        local tests only: a stand-in for HitPay's API

import crypto from 'node:crypto';
import { supabaseAdmin as db } from '@/lib/supabase';
import { walletBrandsFrom } from '@/lib/payLogos';

export const CHECKOUTS = 'hitpay_checkouts';
export const HITPAY_MIGRATION_NOTE = 'GCash, Maya and QR Ph through HitPay need the database ready first: run supabase/migrations/hitpay_payments.sql in the Supabase SQL editor, then try again.';
// HitPay's least for GCash and QR Ph is ₱1; a little more keeps fees sensible.
export const WALLET_MIN = 20;
export const WALLET_MAX = 999_999;

const apiKey = () => String(process.env.HITPAY_API_KEY || '').trim();
export const hitpayReady = () => apiKey().length >= 20;
export const hitpayTestMode = () => apiKey().startsWith('test_');
export const hitpayCurrency = () => (/^[A-Z]{3}$/.test(String(process.env.HITPAY_CURRENCY || '').trim()) ? process.env.HITPAY_CURRENCY.trim() : 'PHP');
const salts = () => [process.env.HITPAY_WEBHOOK_SALT, process.env.HITPAY_SALT].map((s) => String(s || '').trim()).filter(Boolean);
export const hitpayWebhookReady = () => salts().length > 0;

function apiBase() {
  const custom = String(process.env.HITPAY_API_BASE || '').trim().replace(/\/+$/, '');
  if (custom) return custom;
  return hitpayTestMode() ? 'https://api.sandbox.hit-pay.com' : 'https://api.hit-pay.com';
}

// The methods offered on HitPay's page.
export function hitpayMethods() {
  const set = String(process.env.HITPAY_PAYMENT_METHODS || '').split(',').map((s) => s.trim()).filter((s) => /^[a-z_]{2,40}$/.test(s));
  if (set.length) return set;
  return hitpayTestMode() ? [] : ['gcash', 'qrph_netbank'];
}

// Whether HitPay can work here - never the key itself.
export function walletSetup({ full = false } = {}) {
  // brands: the logos to show for what HitPay's page offers (lib/payLogos).
  const out = { ready: hitpayReady(), test: hitpayTestMode(), min: WALLET_MIN, max: WALLET_MAX, brands: walletBrandsFrom(hitpayMethods()) };
  if (full) {
    out.webhook = hitpayWebhookReady();
    out.methods = hitpayMethods();
    out.currency = hitpayCurrency();
  }
  return out;
}

// What the payer used, in words. HitPay names it in payments[].payment_type.
const METHOD_LABELS = {
  gcash: 'GCash', gcash_qr: 'GCash', qrph_netbank: 'QR Ph', upay_instapay: 'InstaPay', maya: 'Maya', paymaya: 'Maya',
  card: 'Card', card_cybersource: 'Card', grabpay: 'GrabPay', grabpay_direct: 'GrabPay', shopee_pay: 'ShopeePay',
  paynow_online: 'PayNow', billease: 'BillEase',
};
export const walletMethodLabel = (type) => METHOD_LABELS[String(type || '').toLowerCase()] || 'Online payment';
// QR Ph payments cannot be given back through HitPay (its QR Ph page: "Refund
// API Support ✕"); the treasurer returns that money by hand.
export const walletRefundable = (type) => !/^qrph|instapay/i.test(String(type || ''));

export class HitpayError extends Error {
  constructor(message, { status = 0, detail = '' } = {}) {
    super(message);
    this.name = 'HitpayError';
    this.status = status;
    this.detail = detail;
  }
}

async function call(method, path, body = null, { idempotencyKey = '' } = {}) {
  if (!hitpayReady()) throw new HitpayError('HitPay is not set up here.', { status: 503 });
  const headers = {
    'X-BUSINESS-API-KEY': apiKey(),
    'X-Requested-With': 'XMLHttpRequest',
    Accept: 'application/json',
    ...(body ? { 'Content-Type': 'application/json' } : {}),
    ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey.slice(0, 255) } : {}),
  };
  let res;
  try {
    res = await fetch(`${apiBase()}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined, cache: 'no-store', signal: AbortSignal.timeout(20_000) });
  } catch (e) {
    throw new HitpayError('HitPay could not be reached.', { detail: e?.message || '' });
  }
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    // HitPay's reason ("The amount must be between ..."), never the key.
    const reasons = json?.errors && typeof json.errors === 'object' ? Object.values(json.errors).flat().filter(Boolean).join(' ') : '';
    throw new HitpayError(json?.message || `HitPay answered ${res.status}.`, { status: res.status, detail: reasons || json?.message || '' });
  }
  return json || {};
}

// In a sandbox (no real money) HitPay's own reason is shown, so a setup
// problem can be seen without the server's console. Live: never.
export const hitpaySaid = (error, fallback) => (hitpayTestMode() && error instanceof HitpayError && (error.detail || error.message)
  ? `${fallback} HitPay (sandbox) said: ${String(error.detail || error.message).slice(0, 300)}`
  : fallback);

export const isMissingTable = (error) => !!error && (error.code === '42P01' || error.code === 'PGRST205' || error.code === '42703' || error.code === 'PGRST204')
  && /hitpay/i.test(String(error.message || ''));

// Is the table there? -> null, or the note to show.
export async function checkoutsMissing() {
  const { error } = await db.from(CHECKOUTS).select('token').limit(1);
  if (!error) return null;
  if (isMissingTable(error)) return HITPAY_MIGRATION_NOTE;
  throw error;
}

export const newCheckoutToken = () => crypto.randomBytes(18).toString('base64url');
export const TOKEN_RE = /^[A-Za-z0-9_-]{20,40}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const money = (n) => (Math.round(Number(n) * 100) / 100).toFixed(2);

/**
 * Open a HitPay checkout. kind: give | event | booking; target: the gift's
 * receipt token, the registration id, the booking id; payload: everything
 * settling needs later.
 * -> { url, token, requestId }
 */
export async function openCheckout({ kind, target, amount, purpose, email = '', name = '', payload = {}, origin, token = newCheckoutToken() }) {
  const redirect = `${origin}/api/hitpay/return?t=${encodeURIComponent(token)}`;
  // The webhook URL on the request only helps where HitPay can reach it: a
  // public https address. (Registering it in HitPay's dashboard is the main way.)
  const webhook = /^https:\/\//.test(origin) ? `${origin}/api/hitpay/webhook` : '';
  const methods = hitpayMethods();
  const body = {
    amount: money(amount),
    currency: hitpayCurrency(),
    purpose: String(purpose || 'Payment').slice(0, 255),
    reference_number: `${kind}:${token}`,
    redirect_url: redirect,
    ...(webhook ? { webhook } : {}),
    ...(methods.length ? { payment_methods: methods } : {}),
    ...(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? { email } : {}),
    ...(name ? { name: String(name).slice(0, 100) } : {}),
    allow_repeated_payments: false,
    expires_after: '30 mins',
    send_email: false,
    send_sms: false,
  };
  const pr = await call('POST', '/v1/payment-requests', body);
  if (!UUID_RE.test(String(pr.id || '')) || !/^https?:\/\//.test(String(pr.url || ''))) throw new HitpayError('HitPay did not send back a payment page.', { detail: 'No id or url in the answer.' });
  const { error } = await db.from(CHECKOUTS).insert({
    token, request_id: pr.id, kind, target: String(target), amount: Number(money(amount)), currency: body.currency,
    payload, status: 'open', test: hitpayTestMode(),
  });
  if (error) {
    // Nobody can pay a request we cannot settle: close it at HitPay again.
    await call('DELETE', `/v1/payment-requests/${pr.id}`).catch(() => {});
    throw error;
  }
  return { url: pr.url, token, requestId: pr.id };
}

export const fetchRequest = (requestId) => call('GET', `/v1/payment-requests/${encodeURIComponent(requestId)}`);

const SUCCEEDED = ['succeeded', 'succeeded_manually'];
/**
 * What HitPay's payment request says, in our words.
 * -> { state: paid | processing | open | expired | failed, payment?: { id, amount, type, label, email, name } }
 */
export function readRequest(pr) {
  const payments = Array.isArray(pr?.payments) ? pr.payments : [];
  const done = payments.find((p) => SUCCEEDED.includes(String(p.status || '').toLowerCase()));
  if (done || String(pr?.status) === 'completed') {
    const p = done || payments[0] || {};
    if (!done && p.status && !SUCCEEDED.includes(String(p.status).toLowerCase())) return { state: 'processing' };
    return {
      state: 'paid',
      payment: {
        id: String(p.id || ''),
        amount: Number(p.amount ?? pr.amount) || 0,
        type: String(p.payment_type || ''),
        label: walletMethodLabel(p.payment_type),
        email: String(p.buyer_email || pr.email || ''),
        name: String(p.buyer_name || pr.name || ''),
      },
    };
  }
  const status = String(pr?.status || 'pending');
  if (status === 'expired') return { state: 'expired' };
  if (['failed', 'canceled', 'inactive'].includes(status)) return { state: 'failed' };
  if (payments.some((p) => ['pending', 'requires_customer_action'].includes(String(p.status || '').toLowerCase()))) return { state: 'processing' };
  return { state: 'open' };
}

export async function checkoutByToken(token) {
  if (!TOKEN_RE.test(String(token || ''))) return null;
  const { data, error } = await db.from(CHECKOUTS).select('*').eq('token', token).maybeSingle();
  if (error) throw error;
  return data || null;
}

export async function checkoutByRequest(requestId) {
  if (!UUID_RE.test(String(requestId || ''))) return null;
  const { data, error } = await db.from(CHECKOUTS).select('*').eq('request_id', requestId).maybeSingle();
  if (error) throw error;
  return data || null;
}

// The newest checkout for one thing (a gift's receipt token, a booking id).
export async function checkoutByTarget(kind, target) {
  if (!target) return null;
  const { data, error } = await db.from(CHECKOUTS).select('*').eq('kind', kind).eq('target', String(target))
    .order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (error) {
    if (isMissingTable(error)) return null;
    throw error;
  }
  return data || null;
}

// Keep our row in step with HitPay (for the record; the kinds own the money rows).
export async function markCheckout(row, state, payment = null) {
  if (!row || row.status === state) return;
  const patch = { status: state, updated_at: new Date().toISOString() };
  if (payment?.id) Object.assign(patch, { payment_id: payment.id, payment_type: payment.type || null });
  if (state === 'paid') patch.settled_at = new Date().toISOString();
  await db.from(CHECKOUTS).update(patch).eq('token', row.token).neq('status', 'paid');
}

/** Give money back through HitPay. amount in pesos. -> { ok, message? } */
export async function refundPayment(paymentId, amount, key) {
  if (!UUID_RE.test(String(paymentId || ''))) return { ok: false, message: 'That payment has no HitPay record to refund.' };
  try {
    await call('POST', '/v1/refund', { payment_id: paymentId, amount: Number(money(amount)) }, { idempotencyKey: key });
    return { ok: true };
  } catch (e) {
    if (/already|fully refunded/i.test(String(e?.detail || e?.message || ''))) return { ok: true };
    console.error('[hitpay] refund', e?.status, e?.detail || e?.message);
    return { ok: false, message: e?.detail ? `HitPay said: ${String(e.detail).slice(0, 200)}` : 'HitPay did not take the refund. Try again, or refund it in the HitPay dashboard.' };
  }
}

/* ---------------------------------------------------------------- webhooks */

const sameHex = (a, b) => {
  const x = Buffer.from(String(a || ''), 'utf8');
  const y = Buffer.from(String(b || ''), 'utf8');
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
};
const hmac = (salt, text) => crypto.createHmac('sha256', salt).update(text, 'utf8').digest('hex');

/**
 * Is this webhook really from HitPay? Two kinds exist:
 *  - JSON with a Hitpay-Signature header: HMAC-SHA256 of the body exactly as
 *    sent, keyed by the endpoint's salt, in hex.
 *  - form-encoded with an `hmac` field (a request's own `webhook`): every other
 *    field, sorted by name, written as name+value one after another, HMAC-SHA256
 *    with the API key's salt, in hex.
 * -> { ok, fields }  fields: the parsed body
 */
export function verifyWebhook(raw, headers) {
  const keys = salts();
  const signature = headers.get('hitpay-signature');
  const type = String(headers.get('content-type') || '');
  if (signature) {
    let fields = {};
    try { fields = JSON.parse(raw); } catch { return { ok: false, fields: {} }; }
    return { ok: keys.some((salt) => sameHex(hmac(salt, raw), signature.trim().toLowerCase())), fields };
  }
  if (/x-www-form-urlencoded/.test(type) || /(^|&)hmac=/.test(raw)) {
    const params = new URLSearchParams(raw);
    const fields = Object.fromEntries(params.entries());
    const given = String(fields.hmac || '').toLowerCase();
    const source = Object.keys(fields).filter((k) => k !== 'hmac').sort().map((k) => `${k}${fields[k]}`).join('');
    return { ok: keys.some((salt) => sameHex(hmac(salt, source), given)), fields };
  }
  return { ok: false, fields: {} };
}

// The payment request ids a webhook might be about, best guess first: a
// payment request event carries its own id, a charge names its request.
export function requestIdsOf(fields) {
  const candidates = [fields?.payment_request_id, fields?.payment_request?.id, fields?.data?.payment_request_id, fields?.id, fields?.data?.id];
  return [...new Set(candidates.map((v) => String(v || '')).filter((v) => UUID_RE.test(v)))].slice(0, 3);
}
