import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { clientIp, limit, tooManyRequests } from '@/lib/rateLimiter';
import { NO_STORE } from '@/lib/watchAccess';
import { cleanEmail, giftByToken, giftView } from '@/lib/givingServer';
import { checkoutByTarget, hitpayReady } from '@/lib/hitpay';
import { settleHitpayRow } from '@/lib/hitpaySettle';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const TOKEN_RE = /^[A-Za-z0-9_-]{16,64}$/;
const STATES = ['paid', 'processing', 'open', 'failed', 'expired'];
const fail = (message, status = 400) => NextResponse.json({ success: false, message }, { status, headers: NO_STORE });

// GET /api/giving/hitpay/status?t=<the gift's token>
// How a gift sent through HitPay stands, for the Give window that opens again
// when the giver is back on the page they gave from (components/giving
// GiveModal useGiveReturn): paid (with the gift, for the thank-you),
// processing, or open | failed | expired (not paid: try again). It asks HitPay
// itself, with the API key, and settles the gift if the webhook has not yet.
// The token is the gift's own receipt token, which only the giver holds.
export async function GET(request) {
  const url = new URL(request.url);
  const token = String(url.searchParams.get('t') || '');
  if (!TOKEN_RE.test(token)) return fail('That payment was not found.', 404);
  if (!hitpayReady()) return fail('GCash, Maya and QR Ph are not switched on.', 503);
  const byIp = await limit(`giving:wallet-status:${clientIp(request)}`, 90, 10 * 60 * 1000, { shared: true });
  if (!byIp.allowed) return tooManyRequests(byIp.retryAfterSec, 'Checked many times just now. Please wait a minute.');
  try {
    const row = await checkoutByTarget('give', token);
    if (!row) return fail('That payment was not found.', 404);

    let gift = await giftByToken(token);
    let state = gift?.status === 'successful' ? 'paid' : '';
    if (!state) {
      try {
        state = (await settleHitpayRow(row, { origin: url.origin })).state;
      } catch (error) {
        // HitPay was slow: the webhook settles it; ask again in a moment.
        console.error('[giving hitpay status]', error?.status || '', error?.detail || error?.message);
        state = 'processing';
      }
      gift = await giftByToken(token);
      if (gift?.status === 'successful') state = 'paid';
    }
    if (!STATES.includes(state)) state = 'open';

    const md = row.payload || {};
    // Whether the giver could sign in to keep it (the thank-you's offer).
    let hasAccount = !!gift?.user_id;
    const email = cleanEmail(gift?.donor_email || md.donor_email);
    if (!hasAccount && email) {
      const { data } = await supabaseAdmin.from('users').select('id').eq('email', email).maybeSingle();
      hasAccount = !!data;
    }
    return NextResponse.json({
      success: true,
      state,
      amount: Number(row.amount) || 0,
      fund: md.fund || 'Offering',
      campaign: md.campaign_id ? { id: md.campaign_id, slug: md.campaign_slug || null, title: md.campaign_title || '' } : null,
      gift: state === 'paid' && gift ? giftView(gift, { fullEmail: true }) : null,
      hasAccount,
    }, { headers: NO_STORE });
  } catch (error) {
    console.error('[giving hitpay status]', error?.message);
    return fail('It could not be checked just now. Please try again.', 500);
  }
}
