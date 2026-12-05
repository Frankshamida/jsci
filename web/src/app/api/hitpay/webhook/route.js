import { NextResponse } from 'next/server';
import { checkoutByRequest, hitpayReady, hitpayWebhookReady, requestIdsOf, verifyWebhook } from '@/lib/hitpay';
import { settleHitpayRow } from '@/lib/hitpaySettle';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const reply = (body, status = 200) => NextResponse.json(body, { status });

// POST /api/hitpay/webhook - HitPay tells us a payment request changed: a gift
// (lib/givingHitpay), an event registration (lib/eventHitpay) or a church
// service booking (lib/bookingsHitpay). Set it up in HitPay > Developers >
// Webhook Endpoints with this URL and the event payment_request.completed, then
// put that endpoint's salt in HITPAY_WEBHOOK_SALT (HITPAY_SALT is tried too).
//
// Every message is checked against its signature, on the body exactly as sent.
// Even then the message is only a nudge: the payment request is fetched from
// HitPay with the API key and settled from that answer. A request this site
// did not open answers 200 so HitPay does not keep retrying it; a failure on
// our side answers 500 so HitPay tries again later.
export async function POST(request) {
  if (!hitpayReady() || !hitpayWebhookReady()) return reply({ received: false, message: 'HitPay is not set up here.' }, 503);
  const raw = await request.text();
  if (raw.length > 200_000) return reply({ received: false, message: 'Too large.' }, 413);
  const { ok, fields } = verifyWebhook(raw, request.headers);
  if (!ok) return reply({ received: false, message: 'Bad signature.' }, 400);

  try {
    let row = null;
    for (const id of requestIdsOf(fields)) {
      row = await checkoutByRequest(id);
      if (row) break;
    }
    if (!row) return reply({ received: true, ours: false });
    const result = await settleHitpayRow(row, { origin: new URL(request.url).origin });
    return reply({ received: true, state: result.state });
  } catch (error) {
    console.error('[hitpay webhook]', error?.status || '', error?.detail || error?.message);
    return reply({ received: false, message: 'Could not settle it just now.' }, 500);
  }
}
