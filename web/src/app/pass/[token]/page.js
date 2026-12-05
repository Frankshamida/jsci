import SitePage from '@/components/errors/SitePage';
import PassPageView from '@/components/events/PassPageView';
import { passByToken } from '@/lib/eventPassServer';
import { supabaseAdmin } from '@/lib/supabase';
import { stripeReady } from '@/lib/givingStripe';
import { CARD_PAYABLE, eventCardChannel } from '@/lib/eventStripe';
import { hitpayReady } from '@/lib/hitpay';
import { eventWalletChannel } from '@/lib/eventHitpay';
import { DM_Serif_Display } from 'next/font/google';

// The poster's serif (the title, the countdown), for this page only.
const serif = DM_Serif_Display({ weight: '400', style: ['normal', 'italic'], subsets: ['latin'], display: 'swap', variable: '--pp-serif' });

// What an Event Pass QR opens (lib/eventPass.js). Read fresh every time - a
// payment verified a minute ago shows as verified - and never indexed: the
// address is the pass itself.
export const dynamic = 'force-dynamic';
// ...and its database reads too: Next 14 otherwise keeps the first answer for
// a pass, so a payment verified (or paid by card) still read "Payment needed".
export const fetchCache = 'force-no-store';
export const revalidate = 0;

export const metadata = {
  title: 'Event pass',
  robots: { index: false, follow: false },
};

// Back from paying by card (/api/events/stripe/return adds ?card=...).
const CARD_SAID = {
  paid: ['#166534', 'rgba(22,163,74,0.1)', 'Paid by card. Your registration is confirmed.'],
  processing: ['#92400e', 'rgba(217,119,6,0.12)', 'Your card payment is still going through. Open this page again in a moment.'],
  refunded: ['#92400e', 'rgba(217,119,6,0.12)', 'This registration was already settled, so the card payment was given back to your card.'],
  open: ['#92400e', 'rgba(217,119,6,0.12)', 'The card payment was not finished. Your place is saved, and you can pay by card from this page any time.'],
};

// Back from HitPay - GCash, Maya or QR Ph (/api/hitpay/return adds ?wallet=...).
const WALLET_SAID = {
  paid: ['#166534', 'rgba(22,163,74,0.1)', 'Paid through HitPay. Your registration is confirmed.'],
  processing: ['#92400e', 'rgba(217,119,6,0.12)', 'Your payment is still going through. Open this page again in a moment.'],
  refunded: ['#92400e', 'rgba(217,119,6,0.12)', 'This registration was already settled, so your payment was given back through HitPay.'],
  manual: ['#92400e', 'rgba(217,119,6,0.12)', 'This registration was already settled. The church office will send your QR Ph payment back.'],
  open: ['#92400e', 'rgba(217,119,6,0.12)', 'The payment was not finished. Your place is saved, and you can pay from this page any time.'],
};

// Still waiting for payment, and the event takes GCash · Maya · QR Ph through
// HitPay: the pass can be paid from here too. -> props, or null.
async function walletPayFor(token) {
  if (!hitpayReady()) return null;
  try {
    const { data: reg } = await supabaseAdmin.from('event_registrations')
      .select('id, event_id, status, amount, pass_token, deleted_at').eq('pass_token', token).maybeSingle();
    if (!reg || reg.deleted_at || !CARD_PAYABLE.includes(reg.status) || !(Number(reg.amount) > 0)) return null;
    const { data: event } = await supabaseAdmin.from('events').select('id, title, payment_method_ids').eq('id', reg.event_id).maybeSingle();
    if (!event || !(await eventWalletChannel(event))) return null;
    return { registrationId: reg.id, passToken: reg.pass_token, eventTitle: event.title || '', amount: Number(reg.amount) };
  } catch { return null; }
}

// Still waiting for payment, and the event takes card: the pass can be paid
// from here (its token is what lets the holder pay). -> props, or null.
async function cardPayFor(token) {
  if (!stripeReady()) return null;
  try {
    const { data: reg } = await supabaseAdmin.from('event_registrations')
      .select('id, event_id, status, amount, pass_token, deleted_at').eq('pass_token', token).maybeSingle();
    if (!reg || reg.deleted_at || !CARD_PAYABLE.includes(reg.status) || !(Number(reg.amount) > 0)) return null;
    const { data: event } = await supabaseAdmin.from('events').select('id, title, payment_method_ids').eq('id', reg.event_id).maybeSingle();
    if (!event || !(await eventCardChannel(event))) return null;
    return { registrationId: reg.id, passToken: reg.pass_token, eventTitle: event.title || '', amount: Number(reg.amount) };
  } catch { return null; }
}

export default async function PassPage({ params, searchParams }) {
  let pass = null;
  try { pass = await passByToken(String(params?.token || '').toUpperCase()); } catch { pass = null; }
  const said = pass ? (WALLET_SAID[String(searchParams?.wallet || '')] || CARD_SAID[String(searchParams?.card || '')]) : null;
  const token = String(params?.token || '').toUpperCase();
  const [payCard, payWallet] = pass ? await Promise.all([cardPayFor(token), walletPayFor(token)]) : [null, null];
  // Not found: kindly, inside the site's navbar and footer.
  if (!pass) {
    return (
      <SitePage>
        <PassPageView pass={null} />
      </SitePage>
    );
  }
  // Found: the pass made like the event's poster, the whole screen its own
  // (components/events/PassPageView). Back from paying, what happened shows
  // in its payment box, beside the ways to pay that are left.
  return (
    <PassPageView
      pass={pass}
      said={said ? { ok: said[0] === '#166534', text: said[2] } : null}
      payCard={payCard}
      payWallet={payWallet}
      walletRetry={String(searchParams?.wallet || '') === 'open'}
      fontClass={serif.variable}
    />
  );
}
