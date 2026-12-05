'use client';

// "Pay by card" on an Event Pass that is still waiting for payment, when its
// event takes card. The pass's own token is what lets the holder pay, so a
// guest can pay later from the pass link in their email.

import { useState } from 'react';
import EventCardPay from '@/components/events/EventCardPay';

const peso = (n) => `₱${Number(n || 0).toLocaleString('en-PH', { maximumFractionDigits: 2 })}`;

// bare: just the button, for the pass page's own payment box (PassPageView).
export default function PassPayByCard({ registrationId, passToken, eventTitle, amount, bare = false }) {
  const [open, setOpen] = useState(false);
  return (
    <div style={bare ? { display: 'contents' } : { maxWidth: 520, margin: '14px auto 0', textAlign: 'center' }}>
      <button
        type="button"
        className={bare ? 'pp-paybtn is-card' : undefined}
        onClick={() => setOpen(true)}
        style={bare ? undefined : {
          display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: 46, padding: '0 22px',
          border: 0, borderRadius: 12, background: '#c9980b', color: '#1a1a2e',
          font: 'inherit', fontWeight: 700, cursor: 'pointer',
        }}
      >
        <i className="fas fa-credit-card" aria-hidden="true"></i> Pay {peso(amount)} by card
      </button>
      {open && (
        <EventCardPay
          registrationId={registrationId}
          passToken={passToken}
          eventTitle={eventTitle}
          amount={amount}
          backPath={`/pass/${encodeURIComponent(passToken)}`}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}
