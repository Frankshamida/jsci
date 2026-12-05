import { NextResponse } from 'next/server';
import { supabaseAdmin as db } from '@/lib/supabase';
import { clientIp, limit, tooManyRequests } from '@/lib/rateLimiter';
import { isUuid, NO_STORE } from '@/lib/watchAccess';
import { CARD_MAX, CARD_MIN, EMAIL_RE } from '@/lib/giving';
import { getStripe, stripeTestMode } from '@/lib/givingStripe';
import { peso, whenLabel } from '@/lib/bookings';
import { BOOKINGS, BOOKING_APP, loadActor } from '@/lib/bookingsServer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const fail = (message, status = 400, extra = {}) => NextResponse.json({ success: false, message, ...extra }, { status, headers: NO_STORE });
const stripeSaid = (error, fallback) => (stripeTestMode() && /^Stripe/.test(String(error?.type || '')) && error?.message
  ? `${fallback} Stripe (test mode) said: ${String(error.message).slice(0, 300)}`
  : fallback);

// POST /api/bookings/stripe/checkout { actorId, bookingId }
// -> { url } Stripe's own page, for the amount the pastor asked. Nothing is
// marked here: lib/bookingsServer settleBookingCheckout does that once Stripe
// says it is paid (the webhook, or /api/bookings/stripe/return).
export async function POST(request) {
  const stripe = getStripe();
  if (!stripe) return fail('Paying by card is not switched on yet. Please pay by GCash or bank QR, or at the church office.', 503);
  try {
    const body = await request.json().catch(() => ({}));
    const byIp = await limit(`bkcard:ip:${clientIp(request)}`, 12, 10 * 60 * 1000, { shared: true });
    if (!byIp.allowed) return tooManyRequests(byIp.retryAfterSec, 'Several card payments were started from here just now. Please wait a few minutes, then try again.');
    const actor = await loadActor(body.actorId);
    if (!actor) return fail('Please sign in again.', 401);
    if (!isUuid(body.bookingId)) return fail('That booking was not found.', 404);
    const { data: b } = await db.from(BOOKINGS).select('*').eq('id', body.bookingId).maybeSingle();
    if (!b || b.requester_id !== actor.id) return fail('That booking was not found.', 404);
    if (b.give_kind !== 'amount' || b.status !== 'awaiting_payment') return fail('There is nothing to pay on this booking.', 409, { settled: true });
    if (b.payment_status === 'paid') return fail('This booking is already paid.', 409, { settled: true });
    if (b.payment_status === 'review') return fail('The office is checking your receipt. Please wait for it.', 409);
    const amount = Number(b.amount) || 0;
    if (amount < CARD_MIN) return fail(`By card, the smallest payment is ${peso(CARD_MIN)}. Please pay another way.`);
    if (amount > CARD_MAX) return fail(`By card, one payment can be up to ${peso(CARD_MAX)}. Please pay another way.`);

    const origin = new URL(request.url).origin;
    const email = String(b.requester_email || actor.email || '').trim().toLowerCase();
    const metadata = { app: BOOKING_APP, booking_id: b.id, ref: b.ref };
    const returnUrl = `${origin}/api/bookings/stripe/return?session_id={CHECKOUT_SESSION_ID}`;
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      ...(EMAIL_RE.test(email) ? { customer_email: email } : {}),
      client_reference_id: b.id,
      line_items: [{
        quantity: 1,
        price_data: {
          currency: 'php',
          unit_amount: Math.round(amount * 100),
          product_data: { name: b.service_name.slice(0, 200), description: `${whenLabel(b.start_at)} · ${b.pastor_name || 'Joyful Sound Church'} · ${b.ref}`.slice(0, 500) },
        },
      }],
      metadata,
      payment_intent_data: { description: `${b.service_name} - ${b.requester_name} (${b.ref})`.slice(0, 1000), metadata },
      expires_at: Math.floor(Date.now() / 1000) + 35 * 60,
      success_url: returnUrl,
      cancel_url: `${origin}/my-bookings?b=${b.id}&card=cancelled`,
    });
    await db.from(BOOKINGS).update({ payment_way: 'card', stripe_session_id: session.id }).eq('id', b.id).neq('payment_status', 'paid');
    return NextResponse.json({ success: true, url: session.url, amount, test: stripeTestMode() }, { headers: NO_STORE });
  } catch (error) {
    console.error('[booking stripe checkout]', error?.type || '', error?.code || '', error?.message);
    if (error?.type === 'StripeAuthenticationError') return fail('Paying by card is not set up right (the Stripe key was refused). Please pay another way for now.', 503);
    return fail(stripeSaid(error, 'The card payment could not be opened. Please try again in a moment.'), 502);
  }
}
