// Giving by card, through Stripe Checkout (server only).
//
// The giver picks "Card" in the Give window; /api/giving/stripe/checkout opens
// a Checkout Session on Stripe's own page with everything about the gift in
// its metadata. Nothing is written here until Stripe says it is paid: the
// webhook (/api/giving/stripe/webhook) or the giver coming back to the receipt
// page calls settleCheckout(), whichever is first, and the gift is written once
// (the unique stripe_session_id), already confirmed, and the thank-you email
// goes out. So an unfinished checkout leaves nothing for the treasurer.
//
// Env (server only, never NEXT_PUBLIC_):
//   STRIPE_SECRET_KEY      sk_test_... (a sandbox) or sk_live_...; without it
//                          the card choice is simply not shown
//   STRIPE_WEBHOOK_SECRET  whsec_... of the endpoint in Stripe > Developers >
//                          Webhooks (or the one `stripe listen` prints)
//   NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY  pk_test_... / pk_live_... (not secret):
//                          with it, the card fields open inside the Give window
//                          (Stripe's own fields, ui_mode "elements"); without
//                          it, the giver pays on Stripe's page instead
//   STRIPE_API_BASE        local tests only: a stand-in for api.stripe.com

import Stripe from 'stripe';
import { supabaseAdmin } from '@/lib/supabase';
import { isUuid } from '@/lib/watchAccess';
import { peso } from '@/lib/giving';
import { GIFTS, cleanEmail, forgetGiving, logGiving, newReceiptNo, sendConfirmedEmail } from '@/lib/givingServer';

// Marks the sessions this site made, so other uses of the same Stripe account
// are left alone by the webhook.
export const GIVING_APP = 'sanctuaryhub-giving';
export const STRIPE_MIGRATION_NOTE = 'Card giving needs two more columns: run supabase/migrations/giving_stripe.sql in the Supabase SQL editor, then try again.';
export const stripeColumnsMissing = (error) => !!error && (error.code === '42703' || error.code === 'PGRST204') && /stripe/i.test(String(error.message || ''));
export const SESSION_ID_RE = /^cs_(test|live)_[A-Za-z0-9]{10,200}$/;

const secretKey = () => String(process.env.STRIPE_SECRET_KEY || '').trim();
export const stripeReady = () => /^(sk|rk)_(test|live)_/.test(secretKey());
export const stripeTestMode = () => /^(sk|rk)_test_/.test(secretKey());

// The publishable key, when it is set and of the same kind (test or live) as
// the secret one: then the card fields can open inside the Give window.
export function stripePublishableKey() {
  const pk = String(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || '').trim();
  if (!stripeReady() || !/^pk_(test|live)_[A-Za-z0-9]+$/.test(pk)) return null;
  return pk.startsWith('pk_test_') === stripeTestMode() ? pk : null;
}

let client = null;
let clientKey = '';
export function getStripe() {
  const key = secretKey();
  if (!stripeReady()) return null;
  if (!client || clientKey !== key) {
    const options = { maxNetworkRetries: 2, timeout: 20_000, appInfo: { name: 'SanctuaryHub Giving' } };
    const base = process.env.STRIPE_API_BASE;
    if (base) {
      const u = new URL(base);
      Object.assign(options, { host: u.hostname, port: u.port || (u.protocol === 'https:' ? 443 : 80), protocol: u.protocol.replace(':', '') });
    }
    client = new Stripe(key, options);
    clientKey = key;
  }
  return client;
}

const BRANDS = { visa: 'Visa', mastercard: 'Mastercard', amex: 'American Express', jcb: 'JCB', discover: 'Discover', diners: 'Diners Club', unionpay: 'UnionPay' };
export const methodName = (brand) => (BRANDS[brand] ? `${BRANDS[brand]} card` : 'Card');

// The payment, and the card's brand and last 4 digits, from a session read
// with expand: ['payment_intent.latest_charge'].
export function paymentOf(session) {
  const pi = session.payment_intent;
  const piId = typeof pi === 'string' ? pi : pi?.id || null;
  const charge = pi && typeof pi === 'object' && typeof pi.latest_charge === 'object' ? pi.latest_charge : null;
  const card = charge?.payment_method_details?.card || null;
  return { piId, last4: /^\d{4}$/.test(String(card?.last4 || '')) ? card.last4 : null, brand: card?.brand || null };
}

async function giftBySession(sessionId) {
  const { data, error } = await supabaseAdmin.from(GIFTS).select('*').eq('stripe_session_id', sessionId).maybeSingle();
  if (error) throw error;
  return data || null;
}

// Make the gift say what Stripe says about this Checkout Session.
// -> { gift, state }  state: paid | processing | open | expired | not-ours | off
// Safe to call again and again: the gift is written once, emailed once.
export async function settleCheckout(sessionId, { token = null } = {}) {
  const stripe = getStripe();
  if (!stripe) return { gift: null, state: 'off' };
  const session = await stripe.checkout.sessions.retrieve(sessionId, { expand: ['payment_intent.latest_charge'] });
  const md = session.metadata || {};
  if (md.app !== GIVING_APP || !md.token || (token && md.token !== token)) return { gift: null, state: 'not-ours' };
  if (session.status !== 'complete') return { gift: await giftBySession(session.id), state: session.status || 'open' };

  // "unpaid" on a complete session: a slower payment method still going through.
  const paid = session.payment_status === 'paid' || session.payment_status === 'no_payment_required';
  const { piId, last4, brand } = paymentOf(session);
  const now = new Date().toISOString();
  const paidPatch = paid ? { status: 'successful', confirmed_at: now, confirmed_by_name: 'Stripe (card)', status_note: null } : {};
  const payment = { stripe_payment_intent: piId, card_last4: last4, method_name: methodName(brand), method_category: 'card', reference_no: piId };

  let gift = await giftBySession(session.id);
  let fresh = false;
  if (!gift) {
    const row = {
      token: md.token,
      stripe_session_id: session.id,
      user_id: isUuid(md.user_id) ? md.user_id : null,
      donor_name: md.donor_name || null,
      donor_email: cleanEmail(md.donor_email || session.customer_details?.email) || null,
      is_anonymous: md.anonymous === '1',
      amount: Math.round(Number(session.amount_total) || 0) / 100,
      fund: md.fund || 'Offering',
      campaign_id: isUuid(md.campaign_id) ? md.campaign_id : null,
      campaign_title: md.campaign_title || null,
      method_id: null,
      message: md.message || null,
      source: 'online',
      given_at: now,
      status: 'pending',
      ...payment,
      ...paidPatch,
    };
    // A receipt number is random; on the rare clash, another one. A clash on
    // the session itself means the webhook and the return page met: keep theirs.
    for (let i = 0; i < 4 && !gift; i += 1) {
      const { data, error } = await supabaseAdmin.from(GIFTS).insert({ ...row, receipt_no: newReceiptNo() }).select('*').single();
      if (!error) { gift = data; fresh = paid; break; }
      if (error.code !== '23505') throw error;
      gift = await giftBySession(session.id);
    }
    if (!gift) throw new Error('The card gift could not be saved.');
  } else if (paid && gift.status === 'pending') {
    const { data, error } = await supabaseAdmin.from(GIFTS).update({ ...payment, ...paidPatch, updated_at: now })
      .eq('id', gift.id).eq('status', 'pending').select('*');
    if (error) throw error;
    if (data?.length) { gift = data[0]; fresh = true; }
  }

  if (fresh) {
    forgetGiving();
    await logGiving({ name: 'Stripe' }, 'giving_gift_card_paid', gift.id, `Card payment ${gift.receipt_no} (${peso(gift.amount)}) paid through Stripe`);
    if (gift.donor_email) {
      try { await sendConfirmedEmail(gift); } catch (e) { console.error('[giving stripe] email', e.message); }
    }
  }
  return { gift, state: paid ? 'paid' : 'processing' };
}

// A slower payment method that did not go through in the end.
export async function failCheckout(sessionId) {
  const settled = await settleCheckout(sessionId);
  if (!settled.gift || settled.gift.status !== 'pending') return settled;
  const { data, error } = await supabaseAdmin.from(GIFTS)
    .update({ status: 'failed', status_note: 'The payment did not go through.', updated_at: new Date().toISOString() })
    .eq('id', settled.gift.id).eq('status', 'pending').select('*');
  if (error) throw error;
  if (data?.length) forgetGiving();
  return { gift: data?.[0] || settled.gift, state: 'failed' };
}

// charge.refunded: given back from the Stripe Dashboard (or by the treasurer's
// Refund, which asks Stripe first). All of it: the gift is refunded; part of
// it: a note says how much.
export async function refundFromCharge(charge) {
  const piId = typeof charge?.payment_intent === 'string' ? charge.payment_intent : charge?.payment_intent?.id;
  if (!piId) return null;
  const { data: gift, error } = await supabaseAdmin.from(GIFTS).select('*').eq('stripe_payment_intent', piId).maybeSingle();
  if (error) throw error;
  if (!gift) return null;
  const now = new Date().toISOString();
  const whole = !!charge.refunded || Number(charge.amount_refunded) >= Number(charge.amount);
  let patch;
  if (whole) {
    if (gift.status === 'refunded') return gift;
    patch = { status: 'refunded', refunded_at: now, status_note: gift.status_note || 'Refunded through Stripe.' };
  } else {
    patch = { status_note: `${peso(Number(charge.amount_refunded) / 100)} of it was given back through Stripe.` };
  }
  const { data, error: upError } = await supabaseAdmin.from(GIFTS).update({ ...patch, updated_at: now }).eq('id', gift.id).select('*').single();
  if (upError) throw upError;
  forgetGiving();
  await logGiving({ name: 'Stripe' }, 'giving_gift_refund', gift.id, whole ? `${gift.receipt_no} refunded through Stripe` : `${gift.receipt_no}: part refunded through Stripe`);
  return data;
}

// The treasurer's Refund on a card gift: the money goes back through Stripe
// first, so "Refunded" is never only a label. -> { ok, message? }
export async function refundCardGift(gift) {
  if (!gift?.stripe_payment_intent) return { ok: true, skipped: true };
  const stripe = getStripe();
  if (!stripe) return { ok: false, message: 'Card giving is switched off here, so the refund cannot reach Stripe. Refund it in the Stripe Dashboard.' };
  try {
    await stripe.refunds.create({ payment_intent: gift.stripe_payment_intent }, { idempotencyKey: `refund-${gift.id}` });
    return { ok: true };
  } catch (e) {
    if (e?.code === 'charge_already_refunded') return { ok: true };
    console.error('[giving stripe] refund', e?.type, e?.code, e?.message);
    return { ok: false, message: e?.message ? `Stripe said: ${e.message}` : 'Stripe did not take the refund. Try again, or refund it in the Stripe Dashboard.' };
  }
}
