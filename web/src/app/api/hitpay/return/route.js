import { NextResponse } from 'next/server';
import { checkoutByToken, hitpayReady } from '@/lib/hitpay';
import { settleHitpayRow } from '@/lib/hitpaySettle';
import { safeBack } from '@/lib/eventStripe';
import { campaignPath, jarPath } from '@/lib/giving';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const SHOWN = ['paid', 'processing', 'refunded', 'manual'];
const GIFT_SHOWN = ['paid', 'processing', 'open', 'failed', 'expired'];

// '/give?tab=donations#x' + { give, wallet } -> '/give?tab=donations&give=..&wallet=..#x'
function withQuery(path, params) {
  const [beforeHash, hash = ''] = path.split('#');
  const [pathname, search = ''] = beforeHash.split('?');
  const q = new URLSearchParams(search);
  ['give', 'wallet', 'gift'].forEach((k) => q.delete(k));
  Object.entries(params).forEach(([k, v]) => q.set(k, v));
  return `${pathname}?${q.toString()}${hash ? `#${hash}` : ''}`;
}

// GET /api/hitpay/return?t=<our token>
// Where HitPay sends the payer back to, paid or not. Whatever HitPay adds to
// the address is ignored (anyone can type it): the checkout is found by our
// own token, HitPay is asked how it went, and it is settled here if the
// webhook has not done it already. Then the payer goes on:
//   a gift         -> the page it was given from (?give=..&wallet=..), where
//                     the Give window opens again: thank you, or try again.
//                     Paid from a drive's own page: its jar (?gift=), hearts
//                     dropping in. Older checkouts with no page: the receipt.
//   an event       -> the page they paid from, or their Event Pass (?wallet=..)
//   a booking      -> My bookings (?wallet=..&b=..)
export async function GET(request) {
  const url = new URL(request.url);
  const go = (path) => NextResponse.redirect(new URL(path, url.origin), 303);
  if (!hitpayReady()) return go('/');

  let row = null;
  try { row = await checkoutByToken(url.searchParams.get('t')); } catch (error) { console.error('[hitpay return] lookup', error?.message); }
  if (!row) return go('/');

  let result = { kind: row.kind, state: 'processing' };
  try {
    result = await settleHitpayRow(row, { origin: url.origin });
  } catch (error) {
    // HitPay or the database was slow: the webhook settles it in a moment.
    console.error('[hitpay return]', error?.status || '', error?.detail || error?.message);
  }
  const state = SHOWN.includes(result.state) ? result.state : 'open';

  if (row.kind === 'give') {
    const md = row.payload || {};
    const back = safeBack(md.back);
    const giftState = GIFT_SHOWN.includes(result.state) ? result.state : 'open';
    if (!back) return go(`/giving/receipt/${encodeURIComponent(row.target)}${state === 'paid' ? '' : `?wallet=${state}`}`);
    const onDrivePage = md.campaign_slug && decodeURIComponent(back.split(/[?#]/)[0]) === decodeURIComponent(campaignPath(md.campaign_slug));
    if (giftState === 'paid' && onDrivePage) return go(jarPath(md.campaign_slug, row.target));
    return go(withQuery(back, { give: row.target, wallet: giftState }));
  }

  if (row.kind === 'event') {
    const md = row.payload || {};
    const flag = `wallet=${state}&reg=${encodeURIComponent(md.registration_id || row.target)}`;
    const back = safeBack(md.back);
    if (back) return go(`${back}${back.includes('?') ? '&' : '?'}${flag}`);
    if (md.pass_token) return go(`/pass/${encodeURIComponent(md.pass_token)}?${flag}`);
    return go(`/?${flag}`);
  }

  if (row.kind === 'booking') return go(`/my-bookings?wallet=${state}&b=${encodeURIComponent(row.target)}`);
  return go('/');
}
