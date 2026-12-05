import { NextResponse } from 'next/server';
import { GIVING_APP, SESSION_ID_RE, failCheckout, getStripe, refundFromCharge, settleCheckout } from '@/lib/givingStripe';
import { EVENT_APP, settleEventCheckout } from '@/lib/eventStripe';
import { BOOKING_APP, settleBookingCheckout } from '@/lib/bookingsServer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const reply = (body, status = 200) => NextResponse.json(body, { status });

// POST /api/giving/stripe/webhook - Stripe tells us what happened to a card
// gift, to a card payment for an event (lib/eventStripe), or to a card payment
// for a church service booking (lib/bookingsServer), on the same URL. Set it up in Stripe > Developers > Webhooks with this URL and these
// events, then put the endpoint's signing secret in STRIPE_WEBHOOK_SECRET:
//   checkout.session.completed               paid (or, rarely, still going through)
//   checkout.session.async_payment_succeeded the slower kind, paid in the end
//   checkout.session.async_payment_failed    ... or not
//   charge.refunded                          given back from the Stripe Dashboard
// Every message is checked against its signature, on the body exactly as sent.
// Anything else answers 200 so Stripe does not keep retrying it; a failure on
// our side answers 500 so Stripe tries again later.
export async function POST(request) {
  const stripe = getStripe();
  const secret = String(process.env.STRIPE_WEBHOOK_SECRET || '').trim();
  if (!stripe || !secret) return reply({ received: false, message: 'Card giving is not set up here.' }, 503);

  const raw = await request.text();
  let event;
  try {
    event = stripe.webhooks.constructEvent(raw, request.headers.get('stripe-signature') || '', secret);
  } catch {
    return reply({ received: false, message: 'Bad signature.' }, 400);
  }

  try {
    const obj = event.data?.object || {};
    // A checkout this site did not open (another use of the same Stripe
    // account) is none of ours: acknowledged, not looked up.
    const session = SESSION_ID_RE.test(String(obj.id || ''));
    const ours = session && obj.metadata?.app === GIVING_APP;
    const eventPay = session && obj.metadata?.app === EVENT_APP;
    const bookingPay = session && obj.metadata?.app === BOOKING_APP;
    switch (event.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded':
        if (ours) await settleCheckout(obj.id);
        if (eventPay) await settleEventCheckout(obj.id);
        if (bookingPay) await settleBookingCheckout(obj.id);
        break;
      case 'checkout.session.async_payment_failed':
        if (ours) await failCheckout(obj.id);
        break;
      case 'charge.refunded':
        await refundFromCharge(obj);
        break;
      default:
        break;
    }
    return reply({ received: true });
  } catch (error) {
    console.error('[giving stripe webhook]', event.type, error?.message);
    return reply({ received: false }, 500);
  }
}
