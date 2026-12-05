import { notFound } from 'next/navigation';
import QRCode from 'qrcode';
import '@/components/giving/giftReceipt.css';
import { GivingShell, givingMetadata } from '@/components/giving/givingPage';
import { PrintButton, SaveGiftQrButton } from '@/components/giving/ReceiptActions';
import Receipt from '@/components/receipts/Receipt';
import { MY_GIVING_PATH, TITHES_PATH, jarPath, receiptPath } from '@/lib/giving';
import { campaignNow, giftByToken, giftView, safely } from '@/lib/givingServer';
import { readBranding } from '@/lib/brandingServer';
import { siteOrigin } from '@/lib/socialCard';
import { giftReceipt, receiptBrand, receiptDate } from '@/lib/receiptKit';
import { SESSION_ID_RE, settleCheckout } from '@/lib/givingStripe';
import { checkoutByTarget, hitpayReady } from '@/lib/hitpay';
import { settleHitpayRow } from '@/lib/hitpaySettle';

// /giving/receipt/<token> - one gift's receipt: the link in the thank-you
// email, on the thank-you screen and in My giving. Anyone with the link can
// open it (it is a long secret, never listed), so the email on it is
// partly hidden. Not cached, so it always says where the gift stands.
//
// Drawn with the one receipt every part of the app uses
// (components/receipts/Receipt), white paper in both modes, with a QR that
// opens this page. "Save Gift QR" makes a phone-sized picture of that QR, big
// enough to be uploaded again in My giving or on the drive's page.
//
// Stripe sends a card giver back here (?session_id=cs_...): if its webhook
// has not written the gift yet, this page asks Stripe and writes it
// (lib/givingStripe settleCheckout - once, however many times it is asked).
//
// HitPay sends a GCash / Maya / QR Ph giver here too (through
// /api/hitpay/return). The gift is only written once HitPay says it is paid,
// so with no gift yet this page asks HitPay (lib/hitpaySettle), and says the
// payment is going through, or was not finished, instead of "not found".

export const dynamic = 'force-dynamic';

export function generateMetadata() {
  return givingMetadata({ title: 'Giving receipt', description: 'A receipt for a gift to the church.', path: '/giving', noindex: true });
}

const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || '';

// A HitPay gift that is not written yet: going through, or not finished.
function WalletNotYet({ state }) {
  const going = state === 'processing' || state === 'paid';
  return (
    <GivingShell path="/giving/my">
      <main className="gv-head gv-rcp-head">
        <div className="gv-wrap">
          <div className="gv-rcp-intro">
            <h1>{going ? 'Your payment is going through' : 'The payment was not finished'}</h1>
            <p>
              {going
                ? 'HitPay is still confirming your GCash, Maya or QR Ph payment. Refresh this page in a minute: your receipt appears here, and in your email, as soon as it is done.'
                : 'Nothing was taken. You can give again any time - by GCash, Maya or QR Ph, or by sending it from your app.'}
            </p>
            <div className="gv-rcp-links">
              <a href={TITHES_PATH}>Give again</a>
              <a href={MY_GIVING_PATH}>Go to My giving</a>
            </div>
          </div>
        </div>
      </main>
    </GivingShell>
  );
}

export default async function ReceiptPage({ params, searchParams }) {
  let row = await safely(() => giftByToken(params.token), null);
  // Back from paying by card, or a card gift still waiting: ask Stripe.
  const back = String(searchParams?.session_id || '');
  const session = row?.stripe_session_id || (SESSION_ID_RE.test(back) ? back : '');
  if (session && (!row || row.status === 'pending')) {
    const settled = await safely(() => settleCheckout(session, { token: params.token }), null);
    if (settled?.gift?.token === params.token) row = settled.gift;
  }
  // GCash, Maya or QR Ph through HitPay, not written yet: ask HitPay.
  let wallet = null;
  if (!row && hitpayReady()) {
    const checkout = await safely(() => checkoutByTarget('give', params.token), null);
    if (checkout) {
      const settled = await safely(() => settleHitpayRow(checkout), null);
      if (settled?.gift?.token === params.token) row = settled.gift;
      else wallet = settled?.state || 'processing';
    }
  }
  if (!row && wallet) return <WalletNotYet state={wallet} />;
  if (!row) notFound();
  const g = giftView(row);
  const byCard = !!row.stripe_session_id;
  const byWallet = !!row.hitpay_request_id;
  const [setting, drive, qrSrc] = await Promise.all([
    safely(readBranding, null),
    // A confirmed donation can be seen in its drive's jar.
    row.campaign_id && g.status === 'successful' ? safely(() => campaignNow(row.campaign_id), null) : null,
    safely(() => QRCode.toDataURL(`${siteOrigin()}${receiptPath(g.token)}`, {
      width: 300, margin: 1, errorCorrectionLevel: 'M', color: { dark: '#1a1a2e', light: '#ffffff' },
    }), ''),
  ]);
  const brand = receiptBrand(setting);
  const r = giftReceipt(g, { byCard, qrSrc });
  const confirmed = g.status === 'successful';
  const title = confirmed ? 'Thank you for your gift' : g.status === 'pending' ? 'Gift received' : 'Your gift';
  const lead = confirmed
    ? `Your receipt is ready. It looks the same here, on paper and as a PDF.${byCard ? ' It was paid by card through Stripe; your card statement shows it.' : byWallet ? ' It was paid through HitPay, and your app history shows it too.' : ''}`
    : g.status === 'pending'
      ? (byCard ? 'Your card payment is going through. This page shows it as confirmed once Stripe tells us.' : 'Thank you. The treasurer is matching your gift with the church\'s account, and you will be emailed when it is confirmed.')
      : 'This is where your gift stands. Quote the receipt number if you ask us about it.';
  const who = [firstName(g.donor_name), receiptDate(g.given_at)].filter(Boolean).join(' · ');

  return (
    <GivingShell path="/giving/my">
      <main className="gv-head gv-rcp-head">
        <div className="gv-wrap gv-rcp-grid">
          <div className="gv-rcp-intro">
            <nav className="gv-rcp-crumb" aria-label="Breadcrumb">
              <a href={MY_GIVING_PATH}>My giving</a>
              <span aria-hidden="true">›</span>
              <span>Receipt</span>
            </nav>
            <h1>{title}</h1>
            <p>{lead}</p>
            <div className="gv-rcp-actions">
              <PrintButton target="gift-receipt" title={`Giving receipt ${g.receipt_no}`} />
              {qrSrc && (
                <SaveGiftQrButton
                  className="gv-btn gv-rcp-ghost"
                  brand={brand}
                  card={{ title: r.purpose, amount: r.amount, status: r.status, tone: r.tone, no: g.receipt_no, who, qrSrc }}
                />
              )}
            </div>
            <div className="gv-rcp-links">
              {drive?.is_published && <a href={jarPath(drive.slug, g.token)}>See it in the jar</a>}
              <a href={MY_GIVING_PATH}>Back to My giving</a>
            </div>
          </div>
          <div className="gv-rcp-paper">
            <Receipt id="gift-receipt" r={r} brand={brand} />
          </div>
        </div>
      </main>
    </GivingShell>
  );
}
