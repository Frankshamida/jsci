// Paying for an event by card, through Stripe (server only).
//
// It rides on the same Stripe account and keys as card giving
// (lib/givingStripe): STRIPE_SECRET_KEY, NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY and
// the one webhook, /api/giving/stripe/webhook, which hands event checkouts on
// to settleEventCheckout() here.
//
// The registration is saved first, as always, waiting for payment. The payer
// then opens a Checkout Session for what that booking owes
// (/api/events/stripe/checkout); its metadata names the rows. Once Stripe says
// it is paid - the webhook or the payer coming back through
// /api/events/stripe/return, whichever is first - the rows become Paid
// (payment_verified) on their own: Stripe is the proof, so there is no receipt
// to upload and nobody has to check one. The pass email follows, once.
//
// A card channel is a payment_methods row of category 'card' that the event
// ticked, like Cash or GCash; without it the event does not take card.

import { supabaseAdmin as supabase } from '@/lib/supabase';
import { isUuid } from '@/lib/watchAccess';
import { CARD_MAX, CARD_MIN, peso } from '@/lib/giving';
import { getStripe, methodName, paymentOf, stripePublishableKey, stripeReady, stripeTestMode } from '@/lib/givingStripe';
import { emailPasses } from '@/lib/eventPassServer';

export const EVENT_APP = 'sanctuaryhub-event';

// What a booking may still be paid by card from: nothing paid yet, whether
// they had meant to pay online or in cash.
export const CARD_PAYABLE = ['pending_payment', 'pending_cash'];

// Whether card payment can work here - never the keys themselves.
export function cardSetup({ full = false } = {}) {
  const out = { ready: stripeReady(), test: stripeTestMode(), inWindow: !!stripePublishableKey(), min: CARD_MIN, max: CARD_MAX };
  if (full) out.webhook = !!String(process.env.STRIPE_WEBHOOK_SECRET || '').trim();
  return out;
}

// Where the payer goes back to afterwards: one of our own pages, or nowhere.
export const safeBack = (v) => {
  const s = String(v || '');
  return s.startsWith('/') && !s.startsWith('//') && !s.includes('\\') && s.length < 300 ? s : null;
};

// The event's card channel, if it ticked one that is switched on.
export async function eventCardChannel(event) {
  const ids = Array.isArray(event?.payment_method_ids) ? event.payment_method_ids.filter(isUuid) : [];
  if (!ids.length) return null;
  const { data } = await supabase.from('payment_methods').select('id, name, category, is_active').in('id', ids);
  return (data || []).find((m) => m.category === 'card' && m.is_active !== false) || null;
}

// Was this registration paid by card? (The payment intent is its reference.)
const PI_RE = /^pi_[A-Za-z0-9_]+$/;
const intentOf = (reg) => (PI_RE.test(String(reg?.stripe_payment_intent || '')) ? reg.stripe_payment_intent : String(reg?.payment_reference || ''));
export const paidByCard = (reg) => !!reg && PI_RE.test(intentOf(reg));

const columnsMissing = (error) => !!error && (error.code === '42703' || error.code === 'PGRST204') && /stripe|card_last4/i.test(String(error.message || ''));

async function logAudit(action, resourceId, details) {
  try {
    await supabase.from('audit_logs').insert({
      user_id: null, user_name: 'Stripe', action, resource: 'event_registration',
      resource_id: resourceId ? String(resourceId) : null, details: details || null,
    });
  } catch { /* non-fatal */ }
}

// The rows a checkout is paying for, as they stand now.
async function rowsOf(md) {
  const ids = String(md.registration_ids || '').split(',').filter(isUuid);
  let q = supabase.from('event_registrations').select('*').is('deleted_at', null);
  if (ids.length) q = q.in('id', ids);
  else if (md.group_ref && isUuid(md.event_id)) q = q.eq('event_id', md.event_id).eq('group_ref', md.group_ref);
  else q = q.eq('id', md.registration_id);
  const { data, error } = await q;
  if (error) throw error;
  return data || [];
}

// Make the registrations say what Stripe says about this Checkout Session.
// -> { state, back, token, registrationId, rows? }
//    state: paid | processing | open | expired | refunded | not-ours | off
// Safe to call again and again: the rows are marked once, emailed once.
export async function settleEventCheckout(sessionId) {
  const stripe = getStripe();
  if (!stripe) return { state: 'off' };
  const session = await stripe.checkout.sessions.retrieve(sessionId, { expand: ['payment_intent.latest_charge'] });
  const md = session.metadata || {};
  if (md.app !== EVENT_APP || !isUuid(md.registration_id)) return { state: 'not-ours' };
  const base = { back: safeBack(md.back), token: md.pass_token || null, registrationId: md.registration_id };
  if (session.status !== 'complete') return { ...base, state: session.status || 'open' };
  if (!(session.payment_status === 'paid' || session.payment_status === 'no_payment_required')) return { ...base, state: 'processing' };

  const { piId, last4, brand } = paymentOf(session);
  const rows = await rowsOf(md);
  if (piId && rows.length && rows.every((r) => intentOf(r) === piId)) return { ...base, state: 'paid', rows };
  const due = rows.filter((r) => CARD_PAYABLE.includes(r.status));

  // Paid some other way, or cancelled, while the card form was open: the card
  // money goes straight back rather than sitting on a booking that is settled.
  if (!due.length) {
    if (piId && !rows.some((r) => intentOf(r) === piId)) {
      try {
        await stripe.refunds.create({ payment_intent: piId }, { idempotencyKey: `evt-dup-${piId}` });
        await logAudit('event_card_refund', md.registration_id, `Card payment ${piId} (${peso((Number(session.amount_total) || 0) / 100)}) given back: the booking was already settled or cancelled`);
      } catch (e) {
        if (e?.code !== 'charge_already_refunded') console.error('[event stripe] duplicate refund', e?.code, e?.message);
      }
      return { ...base, state: 'refunded', rows };
    }
    return { ...base, state: 'paid', rows };
  }

  const now = new Date().toISOString();
  const patch = {
    status: 'payment_verified',
    payment_method: md.method_name || 'Card',
    payment_reference: piId,
    payment_proof_url: null,
    verified_at: now,
    verified_by: null,
  };
  const extra = { stripe_session_id: session.id, stripe_payment_intent: piId, card_last4: last4 };
  const write = (fields) => supabase.from('event_registrations').update(fields)
    .in('id', due.map((r) => r.id)).in('status', CARD_PAYABLE).select('*');
  let { data, error } = await write({ ...patch, ...extra });
  // Before event_card_payments.sql is run: the reference still carries the
  // payment, so everything else (refunds included) still works.
  if (columnsMissing(error)) ({ data, error } = await write(patch));
  if (error) throw error;
  const marked = data || [];

  if (marked.length) {
    const total = peso((Number(session.amount_total) || 0) / 100);
    const card = `${methodName(brand)}${last4 ? ` ending ${last4}` : ''}`;
    await logAudit('event_card_paid', marked[0].id, `${marked.length === 1 ? marked[0].attendee_name : `${marked.length} attendees`} paid ${total} by ${card} through Stripe (${piId})`);
    if (marked.some((r) => r.attendee_email)) await emailPasses(marked, 'verified');
  }
  return { ...base, state: 'paid', rows: marked.length ? marked : rows };
}

// The money back through Stripe when a card-paid registration is refunded.
// `amount` in pesos (all of it when left out). -> { ok, skipped?, message? }
export async function refundEventCard(reg, amount = null) {
  if (!paidByCard(reg)) return { ok: true, skipped: true };
  const stripe = getStripe();
  if (!stripe) return { ok: false, message: 'Card payment is switched off here, so the refund cannot reach Stripe. Refund it in the Stripe Dashboard.' };
  const centavos = Math.round(Number(amount) * 100);
  try {
    await stripe.refunds.create(
      { payment_intent: intentOf(reg), ...(centavos > 0 ? { amount: centavos } : {}) },
      { idempotencyKey: `evt-refund-${reg.id}-${centavos || 'all'}` },
    );
    return { ok: true };
  } catch (e) {
    if (e?.code === 'charge_already_refunded') return { ok: true };
    console.error('[event stripe] refund', e?.type, e?.code, e?.message);
    return { ok: false, message: e?.message ? `Stripe said: ${e.message}` : 'Stripe did not take the refund. Try again, or refund it in the Stripe Dashboard.' };
  }
}
