import { NextResponse } from 'next/server';
import { supabaseAdmin as supabase } from '@/lib/supabase';
import { clientIp, limit, tooManyRequests } from '@/lib/rateLimiter';
import { isUuid, NO_STORE } from '@/lib/watchAccess';
import { EMAIL_RE, peso } from '@/lib/giving';
import { bookingOf } from '@/lib/eventPassServer';
import { safeBack } from '@/lib/eventStripe';
import { WALLET_PAYABLE, eventWalletChannel } from '@/lib/eventHitpay';
import { HitpayError, WALLET_MAX, WALLET_MIN, checkoutsMissing, hitpayMethods, hitpayReady, hitpaySaid, hitpayTestMode, openCheckout } from '@/lib/hitpay';
import { walletBrandsFrom } from '@/lib/payLogos';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const fail = (message, status = 400, extra = {}) => NextResponse.json({ success: false, message, ...extra }, { status, headers: NO_STORE });

// Whose booking this is: the pass token (which only the registrant has), or
// the account that holds the slot or booked the group.
function mayPay(reg, { passToken, userId }) {
  if (passToken && reg.pass_token && String(passToken) === String(reg.pass_token)) return true;
  if (!userId || !isUuid(userId)) return false;
  return String(reg.user_id || '') === String(userId) || String(reg.registered_by_user_id || '') === String(userId);
}

// POST /api/events/hitpay/checkout { registrationId, passToken?, userId?, back? }
// -> { url, amount, people, test }: HitPay's page for everything the booking
// still owes (the registration, or the whole group). Nothing is marked yet:
// lib/eventHitpay settleEventWallet does that once HitPay says it is paid.
export async function POST(request) {
  if (!hitpayReady()) return fail('GCash, Maya and QR Ph are not switched on yet. Please choose another way to pay.', 503);
  try {
    const body = await request.json().catch(() => ({}));
    const byIp = await limit(`evwallet:ip:${clientIp(request)}`, 12, 10 * 60 * 1000, { shared: true });
    if (!byIp.allowed) return tooManyRequests(byIp.retryAfterSec, 'Several payments were started from here just now. Please wait a few minutes, then try again.');

    const id = String(body.registrationId || '');
    if (!isUuid(id)) return fail('That registration was not found.', 404);
    const { data: reg } = await supabase.from('event_registrations').select('*').eq('id', id).maybeSingle();
    if (!reg || reg.deleted_at || !mayPay(reg, { passToken: body.passToken, userId: body.userId })) return fail('That registration was not found.', 404);

    const rows = (await bookingOf(reg)).filter((r) => !r.deleted_at && r.status !== 'cancelled');
    const due = rows.filter((r) => WALLET_PAYABLE.includes(r.status) && Number(r.amount) > 0);
    if (!due.length) return fail(reg.status === 'cancelled' ? 'This registration was cancelled.' : 'There is nothing left to pay on this registration.', 409, { settled: true });

    const { data: event } = await supabase.from('events').select('id, title, payment_method_ids, is_active').eq('id', reg.event_id).maybeSingle();
    if (!event) return fail('That event was not found.', 404);
    const channel = await eventWalletChannel(event);
    if (!channel) return fail('This event does not take GCash, Maya or QR Ph through HitPay. Please choose another way to pay.', 409);

    const amount = due.reduce((sum, r) => sum + Math.max(0, (Number(r.amount) || 0) - (Number(r.amount_paid) || 0)), 0);
    if (amount < WALLET_MIN) return fail(`Through GCash, Maya or QR Ph, the smallest payment is ${peso(WALLET_MIN)}. Please choose another way to pay.`);
    if (amount > WALLET_MAX) return fail(`Through GCash, Maya or QR Ph, one payment can be up to ${peso(WALLET_MAX)}. Please choose another way to pay.`);

    const missing = await checkoutsMissing();
    if (missing) return fail(missing, 503);

    const people = due.length === 1 ? due[0].attendee_name || 'One attendee' : `${due.length} attendees`;
    const email = String(reg.attendee_email || '').trim().toLowerCase();
    const opened = await openCheckout({
      kind: 'event',
      target: reg.id,
      amount,
      purpose: `${event.title} - ${people}`,
      email: EMAIL_RE.test(email) ? email : '',
      name: due.length === 1 ? due[0].attendee_name || '' : '',
      origin: new URL(request.url).origin,
      payload: {
        registration_id: reg.id,
        registration_ids: due.map((r) => r.id),
        group_ref: String(reg.group_ref || ''),
        event_id: event.id,
        method_name: String(channel.name || 'GCash · Maya · QR Ph').slice(0, 80),
        pass_token: String(reg.pass_token || ''),
        back: safeBack(body.back) || '',
      },
    });
    return NextResponse.json({ success: true, url: opened.url, amount, people, test: hitpayTestMode(), brands: walletBrandsFrom(hitpayMethods()) }, { headers: NO_STORE });
  } catch (error) {
    console.error('[event hitpay checkout]', error?.status || '', error?.detail || error?.message);
    if (error instanceof HitpayError && (error.status === 401 || error.status === 403)) return fail('GCash, Maya and QR Ph are not set up right (HitPay refused the key). Please choose another way to pay for now.', 503);
    return fail(hitpaySaid(error, 'HitPay\'s payment page could not be opened. Please try again in a moment.'), 502);
  }
}
