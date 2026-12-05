import { NextResponse } from 'next/server';
import { supabaseAdmin as supabase } from '@/lib/supabase';
import { clientIp, limit, tooManyRequests } from '@/lib/rateLimiter';
import { isUuid, NO_STORE } from '@/lib/watchAccess';
import { CARD_MAX, CARD_MIN, EMAIL_RE, peso } from '@/lib/giving';
import { getStripe, stripePublishableKey, stripeTestMode } from '@/lib/givingStripe';
import { bookingOf } from '@/lib/eventPassServer';
import { CARD_PAYABLE, EVENT_APP, eventCardChannel, safeBack } from '@/lib/eventStripe';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const fail = (message, status = 400, extra = {}) => NextResponse.json({ success: false, message, ...extra }, { status, headers: NO_STORE });
// In test mode (no real money) Stripe's own reason is shown, so a setup
// problem can be seen without the server's console. Live: never.
const stripeSaid = (error, fallback) => (stripeTestMode() && /^Stripe/.test(String(error?.type || '')) && error?.message
  ? `${fallback} Stripe (test mode) said: ${String(error.message).slice(0, 300)}`
  : fallback);

// Whose booking this is: the pass token (which only the registrant has), or
// the account that holds the slot or booked the group.
function mayPay(reg, { passToken, userId }) {
  if (passToken && reg.pass_token && String(passToken) === String(reg.pass_token)) return true;
  if (!userId || !isUuid(userId)) return false;
  return String(reg.user_id || '') === String(userId) || String(reg.registered_by_user_id || '') === String(userId);
}

// POST /api/events/stripe/checkout
//   { registrationId, passToken?, userId?, inWindow?, back? }
// -> in the window (publishable key set, inWindow): { clientSecret, sessionId, publishableKey, amount, test }
// -> otherwise: { url } - Stripe's own page.
// Pays everything the booking still owes: the registration, or the whole
// group when it is one. Nothing is marked yet: lib/eventStripe
// settleEventCheckout does that once Stripe says it is paid.
export async function POST(request) {
  const stripe = getStripe();
  if (!stripe) return fail('Paying by card is not switched on yet. Please choose another way to pay.', 503);
  try {
    const body = await request.json().catch(() => ({}));
    const byIp = await limit(`evcard:ip:${clientIp(request)}`, 12, 10 * 60 * 1000, { shared: true });
    if (!byIp.allowed) return tooManyRequests(byIp.retryAfterSec, 'Several card payments were started from here just now. Please wait a few minutes, then try again.');

    const id = String(body.registrationId || '');
    if (!isUuid(id)) return fail('That registration was not found.', 404);
    const { data: reg } = await supabase.from('event_registrations').select('*').eq('id', id).maybeSingle();
    if (!reg || reg.deleted_at || !mayPay(reg, { passToken: body.passToken, userId: body.userId })) return fail('That registration was not found.', 404);

    const rows = (await bookingOf(reg)).filter((r) => !r.deleted_at && r.status !== 'cancelled');
    const due = rows.filter((r) => CARD_PAYABLE.includes(r.status) && Number(r.amount) > 0);
    if (!due.length) {
      return fail(reg.status === 'cancelled' ? 'This registration was cancelled.' : 'There is nothing left to pay on this registration.', 409, { settled: true });
    }

    const { data: event } = await supabase.from('events')
      .select('id, title, payment_method_ids, is_active').eq('id', reg.event_id).maybeSingle();
    if (!event) return fail('That event was not found.', 404);
    const card = await eventCardChannel(event);
    if (!card) return fail('This event does not take card payment. Please choose another way to pay.', 409);

    const amount = due.reduce((sum, r) => sum + Math.max(0, (Number(r.amount) || 0) - (Number(r.amount_paid) || 0)), 0);
    if (amount < CARD_MIN) return fail(`By card, the smallest payment is ${peso(CARD_MIN)}. Please choose another way to pay.`);
    if (amount > CARD_MAX) return fail(`By card, one payment can be up to ${peso(CARD_MAX)}. Please choose another way to pay.`);

    const origin = new URL(request.url).origin;
    const inWindow = body.inWindow === true && !!stripePublishableKey();
    const back = safeBack(body.back);
    const ids = due.map((r) => r.id).join(',');
    const people = due.length === 1 ? due[0].attendee_name || 'One attendee' : `${due.length} attendees`;
    const email = String(reg.attendee_email || '').trim().toLowerCase();
    const metadata = {
      app: EVENT_APP,
      registration_id: reg.id,
      // Up to 13 ids fit in Stripe's 500 characters; a bigger group is found
      // by its group_ref instead.
      registration_ids: ids.length <= 500 ? ids : '',
      group_ref: String(reg.group_ref || '').slice(0, 100),
      event_id: event.id,
      method_name: String(card.name || 'Card').slice(0, 80),
      pass_token: String(reg.pass_token || '').slice(0, 100),
      back: back || '',
    };
    // Stripe comes back here, and the return route sends the payer on.
    const returnUrl = `${origin}/api/events/stripe/return?session_id={CHECKOUT_SESSION_ID}`;
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      ...(EMAIL_RE.test(email) ? { customer_email: email } : {}),
      client_reference_id: reg.id,
      line_items: [{
        quantity: 1,
        price_data: {
          currency: 'php',
          unit_amount: Math.round(amount * 100),
          product_data: { name: String(event.title || 'Event registration').slice(0, 200), description: `Registration: ${people}`.slice(0, 500) },
        },
      }],
      metadata,
      payment_intent_data: { description: `${event.title} - ${people}`.slice(0, 1000), metadata },
      // An unfinished checkout closes after 35 minutes (Stripe's least is 30).
      expires_at: Math.floor(Date.now() / 1000) + 35 * 60,
      ...(inWindow
        ? { ui_mode: 'elements', allowed_payment_method_types: ['card'], return_url: returnUrl }
        : { success_url: returnUrl, cancel_url: `${origin}${back || '/'}` }),
    });

    if (inWindow) {
      return NextResponse.json({
        success: true, clientSecret: session.client_secret, sessionId: session.id,
        publishableKey: stripePublishableKey(), amount, people, test: stripeTestMode(),
        // No email on the registration: the window asks for one, for Stripe's receipt.
        needsEmail: !EMAIL_RE.test(email),
      }, { headers: NO_STORE });
    }
    return NextResponse.json({ success: true, url: session.url, amount, people, test: stripeTestMode() }, { headers: NO_STORE });
  } catch (error) {
    console.error('[event stripe checkout]', error?.type || '', error?.code || '', error?.message);
    if (error?.type === 'StripeAuthenticationError') return fail('Paying by card is not set up right (the Stripe key was refused). Please choose another way to pay for now.', 503);
    return fail(stripeSaid(error, 'The card payment could not be opened. Please try again in a moment.'), 502);
  }
}
