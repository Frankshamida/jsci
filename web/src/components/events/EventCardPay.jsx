'use client';

// ---- Pay for an event registration by card, inside a window ----
//
// Opened right after a registration that chose the event's card channel is
// saved, and from "Pay by card" on a registration still waiting for payment.
// It asks /api/events/stripe/checkout for a Checkout Session covering what the
// booking owes, then mounts Stripe's own card fields (frames from
// js.stripe.com: what is typed there goes to Stripe, never to this site).
// Paying takes the payer through /api/events/stripe/return, which marks the
// booking Paid and sends them back to the page they were on with ?card=paid.
//
// Without the publishable key, or if Stripe.js cannot load, the payer goes to
// Stripe's own page instead. Closing the window leaves the registration
// waiting for payment; it can be paid by card later.

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './eventCardPay.css';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OUTFIT_CSS = 'https://fonts.googleapis.com/css2?family=Outfit:wght@400;500;600;700&display=swap';
const peso = (n) => `₱${Number(n || 0).toLocaleString('en-PH', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

// Where Stripe sends the payer back to: this page, without an old ?card= flag.
function backHere() {
  try {
    const u = new URL(window.location.href);
    u.searchParams.delete('card');
    u.searchParams.delete('reg');
    return `${u.pathname}${u.search}`;
  } catch { return '/'; }
}

function appearance() {
  const dark = typeof document !== 'undefined' && document.body.classList.contains('dark-mode');
  return {
    theme: dark ? 'night' : 'stripe',
    variables: {
      colorPrimary: dark ? '#ffc300' : '#926c15',
      colorBackground: dark ? '#1c1c28' : '#ffffff',
      colorText: dark ? '#f1f1f5' : '#1f1f2b',
      colorDanger: dark ? '#f87171' : '#b91c1c',
      fontFamily: 'Outfit, system-ui, sans-serif',
      fontSizeBase: '15px',
      borderRadius: '12px',
    },
    rules: {
      '.Input': { border: `1.5px solid ${dark ? 'rgba(255,255,255,0.2)' : 'rgba(26, 26, 46, 0.2)'}`, boxShadow: 'none', padding: '13px 14px' },
      '.Input:focus': { borderColor: dark ? '#ffc300' : '#c9980b', boxShadow: '0 0 0 3px rgba(201, 152, 11, 0.35)' },
      '.Label': { fontWeight: '600' },
    },
  };
}

const Lock = () => (
  <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path fill="currentColor" d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5Zm-3 8V7a3 3 0 1 1 6 0v3H9Z" /></svg>
);

/**
 * props: registrationId, passToken?, userId?, eventTitle, amount? (a hint
 * until the server answers), onClose(), note? (a line above the card box,
 * e.g. "You're registered - now the payment"), backPath? (where Stripe
 * sends the payer back to: this page when left out; null for their Event
 * Pass instead, which is what a guest on the public site gets).
 */
export default function EventCardPay({ registrationId, passToken = '', userId = '', eventTitle = '', amount: hint = 0, note = '', backPath, onClose }) {
  const box = useRef(null);
  const started = useRef(null);
  const actions = useRef(null);
  const [info, setInfo] = useState({ amount: hint, people: '', test: false, needsEmail: false });
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [leaving, setLeaving] = useState('');
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');

  const open = (inWindow) => fetch('/api/events/stripe/checkout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ registrationId, passToken, userId, inWindow, back: backPath === null ? '' : (backPath || backHere()) }),
  }).then((r) => r.json().catch(() => ({}))).catch(() => ({ message: 'Could not reach the server. Check your connection, then try again.' }));

  useEffect(() => {
    let alive = true;
    let element = null;
    started.current ||= open(true);
    (async () => {
      try {
        const json = await started.current;
        if (!alive) return;
        if (!json.success) throw new Error(json.message || 'The card payment could not be opened. Please try again.');
        setInfo({ amount: json.amount, people: json.people || '', test: !!json.test, needsEmail: !!json.needsEmail });
        // No publishable key here: Stripe's own page takes the payment.
        if (json.url) { setLeaving('Taking you to Stripe to pay…'); window.location.href = json.url; return; }
        const { loadStripe } = await import('@stripe/stripe-js');
        const stripe = await loadStripe(json.publishableKey).catch(() => null);
        if (!alive) return;
        if (!stripe?.initCheckoutElementsSdk) throw new Error('The card form could not be loaded. Check your connection, then try again.');
        const checkout = stripe.initCheckoutElementsSdk({
          clientSecret: json.clientSecret,
          elementsOptions: { appearance: appearance(), fonts: [{ cssSrc: OUTFIT_CSS }] },
        });
        element = checkout.createPaymentElement({ layout: 'tabs' });
        element.on('ready', () => { if (alive) setReady(true); });
        element.mount(box.current);
        const loaded = await checkout.loadActions();
        if (loaded.type !== 'success') throw new Error(loaded.error?.message || 'The card form could not be loaded. Please try again.');
        if (alive) actions.current = loaded.actions;
      } catch (err) {
        if (alive) { setError(err.message); setFailed(true); }
      }
    })();
    return () => {
      alive = false;
      try { element?.destroy?.(); } catch { /* gone already */ }
    };
  // One registration per window.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !busy && !leaving) onClose?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, leaving, onClose]);

  const pay = async (e) => {
    e.preventDefault();
    const mail = email.trim();
    if (info.needsEmail && !EMAIL_RE.test(mail)) { setError('Enter your email, for your receipt.'); return; }
    if (!actions.current) return;
    setBusy(true);
    setError('');
    try {
      // Paid: Stripe takes the payer on (the window stays busy).
      const result = await actions.current.confirm(info.needsEmail ? { email: mail } : {});
      if (result?.type === 'error') throw new Error(result.error?.message || 'The card payment did not go through. Please check the card and try again.');
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const onStripePage = async () => {
    setBusy(true);
    setError('');
    const json = await open(false);
    if (json.success && json.url) { setLeaving('Taking you to Stripe to pay…'); window.location.href = json.url; return; }
    setError(json.message || 'Stripe’s page could not be opened. Please try again.');
    setBusy(false);
  };

  const body = (
    <div className="ecp-overlay" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy && !leaving) onClose?.(); }}>
      <form className="ecp" role="dialog" aria-modal="true" aria-labelledby="ecp-title" onSubmit={pay} noValidate>
        <div className="ecp-head">
          <span className="ecp-chip"><i className="fas fa-credit-card" aria-hidden="true"></i> Card payment</span>
          <button type="button" className="ecp-x" onClick={onClose} disabled={busy || !!leaving} aria-label="Close">&times;</button>
        </div>
        <h2 id="ecp-title">Pay {peso(info.amount)} by card</h2>
        <p className="ecp-sub">{eventTitle}{info.people ? ` · ${info.people}` : ''}</p>
        {note && <p className="ecp-note"><i className="fas fa-circle-check" aria-hidden="true"></i> {note}</p>}

        {leaving ? (
          <div className="ecp-leaving"><span className="ecp-spinner" aria-hidden="true"></span>{leaving}</div>
        ) : (
          <>
            {!failed && (
              <div className={`ecp-cardbox ${ready ? 'is-ready' : ''}`}>
                {/* Stripe's own box: Stripe empties it when it mounts, so React puts nothing inside. */}
                <div ref={box} className="ecp-cardmount" />
                {!ready && <span className="ecp-spinner" aria-label="Loading the card form"></span>}
              </div>
            )}
            {!failed && info.needsEmail && (
              <label className="ecp-field">
                <span>Email, for your receipt</span>
                <input type="email" autoComplete="email" value={email} maxLength={200} disabled={busy}
                  onChange={(e) => { setEmail(e.target.value); setError(''); }} />
              </label>
            )}
            {info.test && !failed && <p className="ecp-test">Test mode: no real money moves. Use card 4242 4242 4242 4242, any future date and any 3-digit CVC.</p>}
            {error && <p className="ecp-error" role="alert">{error}</p>}
            {failed ? (
              <div className="ecp-actions">
                <button type="button" className="ecp-btn is-quiet" onClick={onClose} disabled={busy}>Pay later</button>
                <button type="button" className="ecp-btn is-primary" onClick={onStripePage} disabled={busy}>Pay on Stripe&apos;s page instead</button>
              </div>
            ) : (
              <>
                <button type="submit" className="ecp-btn is-primary is-wide" disabled={busy || !ready}><Lock />{busy ? 'Paying…' : `Pay ${peso(info.amount)}`}</button>
                <div className="ecp-foot">
                  <button type="button" className="ecp-btn is-quiet" onClick={onClose} disabled={busy}>Pay later</button>
                  <span className="ecp-secure"><Lock />The card fields are Stripe&apos;s. You&apos;re marked paid as soon as it goes through.</span>
                </div>
              </>
            )}
          </>
        )}
      </form>
    </div>
  );
  return typeof document === 'undefined' ? null : createPortal(body, document.body);
}
