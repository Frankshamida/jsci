import { NextResponse } from 'next/server';
import { supabaseAdmin as db } from '@/lib/supabase';
import { clientIp, limit, tooManyRequests } from '@/lib/rateLimiter';
import { isUuid, NO_STORE } from '@/lib/watchAccess';
import { EMAIL_RE } from '@/lib/giving';
import { peso, whenLabel } from '@/lib/bookings';
import { BOOKINGS, loadActor } from '@/lib/bookingsServer';
import { HITPAY_MIGRATION_NOTE, HitpayError, WALLET_MAX, WALLET_MIN, checkoutsMissing, hitpayReady, hitpaySaid, hitpayTestMode, isMissingTable, openCheckout } from '@/lib/hitpay';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const fail = (message, status = 400, extra = {}) => NextResponse.json({ success: false, message, ...extra }, { status, headers: NO_STORE });

// POST /api/bookings/hitpay/checkout { actorId, bookingId }
// -> { url } HitPay's page (GCash, Maya, QR Ph) for the amount the pastor
// asked. Nothing is marked paid here: lib/bookingsHitpay settleBookingWallet
// does that once HitPay says it is paid (the webhook, or /api/hitpay/return).
export async function POST(request) {
  if (!hitpayReady()) return fail('GCash, Maya and QR Ph through HitPay are not switched on yet. Please send it from your app and upload the receipt, or pay at the church office.', 503);
  try {
    const body = await request.json().catch(() => ({}));
    const byIp = await limit(`bkwallet:ip:${clientIp(request)}`, 12, 10 * 60 * 1000, { shared: true });
    if (!byIp.allowed) return tooManyRequests(byIp.retryAfterSec, 'Several payments were started from here just now. Please wait a few minutes, then try again.');
    const actor = await loadActor(body.actorId);
    if (!actor) return fail('Please sign in again.', 401);
    if (!isUuid(body.bookingId)) return fail('That booking was not found.', 404);
    const { data: b, error } = await db.from(BOOKINGS).select('*').eq('id', body.bookingId).maybeSingle();
    if (error) {
      if (isMissingTable(error)) return fail(HITPAY_MIGRATION_NOTE, 503);
      throw error;
    }
    if (!b || b.requester_id !== actor.id) return fail('That booking was not found.', 404);
    if (b.give_kind !== 'amount' || b.status !== 'awaiting_payment') return fail('There is nothing to pay on this booking.', 409, { settled: true });
    if (b.payment_status === 'paid') return fail('This booking is already paid.', 409, { settled: true });
    if (b.payment_status === 'review') return fail('The office is checking your receipt. Please wait for it.', 409);
    const amount = Number(b.amount) || 0;
    if (amount < WALLET_MIN) return fail(`Through GCash, Maya or QR Ph, the smallest payment is ${peso(WALLET_MIN)}. Please pay another way.`);
    if (amount > WALLET_MAX) return fail(`Through GCash, Maya or QR Ph, one payment can be up to ${peso(WALLET_MAX)}. Please pay another way.`);

    // The columns hitpay_payments.sql adds, before HitPay is asked for anything.
    const { error: cols } = await db.from(BOOKINGS).select('hitpay_request_id').limit(1);
    if (cols) {
      if (isMissingTable(cols)) return fail(HITPAY_MIGRATION_NOTE, 503);
      throw cols;
    }
    const missing = await checkoutsMissing();
    if (missing) return fail(missing, 503);

    const email = String(b.requester_email || actor.email || '').trim().toLowerCase();
    const opened = await openCheckout({
      kind: 'booking',
      target: b.id,
      amount,
      purpose: `${b.service_name} - ${whenLabel(b.start_at)} (${b.ref})`,
      email: EMAIL_RE.test(email) ? email : '',
      name: String(b.requester_name || '').slice(0, 100),
      origin: new URL(request.url).origin,
      payload: { booking_id: b.id, ref: String(b.ref || '') },
    });
    // 'wallet' is allowed by the way check hitpay_payments.sql recreates.
    await db.from(BOOKINGS).update({ payment_way: 'wallet', hitpay_request_id: opened.requestId }).eq('id', b.id).neq('payment_status', 'paid');
    return NextResponse.json({ success: true, url: opened.url, amount, test: hitpayTestMode() }, { headers: NO_STORE });
  } catch (error) {
    console.error('[booking hitpay checkout]', error?.status || '', error?.detail || error?.message);
    if (error instanceof HitpayError && (error.status === 401 || error.status === 403)) return fail('GCash, Maya and QR Ph are not set up right (HitPay refused the key). Please pay another way for now.', 503);
    return fail(hitpaySaid(error, 'HitPay\'s payment page could not be opened. Please try again in a moment.'), 502);
  }
}
