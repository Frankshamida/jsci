import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { clientIp, limit, tooManyRequests } from '@/lib/rateLimiter';
import { isUuid, NO_STORE } from '@/lib/watchAccess';
import { formatPersonName } from '@/lib/eventFormat';
import { CARD_MAX, CARD_MIN, EMAIL_RE, TITHES_PATH, campaignOpen, campaignPath, isFund, parseAmount, peso, receiptPath } from '@/lib/giving';
import { GIFTS, GIVING_MIGRATION_NOTE, cleanEmail, givingTablesMissing, newToken, note, plain, publishedCampaigns } from '@/lib/givingServer';
import { GIVING_APP, SESSION_ID_RE, STRIPE_MIGRATION_NOTE, getStripe, stripeColumnsMissing, stripePublishableKey, stripeTestMode } from '@/lib/givingStripe';
import { readBranding } from '@/lib/brandingServer';
import { brandFor } from '@/lib/branding';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const fail = (message, status = 400) => NextResponse.json({ success: false, message }, { status, headers: NO_STORE });
// In test mode (a sandbox, no real money) the window shows Stripe's own reason,
// so a setup problem can be seen without the server's console. Live: never.
const stripeSaid = (error, fallback) => (stripeTestMode() && /^Stripe/.test(String(error?.type || '')) && error?.message
  ? `${fallback} Stripe (test mode) said: ${String(error.message).slice(0, 300)}`
  : fallback);

// Where Cancel on Stripe's page goes: back to the page the Give window was
// opened on, if it is one of ours.
const safeBack = (v) => {
  const s = String(v || '');
  return s.startsWith('/') && !s.startsWith('//') && !s.includes('\\') && s.length < 300 ? s : null;
};

// POST /api/giving/stripe/checkout
//   { amount, fund, campaignId?, name?, email, anonymous?, message?, userId?, back?, inWindow? }
// -> { url, token }: Stripe's checkout page for this gift, and the gift's
// receipt token (its receipt page is where Stripe sends the giver back to).
// inWindow (when the publishable key is set): the card fields open inside the
// Give window instead (ui_mode "elements") -> { clientSecret, sessionId, token },
// and a guest's email may come later, by PATCH, just before they pay.
// Nothing is saved yet: lib/givingStripe settleCheckout writes the gift once
// it is paid.
export async function POST(request) {
  const stripe = getStripe();
  if (!stripe) return fail('Giving by card is not switched on yet. Please choose GCash, Maya or the bank.', 503);
  try {
    const body = await request.json().catch(() => ({}));

    const ip = clientIp(request);
    const byIp = await limit(`giving:ip:${ip}`, 10, 10 * 60 * 1000, { shared: true });
    if (!byIp.allowed) return tooManyRequests(byIp.retryAfterSec, 'Several gifts were started from here just now. Please wait a few minutes, then try again.');

    // ---- Who is giving ----
    let user = null;
    if (body.userId && isUuid(body.userId)) {
      const { data } = await supabaseAdmin.from('users').select('id, firstname, lastname, email, is_active').eq('id', String(body.userId)).maybeSingle();
      if (data && data.is_active !== false) user = data;
    }
    const inWindow = body.inWindow === true && !!stripePublishableKey();
    const email = cleanEmail(user?.email || body.email);
    if (email || !inWindow) {
      if (!EMAIL_RE.test(email)) return fail('Please enter your email address, for your receipt.');
      const byEmail = await limit(`giving:email:${email}`, 8, 60 * 60 * 1000, { shared: true });
      if (!byEmail.allowed) return tooManyRequests(byEmail.retryAfterSec, 'Several gifts were started with this email just now. Please wait a little, then try again.');
    }
    const anonymous = body.anonymous === true || body.anonymous === 'true';
    const name = formatPersonName(plain(body.name || (user ? `${user.firstname || ''} ${user.lastname || ''}` : ''), 100)) || '';

    // ---- The gift ----
    const amount = parseAmount(body.amount);
    if (!amount || amount < CARD_MIN) return fail(`By card, the smallest gift is ${peso(CARD_MIN)}. For less, choose GCash or Maya.`);
    if (amount > CARD_MAX) return fail(`By card, one gift can be up to ${peso(CARD_MAX)}. For more, please message the church office.`);
    let fund = String(body.fund || '');
    let campaign = null;
    if (body.campaignId) {
      campaign = (await publishedCampaigns()).find((c) => c.id === String(body.campaignId)) || null;
      if (!campaign || !campaignOpen(campaign)) return fail('That appeal is no longer taking gifts. Please choose another.', 409);
      fund = 'Donation';
    }
    if (!isFund(fund)) return fail('Please choose what your gift is for: Tithes or Offering.');
    if (fund === 'Donation' && !campaign) return fail('Please choose the donation drive you are giving to.');

    // The gift must have somewhere to be kept before anybody pays.
    const { error: ready } = await supabaseAdmin.from(GIFTS).select('stripe_session_id').limit(1);
    if (ready) {
      if (stripeColumnsMissing(ready)) return fail(STRIPE_MIGRATION_NOTE, 503);
      if (givingTablesMissing(ready)) return fail(GIVING_MIGRATION_NOTE, 503);
      throw ready;
    }

    const origin = new URL(request.url).origin;
    const token = newToken();
    const church = brandFor(await readBranding().catch(() => null)).church;
    const what = campaign ? `Donation: ${campaign.title}` : fund;
    const metadata = {
      app: GIVING_APP,
      token,
      fund,
      campaign_id: campaign?.id || '',
      campaign_title: String(campaign?.title || '').slice(0, 450),
      user_id: user?.id || '',
      donor_name: name.slice(0, 100),
      donor_email: email || '',
      anonymous: anonymous ? '1' : '',
      message: (note(body.message, 450) || '').slice(0, 450),
    };
    // Stripe comes back to the gift's receipt either way.
    const receiptUrl = `${origin}${receiptPath(token)}?session_id={CHECKOUT_SESSION_ID}`;
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      ...(email ? { customer_email: email } : {}),
      client_reference_id: token,
      line_items: [{
        quantity: 1,
        price_data: {
          currency: 'php',
          unit_amount: Math.round(amount * 100),
          product_data: { name: what.slice(0, 200), description: `A gift to ${church}` },
        },
      }],
      metadata,
      payment_intent_data: { description: `${what} - ${church}`.slice(0, 1000), metadata },
      // An unfinished checkout closes after 35 minutes (Stripe's least is 30).
      expires_at: Math.floor(Date.now() / 1000) + 35 * 60,
      // Stripe puts the real session id where {CHECKOUT_SESSION_ID} is.
      ...(inWindow
        ? { ui_mode: 'elements', allowed_payment_method_types: ['card'], return_url: receiptUrl }
        : {
          submit_type: 'donate',
          success_url: receiptUrl,
          cancel_url: `${origin}${safeBack(body.back) || (campaign ? campaignPath(campaign.slug) : TITHES_PATH)}`,
        }),
    }, { idempotencyKey: `give-${token}` });

    if (inWindow) return NextResponse.json({ success: true, clientSecret: session.client_secret, sessionId: session.id, token }, { headers: NO_STORE });
    return NextResponse.json({ success: true, url: session.url, token }, { headers: NO_STORE });
  } catch (error) {
    // A Stripe error names its type and code, never the key in full.
    console.error('[giving stripe checkout]', error?.type || '', error?.code || '', error?.message);
    if (error?.type === 'StripeAuthenticationError') return fail('Giving by card is not set up right (the Stripe key was refused). Please choose GCash, Maya or the bank for now.', 503);
    return fail(stripeSaid(error, 'The card payment page could not be opened. Please try again in a moment.'), 502);
  }
}

// PATCH /api/giving/stripe/checkout { sessionId, token, email, name? }
// A guest paying inside the Give window types their email beside the card
// fields; it is put on the checkout just before they pay, for the receipt.
export async function PATCH(request) {
  const stripe = getStripe();
  if (!stripe) return fail('Giving by card is not switched on yet.', 503);
  try {
    const body = await request.json().catch(() => ({}));
    const id = String(body.sessionId || '');
    if (!SESSION_ID_RE.test(id)) return fail('That card payment was not found. Please start again.', 404);
    const email = cleanEmail(body.email);
    if (!EMAIL_RE.test(email)) return fail('Please enter your email address, for your receipt.');
    const byEmail = await limit(`giving:email:${email}`, 8, 60 * 60 * 1000, { shared: true });
    if (!byEmail.allowed) return tooManyRequests(byEmail.retryAfterSec, 'Several gifts were started with this email just now. Please wait a little, then try again.');
    const session = await stripe.checkout.sessions.retrieve(id);
    const md = session.metadata || {};
    // The token (the receipt's secret) proves this giver opened it.
    if (md.app !== GIVING_APP || !md.token || md.token !== String(body.token || '')) return fail('That card payment was not found. Please start again.', 404);
    if (session.status !== 'open') return fail('This card payment has closed. Please start again.', 409);
    // Signed in: the account's email and name are on it already.
    if (md.user_id) return NextResponse.json({ success: true }, { headers: NO_STORE });
    const name = formatPersonName(plain(body.name, 100)) || '';
    await stripe.checkout.sessions.update(id, { metadata: { donor_email: email, donor_name: name.slice(0, 100) } });
    return NextResponse.json({ success: true }, { headers: NO_STORE });
  } catch (error) {
    if (error?.code === 'resource_missing') return fail('That card payment was not found. Please start again.', 404);
    console.error('[giving stripe details]', error?.type || '', error?.code || '', error?.message);
    return fail(stripeSaid(error, 'Your details could not be added. Please try again in a moment.'), 502);
  }
}
