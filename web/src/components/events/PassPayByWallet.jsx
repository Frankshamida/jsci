'use client';

// "Pay by GCash, Maya or QR Ph" on an Event Pass that is still waiting for
// payment, when its event takes HitPay. Like PassPayByCard: the pass's own
// token is what lets the holder pay, so a guest can pay later from the pass
// link in their email. retry: back from HitPay without paying - the window
// opens again at once, saying so.

import { useEffect, useState } from 'react';
import EventWalletPay from '@/components/events/EventWalletPay';
import { QRPH_MARK } from '@/components/giving/PayMarks';

const peso = (n) => `₱${Number(n || 0).toLocaleString('en-PH', { maximumFractionDigits: 2 })}`;

// bare: just the button, for the pass page's own payment box (PassPageView).
export default function PassPayByWallet({ registrationId, passToken, eventTitle, amount, retry = false, bare = false }) {
  const [open, setOpen] = useState(false);
  // Opened once the page is up (the server drew it closed), once for that
  // return: a refresh does not open it again.
  useEffect(() => {
    if (!retry) return;
    setOpen(true);
    const u = new URL(window.location.href);
    u.searchParams.delete('wallet');
    window.history.replaceState(window.history.state, '', `${u.pathname}${u.search}${u.hash}`);
  }, [retry]);
  return (
    <div style={bare ? { display: 'contents' } : { maxWidth: 520, margin: '14px auto 0', textAlign: 'center' }}>
      <button
        type="button"
        className={bare ? 'pp-paybtn is-wallet' : undefined}
        onClick={() => setOpen(true)}
        style={bare ? undefined : {
          display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: 46, padding: '0 22px',
          border: 0, borderRadius: 12, background: '#0a5cff', color: '#ffffff',
          font: 'inherit', fontWeight: 700, cursor: 'pointer',
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <span style={{ display: 'inline-grid', placeItems: 'center', width: 26, height: 26, borderRadius: 7, background: '#ffffff' }}><img src={QRPH_MARK} alt="" width="18" height="18" /></span>
        Pay {peso(amount)} by GCash, Maya or QR Ph
      </button>
      {open && (
        <EventWalletPay
          registrationId={registrationId}
          passToken={passToken}
          eventTitle={eventTitle}
          amount={amount}
          backPath={`/pass/${encodeURIComponent(passToken)}`}
          note={retry ? 'The payment was not finished, so nothing was taken. Try again now, or pay later from this page.' : ''}
          noteTone="warn"
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}
