import { NextResponse } from 'next/server';
import { SESSION_ID_RE } from '@/lib/givingStripe';
import { settleBookingCheckout } from '@/lib/bookingsServer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

// GET /api/bookings/stripe/return?session_id=cs_...
// Where Stripe sends the payer after paying for a booking by card. The booking
// is settled here (if the webhook has not done it already), then the payer goes
// back to My bookings with ?card=paid.
export async function GET(request) {
  const url = new URL(request.url);
  const id = String(url.searchParams.get('session_id') || '');
  const go = (path) => NextResponse.redirect(new URL(path, url.origin), 303);
  if (!SESSION_ID_RE.test(id)) return go('/my-bookings');
  let result = { state: 'processing' };
  try {
    result = await settleBookingCheckout(id, { origin: url.origin });
  } catch (error) {
    console.error('[booking stripe return]', error?.type || '', error?.message);
  }
  if (result.state === 'not-ours' || result.state === 'off') return go('/my-bookings');
  const state = ['paid', 'processing', 'refunded'].includes(result.state) ? result.state : 'open';
  return go(`/my-bookings?card=${state}${result.bookingId ? `&b=${result.bookingId}` : ''}`);
}
