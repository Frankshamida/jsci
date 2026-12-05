'use client';

// ---- Pay for an event registration by GCash, Maya or QR Ph, through HitPay ----
//
// The same moments as EventCardPay: right after a registration that chose the
// event's "GCash · Maya · QR Ph" channel is saved, and from "Pay by GCash, Maya
// or QR Ph" on a registration still waiting for payment. It asks
// /api/events/hitpay/checkout for HitPay's page covering what the booking owes,
// shows the amount, and sends the payer there. HitPay sends them back through
// /api/hitpay/return, which marks the booking Paid and returns them to the page
// they were on with ?wallet=paid. Closing the window leaves the registration
// waiting for payment; it can be paid later.

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { QRPH_LOGO, WalletMarks } from '@/components/giving/PayMarks';
import './eventCardPay.css';

const peso = (n) => `₱${Number(n || 0).toLocaleString('en-PH', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

// Where HitPay sends the payer back to: this page, without an old flag.
function backHere() {
  try {
    const u = new URL(window.location.href);
    ['card', 'wallet', 'reg'].forEach((k) => u.searchParams.delete(k));
    return `${u.pathname}${u.search}`;
  } catch { return '/'; }
}

const Lock = () => (
  <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path fill="currentColor" d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5Zm-3 8V7a3 3 0 1 1 6 0v3H9Z" /></svg>
);

/**
 * props: registrationId, passToken?, userId?, eventTitle, amount? (a hint
 * until the server answers), onClose(), note?, noteTone? ('ok' | 'warn': a
 * payment that was not finished), backPath? (where HitPay sends the payer
 * back to: this page when left out; null for their Event Pass).
 */
export default function EventWalletPay({ registrationId, passToken = '', userId = '', eventTitle = '', amount: hint = 0, note = '', noteTone = 'ok', backPath, onClose }) {
  const started = useRef(null);
  const [info, setInfo] = useState({ amount: hint, people: '', test: false, url: '', brands: null });
  const [error, setError] = useState('');
  const [leaving, setLeaving] = useState(false);

  const open = () => fetch('/api/events/hitpay/checkout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ registrationId, passToken, userId, back: backPath === null ? '' : (backPath || backHere()) }),
  }).then((r) => r.json().catch(() => ({}))).catch(() => ({ message: 'Could not reach the server. Check your connection, then try again.' }));

  useEffect(() => {
    let alive = true;
    started.current ||= open();
    started.current.then((json) => {
      if (!alive) return;
      if (!json.success || !json.url) { setError(json.message || 'HitPay’s payment page could not be opened. Please try again.'); return; }
      setInfo({ amount: json.amount, people: json.people || '', test: !!json.test, url: json.url, brands: json.brands || null });
    });
    return () => { alive = false; };
  // One registration per window.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !leaving) onClose?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [leaving, onClose]);

  const retry = () => {
    setError('');
    setInfo((i) => ({ ...i, url: '' }));
    started.current = open();
    started.current.then((json) => {
      if (!json.success || !json.url) { setError(json.message || 'HitPay’s payment page could not be opened. Please try again.'); return; }
      setInfo({ amount: json.amount, people: json.people || '', test: !!json.test, url: json.url, brands: json.brands || null });
    });
  };

  const go = () => {
    if (!info.url) return;
    setLeaving(true);
    window.location.href = info.url;
  };

  const body = (
    <div className="ecp-overlay" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget && !leaving) onClose?.(); }}>
      <div className="ecp ecp-wallet" role="dialog" aria-modal="true" aria-labelledby="ewp-title">
        <div className="ecp-head">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <span className="ecp-qrph"><img src={QRPH_LOGO} alt="QR Ph" /></span>
          <WalletMarks brands={info.brands} />
          <button type="button" className="ecp-x" onClick={onClose} disabled={leaving} aria-label="Close">&times;</button>
        </div>
        <h2 id="ewp-title">Pay {peso(info.amount)}</h2>
        <p className="ecp-sub">{eventTitle}{info.people ? ` · ${info.people}` : ''}</p>
        {note && <p className={`ecp-note${noteTone === 'warn' ? ' is-warn' : ''}`} role={noteTone === 'warn' ? 'alert' : undefined}><i className={`fas ${noteTone === 'warn' ? 'fa-circle-exclamation' : 'fa-circle-check'}`} aria-hidden="true"></i> {note}</p>}

        {leaving ? (
          <div className="ecp-leaving"><span className="ecp-spinner" aria-hidden="true"></span>Taking you to HitPay to pay…</div>
        ) : (
          <>
            <ol className="ecp-steps">
              <li><b>GCash:</b> pick GCash on HitPay&apos;s page and approve it in the app.</li>
              <li><b>Maya or any bank app:</b> pick QR Ph and scan the code.</li>
              <li>You come back here, already marked paid. Nothing to upload.</li>
            </ol>
            {info.test && <p className="ecp-test">HitPay sandbox: no real money moves. QR Ph and GCash do not work in HitPay&apos;s sandbox (it says &ldquo;Service is not available&rdquo;). To test, pick Card on HitPay&apos;s page: 4242 4242 4242 4242, any future date, any 3-digit CVC. With live keys, QR Ph and GCash work.</p>}
            {error && <p className="ecp-error" role="alert">{error}</p>}
            {error ? (
              <div className="ecp-actions">
                <button type="button" className="ecp-btn is-quiet" onClick={onClose}>Pay later</button>
                <button type="button" className="ecp-btn is-primary" onClick={retry}>Try again</button>
              </div>
            ) : (
              <>
                <button type="button" className="ecp-btn is-primary is-wide" onClick={go} disabled={!info.url}>
                  {info.url ? <><Lock />Pay {peso(info.amount)} on HitPay</> : <><span className="ecp-spinner is-small" aria-hidden="true"></span>Getting HitPay ready…</>}
                </button>
                <div className="ecp-foot">
                  <button type="button" className="ecp-btn is-quiet" onClick={onClose}>Pay later</button>
                  <span className="ecp-secure"><Lock />HitPay&apos;s own secure page. You&apos;re marked paid as soon as it goes through.</span>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
  return typeof document === 'undefined' ? null : createPortal(body, document.body);
}
