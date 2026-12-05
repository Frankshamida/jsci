import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { clientIp, limit, tooManyRequests } from '@/lib/rateLimiter';
import { isUuid, NO_STORE } from '@/lib/watchAccess';
import { formatPersonName } from '@/lib/eventFormat';
import { EMAIL_RE, campaignOpen, isFund, parseAmount, peso } from '@/lib/giving';
import { GIVING_MIGRATION_NOTE, cleanEmail, givingTablesMissing, newToken, note, plain, publishedCampaigns, GIFTS } from '@/lib/givingServer';
import { HITPAY_MIGRATION_NOTE, HitpayError, WALLET_MAX, WALLET_MIN, checkoutsMissing, hitpayReady, hitpaySaid, isMissingTable, openCheckout } from '@/lib/hitpay';
import { readBranding } from '@/lib/brandingServer';
import { brandFor } from '@/lib/branding';
import { safeBack } from '@/lib/eventStripe';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const fail = (message, status = 400) => NextResponse.json({ success: false, message }, { status, headers: NO_STORE });

// POST /api/giving/hitpay/checkout
//   { amount, fund, campaignId?, name?, email, anonymous?, message?, userId?, back? }
// -> { url, token }: HitPay's page (GCash, Maya, QR Ph) for this gift, and the
// gift's receipt token. Nothing is saved as a gift yet: lib/givingHitpay writes
// it once HitPay says it is paid. back: the page the Give window was open on
// (a path on this site); paid or not, the giver comes back there
// (/api/hitpay/return), and the window opens again to say how it went.
export async function POST(request) {
  if (!hitpayReady()) return fail('GCash, Maya and QR Ph through HitPay are not switched on yet. Please send it from your app instead.', 503);
  try {
    const body = await request.json().catch(() => ({}));
    const byIp = await limit(`giving:ip:${clientIp(request)}`, 10, 10 * 60 * 1000, { shared: true });
    if (!byIp.allowed) return tooManyRequests(byIp.retryAfterSec, 'Several gifts were started from here just now. Please wait a few minutes, then try again.');

    let user = null;
    if (body.userId && isUuid(body.userId)) {
      const { data } = await supabaseAdmin.from('users').select('id, firstname, lastname, email, is_active').eq('id', String(body.userId)).maybeSingle();
      if (data && data.is_active !== false) user = data;
    }
    const email = cleanEmail(user?.email || body.email);
    if (!EMAIL_RE.test(email)) return fail('Please enter your email address, for your receipt.');
    const byEmail = await limit(`giving:email:${email}`, 8, 60 * 60 * 1000, { shared: true });
    if (!byEmail.allowed) return tooManyRequests(byEmail.retryAfterSec, 'Several gifts were started with this email just now. Please wait a little, then try again.');
    const name = formatPersonName(plain(body.name || (user ? `${user.firstname || ''} ${user.lastname || ''}` : ''), 100)) || '';

    const amount = parseAmount(body.amount);
    if (!amount || amount < WALLET_MIN) return fail(`Through GCash, Maya or QR Ph, the smallest gift is ${peso(WALLET_MIN)}.`);
    if (amount > WALLET_MAX) return fail(`Through GCash, Maya or QR Ph, one gift can be up to ${peso(WALLET_MAX)}. For more, please choose the bank.`);
    let fund = String(body.fund || '');
    let campaign = null;
    if (body.campaignId) {
      campaign = (await publishedCampaigns()).find((c) => c.id === String(body.campaignId)) || null;
      if (!campaign || !campaignOpen(campaign)) return fail('That appeal is no longer taking gifts. Please choose another.', 409);
      fund = 'Donation';
    }
    if (!isFund(fund)) return fail('Please choose what your gift is for: Tithes or Offering.');
    if (fund === 'Donation' && !campaign) return fail('Please choose the donation drive you are giving to.');

    // Somewhere to keep the gift, and the checkout, before anybody pays.
    const { error: ready } = await supabaseAdmin.from(GIFTS).select('hitpay_request_id').limit(1);
    if (ready) {
      if (isMissingTable(ready)) return fail(HITPAY_MIGRATION_NOTE, 503);
      if (givingTablesMissing(ready)) return fail(GIVING_MIGRATION_NOTE, 503);
      throw ready;
    }
    const missing = await checkoutsMissing();
    if (missing) return fail(missing, 503);

    const origin = new URL(request.url).origin;
    const token = newToken();
    const church = brandFor(await readBranding().catch(() => null)).church;
    const what = campaign ? `Donation: ${campaign.title}` : fund;
    const opened = await openCheckout({
      kind: 'give',
      target: token,
      amount,
      purpose: `${what} - ${church}`,
      email,
      name,
      origin,
      payload: {
        fund,
        campaign_id: campaign?.id || '',
        campaign_title: String(campaign?.title || '').slice(0, 450),
        campaign_slug: String(campaign?.slug || '').slice(0, 200),
        back: safeBack(body.back) || '',
        user_id: user?.id || '',
        donor_name: name.slice(0, 100),
        donor_email: email,
        anonymous: body.anonymous === true || body.anonymous === 'true',
        message: (note(body.message, 450) || '').slice(0, 450),
      },
    });
    return NextResponse.json({ success: true, url: opened.url, token }, { headers: NO_STORE });
  } catch (error) {
    console.error('[giving hitpay checkout]', error?.status || '', error?.detail || error?.message);
    if (error instanceof HitpayError && (error.status === 401 || error.status === 403)) return fail('GCash, Maya and QR Ph are not set up right (HitPay refused the key). Please send it from your app for now.', 503);
    return fail(hitpaySaid(error, 'HitPay\'s payment page could not be opened. Please try again in a moment.'), 502);
  }
}
