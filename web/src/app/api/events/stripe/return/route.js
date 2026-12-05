import { NextResponse } from 'next/server';
import { SESSION_ID_RE } from '@/lib/givingStripe';
import { settleEventCheckout } from '@/lib/eventStripe';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

// GET /api/events/stripe/return?session_id=cs_...
// Where Stripe sends the payer after a card payment for an event. The booking
// is settled here (if the webhook has not done it already), then the payer is
// sent on: back to the page they paid from (?card=paid), or, with nowhere to go
// back to, to their Event Pass.
export async function GET(request) {
  const url = new URL(request.url);
  const id = String(url.searchParams.get('session_id') || '');
  const go = (path) => NextResponse.redirect(new URL(path, url.origin), 303);
  if (!SESSION_ID_RE.test(id)) return go('/');

  let result = { state: 'processing' };
  try {
    result = await settleEventCheckout(id);
  } catch (error) {
    // Stripe or the database was slow: the webhook settles it in a moment.
    console.error('[event stripe return]', error?.type || '', error?.message);
  }
  if (result.state === 'not-ours' || result.state === 'off') return go('/');

  const state = ['paid', 'processing', 'refunded'].includes(result.state) ? result.state : 'open';
  const flag = `card=${state}${result.registrationId ? `&reg=${result.registrationId}` : ''}`;
  if (result.back) return go(`${result.back}${result.back.includes('?') ? '&' : '?'}${flag}`);
  if (result.token) return go(`/pass/${encodeURIComponent(result.token)}?${flag}`);
  return go(`/?${flag}`);
}
