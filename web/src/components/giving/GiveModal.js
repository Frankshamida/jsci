'use client';

// Giving, in a window over the page - kept short, three steps:
//
//   1. How much    (tithes: Tithes or Offering, then the amount;
//                   a donation drive: just the amount)
//   2. Send it     one of the church's accounts from Mode of Payment - its QR,
//                  name and number - to send the money to in GCash, Maya or
//                  the bank app
//   3. Confirm     the reference number from that app's receipt, and an email
//
// Or by card, when the church has Stripe switched on (/api/giving says
// card: true). Step 2 then has two lanes: "Pay now by card" on top, the
// church's accounts ("Send from your app") under it. Step 3 by card is
// Stripe's own card fields inside this window (cardKey, the publishable key,
// is set: CardInWindow), or else a short form that opens Stripe's page.
// Either way Stripe sends the giver back to the gift's receipt, already
// confirmed (lib/givingStripe).
//
// Or by GCash, Maya or QR Ph through HitPay, when it is switched on (/api/giving
// says wallet: true): a tile in the same "Pay now" lane, pictured by QR Ph's
// logo, with the logos of what HitPay's page offers (walletBrands). Step 3 asks
// for an email, then HitPay's own page takes the payment. Paid or not, the
// giver comes back to the page they gave from (/api/hitpay/return adds
// ?give=<token>&wallet=<state>), where this window opens again by itself
// (useGiveReturn): the thank-you when it is paid, "going through" while HitPay
// finishes, or the ways to give again, with the amount kept, when it was not.
// Back with the browser's Back button instead, the same happens.
//
// Then: thank you, a verse, and - for somebody not signed in - one offer of a
// free account to keep track of their giving. Nobody needs an account to give.
//
//   <GiveModal mode="tithes" preset={...} />      Tithes & Offering under the Sunday Service
//                                                  (components/stage TithesStrip), for a signed-in account
//   <GiveButton mode="donation" campaign={drive} /> on a drive's page

import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useViewer } from '@/lib/viewer';
// Signed in (both places below), My giving is the dashboard's page.
import { INSIDE } from '@/lib/insidePaths';
import { PROOF_MAX_BYTES, PROOF_MAX_LABEL, shrinkProofImage } from '@/lib/proofFile';
import { brandsLabel } from '@/lib/payLogos';
import { CardMarks, QrPhMark, QrPhTile, WalletMarks } from './PayMarks';
import {
  CARD_MAX, CARD_MIN, EMAIL_RE, MAX_AMOUNT, MIN_AMOUNT, MY_GIVING_PATH, PRESET_AMOUNTS, STATUSES, TITHE_FUNDS,
  forgetGifts, fundLabel, parseAmount, peso, receiptPath, rememberGift, rememberedGifts, statusLabel, verseFor,
} from '@/lib/giving';
import './giving.css';

// The last step is "Pay" by card or HitPay, "Confirm" for a transfer.
const stepsFor = (instant) => ['How much', 'How to give', instant ? 'Pay' : 'Confirm'];
// GCash, Maya and QR Ph through HitPay (lib/hitpay WALLET_MIN / WALLET_MAX).
export const WALLET_MIN = 20;
export const WALLET_MAX = 999999;
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// The church's accounts and open drives, asked for once per page.
let infoPromise = null;
export const loadGivingInfo = () => {
  infoPromise ||= fetch('/api/giving')
    .then((r) => (r.ok ? r.json() : { methods: [], campaigns: [] }))
    .catch(() => { infoPromise = null; return { methods: [], campaigns: [] }; });
  return infoPromise;
};
// The church's accounts, then "Card" when giving by card is switched on, and
// "GCash · Maya · QR Ph" when HitPay is.
export const CARD_METHOD_ID = 'card';
export const WALLET_METHOD_ID = 'hitpay';
export const loadMethods = () => loadGivingInfo().then((j) => [
  ...(Array.isArray(j.methods) ? j.methods : []),
  ...(j.card ? [{ id: CARD_METHOD_ID, name: 'Card', category: 'card', card: true, test: !!j.cardTest, key: j.cardKey || null, logo_color: '#635bff' }] : []),
  ...(j.wallet ? [{
    id: WALLET_METHOD_ID, name: brandsLabel(j.walletBrands), category: 'hitpay', wallet: true, test: !!j.walletTest,
    brands: Array.isArray(j.walletBrands) ? j.walletBrands : [], logo_color: '#ffffff',
  }] : []),
]);

// ---- Back from HitPay ----
// The giver left for HitPay's page from this page; they come back here, with
// ?give=<the gift's token>&wallet=<state> (or with the browser's Back button,
// which leaves no mark: the token is remembered for half an hour). The window
// for that gift opens again by itself - one window per page.
const PENDING_KEY = 'gv-hitpay-pending';
const PENDING_MS = 30 * 60 * 1000;
const TOKEN_RE = /^[A-Za-z0-9_-]{16,64}$/;
let returnClaimed = false;
const lookups = new Map();
export const lookUpWalletGift = (token, fresh = false) => {
  if (fresh || !lookups.has(token)) {
    lookups.set(token, fetch(`/api/giving/hitpay/status?t=${encodeURIComponent(token)}`, { cache: 'no-store' })
      .then((r) => r.json().catch(() => ({})))
      .catch(() => ({})));
  }
  return lookups.get(token);
};
const readPending = () => {
  try {
    const p = JSON.parse(sessionStorage.getItem(PENDING_KEY) || 'null');
    return p && TOKEN_RE.test(p.token) && Date.now() - Number(p.at) < PENDING_MS ? p : null;
  } catch { return null; }
};
const rememberPending = (token) => {
  try { sessionStorage.setItem(PENDING_KEY, JSON.stringify({ token, path: window.location.pathname, at: Date.now() })); } catch { /* private mode */ }
};
const forgetPending = () => { try { sessionStorage.removeItem(PENDING_KEY); } catch { /* private mode */ } };
// What to tell a giver whose payment was not made.
export const NOT_PAID = {
  open: 'The payment was not finished, so nothing was taken. Try again, or choose another way to give.',
  failed: 'The payment did not go through, so nothing was taken. Try again, or choose another way to give.',
  expired: 'HitPay\u2019s page timed out before it was paid, so nothing was taken. Try again, or choose another way to give.',
  left: 'You came back before paying, so nothing was taken. Pay again, or choose another way to give.',
};

/**
 * [resume, clear] for a Give window host. resume: { token, state, amount,
 * fund, gift, hasAccount, left } once this page is where that gift was given
 * from: a drive's window (mode 'donation') takes its own drive's gifts, a
 * tithes window takes tithes and offerings. off: this host cannot open the
 * window now (not signed in), so it leaves the gift to another.
 */
export function useGiveReturn({ mode, campaignId = '', off = false }) {
  const [resume, setResume] = useState(null);
  useEffect(() => {
    if (off || returnClaimed) return undefined;
    let alive = true;
    const url = new URL(window.location.href);
    let token = url.searchParams.get('give') || '';
    const fromLink = TOKEN_RE.test(token);
    if (!fromLink) {
      const p = readPending();
      token = p && p.path === url.pathname ? p.token : '';
    }
    if (!TOKEN_RE.test(token)) return undefined;
    lookUpWalletGift(token).then((j) => {
      if (!alive || returnClaimed || !j?.success) return;
      const drive = j.campaign?.id || '';
      if (mode === 'donation' ? drive !== campaignId : !!drive) return;
      returnClaimed = true;
      forgetPending();
      if (fromLink) {
        ['give', 'wallet'].forEach((k) => url.searchParams.delete(k));
        window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
      }
      setResume({ token, state: j.state, amount: j.amount, fund: j.fund, gift: j.gift, hasAccount: !!j.hasAccount, left: !fromLink });
    });
    return () => { alive = false; };
  }, [mode, campaignId, off]);
  return [resume, () => setResume(null)];
}

// A card, drawn: the mark for the Card choice (here and on Tithes & Offerings).
export function CardGlyph() {
  return (
    <svg viewBox="0 0 24 24" width="60%" height="60%" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2.5" y="5" width="19" height="14" rx="2.5" /><path d="M2.5 10h19M6.5 15h4" />
    </svg>
  );
}

const Lock = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="4.5" y="10.5" width="15" height="10" rx="2.5" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
  </svg>
);

// A card, drawn: chip, numbers, VISA. Only a picture.
function CardArt({ small = false }) {
  return (
    <span className={`gv-cardart ${small ? 'is-small' : ''}`} aria-hidden="true">
      <span className="gv-cardart-ring"></span>
      <span className="gv-cardart-chip"></span>
      {small ? <span className="gv-cardart-line"></span> : (
        <>
          <svg className="gv-cardart-wave" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M8 7.5a6 6 0 0 1 0 9M12 5a9.5 9.5 0 0 1 0 14M4.5 9.5a3 3 0 0 1 0 5" /></svg>
          <span className="gv-cardart-num">•••• •••• •••• ••••</span>
          <span className="gv-cardart-name">YOUR CARD</span>
          <span className="gv-cardart-brand">VISA</span>
        </>
      )}
    </span>
  );
}

// Stripe's card fields take the window's own colours and type.
function stripeAppearance(el) {
  const css = el ? getComputedStyle(el) : null;
  const v = (name, fallback) => (css?.getPropertyValue(name) || '').trim() || fallback;
  const dark = v('--gv-card', '#ffffff').toLowerCase() !== '#ffffff';
  return {
    theme: dark ? 'night' : 'stripe',
    variables: {
      colorPrimary: dark ? '#ffc300' : '#926c15',
      colorBackground: v('--gv-input', '#ffffff'),
      colorText: v('--gv-ink', '#1f1f2b'),
      colorTextSecondary: v('--gv-muted', '#6b6b76'),
      colorDanger: dark ? '#f87171' : '#b91c1c',
      fontFamily: 'Outfit, system-ui, sans-serif',
      fontSizeBase: '15px',
      borderRadius: '12px',
    },
    rules: {
      '.Input': { border: `1.5px solid ${v('--gv-line-strong', 'rgba(26, 26, 46, 0.2)')}`, boxShadow: 'none', padding: '13px 14px' },
      '.Input:focus': { borderColor: dark ? '#ffc300' : '#c9980b', boxShadow: `0 0 0 3px ${v('--gv-focus', 'rgba(201, 152, 11, 0.35)')}` },
      '.Label': { fontWeight: '600', color: v('--gv-head', '#1a1a2e') },
    },
  };
}
const OUTFIT_CSS = 'https://fonts.googleapis.com/css2?family=Outfit:wght@400;500;600;700&display=swap';

// ---- Step 3 by card: Stripe's own card fields, inside this window ----
// The card number, expiry and CVC boxes are Stripe's (frames from
// js.stripe.com): what is typed in them goes to Stripe, never to this site.
// A Checkout Session (ui_mode "elements") is opened as the step opens; a
// guest's email and name are put on it as they press Pay; Stripe then takes
// the giver to the gift's receipt.
function CardInWindow({ pk, test, amount, forLabel, gift, viewer, busy, setBusy, onBack, onFallback, headRef }) {
  const signedIn = !!viewer;
  const box = useRef(null);
  const started = useRef(null); // the session, asked for once (React may run the effect twice)
  const actions = useRef(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    let element = null;
    started.current ||= fetch('/api/giving/stripe/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...gift, email: viewer?.email || '', userId: viewer?.id || '', inWindow: true }),
    }).then((r) => r.json().catch(() => ({}))).catch(() => ({}));
    (async () => {
      try {
        const json = await started.current;
        if (!json.success || !json.clientSecret) throw new Error(json.message || 'The card form could not be opened. Please try again.');
        const { loadStripe } = await import('@stripe/stripe-js');
        const stripe = await loadStripe(pk).catch(() => null); // blocked or offline: the plain message below
        if (!alive) return;
        if (!stripe?.initCheckoutElementsSdk) throw new Error('The card form could not be loaded. Check your connection, then try again.');
        const checkout = stripe.initCheckoutElementsSdk({
          clientSecret: json.clientSecret,
          elementsOptions: { appearance: stripeAppearance(box.current), fonts: [{ cssSrc: OUTFIT_CSS }] },
        });
        element = checkout.createPaymentElement({ layout: 'tabs' });
        element.on('ready', () => { if (alive) setReady(true); });
        element.mount(box.current);
        const loaded = await checkout.loadActions();
        if (loaded.type !== 'success') throw new Error(loaded.error?.message || 'The card form could not be loaded. Please try again.');
        if (alive) actions.current = { act: loaded.actions, sessionId: json.sessionId, token: json.token };
      } catch (err) {
        if (alive) { setError(err.message); setFailed(true); }
      }
    })();
    return () => {
      alive = false;
      try { element?.destroy?.(); } catch { /* gone already */ }
    };
  // The gift is fixed while this step is open.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pay = async (e) => {
    e.preventDefault();
    const mail = (viewer?.email || email).trim();
    if (!signedIn && !EMAIL_RE.test(mail)) { setError('Enter your email, for your receipt.'); return; }
    const open = actions.current;
    if (!open) return;
    setBusy(true);
    setError('');
    try {
      if (!signedIn) {
        const res = await fetch('/api/giving/stripe/checkout', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId: open.sessionId, token: open.token, email: mail, name: name.trim() }),
        });
        const json = await res.json().catch(() => ({}));
        if (!json.success) throw new Error(json.message || 'Your details could not be added. Please try again.');
        rememberGift(open.token);
      }
      // Paid: Stripe takes the giver to the receipt (the window stays busy).
      const result = await open.act.confirm(signedIn ? {} : { email: mail });
      if (result?.type === 'error') throw new Error(result.error?.message || 'The card payment did not go through. Please check the card and try again.');
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={pay} noValidate>
      <h2 ref={headRef} tabIndex={-1}>Pay {peso(amount)} by card</h2>
      <p className="gv-sub">{forLabel}.</p>
      {!failed && (
        <div className={`gv-cardbox ${ready ? 'is-ready' : ''}`}>
          {/* Stripe's own box: Stripe empties it when it mounts, so React puts nothing inside. */}
          <div ref={box} className="gv-cardmount" />
          {!ready && <span className="gv-spinner" aria-label="Loading the card form"></span>}
        </div>
      )}
      {failed ? null : signedIn ? (
        <p className="gv-hint">Your receipt goes to {viewer.email}.</p>
      ) : (
        <div className="gv-two gv-section">
          <div>
            <label className="gv-label" htmlFor="gv-cw-name">Your name <em>optional</em></label>
            <input id="gv-cw-name" className="gv-input" autoComplete="name" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} disabled={busy} />
          </div>
          <div>
            <label className="gv-label" htmlFor="gv-cw-email">Email, for your receipt</label>
            <input id="gv-cw-email" className="gv-input" type="email" autoComplete="email" value={email} maxLength={200} onChange={(e) => { setEmail(e.target.value); setError(''); }} disabled={busy} />
          </div>
        </div>
      )}
      {test && !failed && <p className="gv-banner warn gv-cardtest">Test mode: no real money moves. Use card 4242 4242 4242 4242, any future date and any 3-digit CVC.</p>}
      {error && <p className="gv-error" role="alert">{error}</p>}
      {failed ? (
        <div className="gv-actions is-split">
          <button type="button" className="gv-btn is-quiet" onClick={onBack}>Back</button>
          <button type="button" className="gv-btn is-primary" onClick={onFallback}>Pay on Stripe&apos;s page instead</button>
        </div>
      ) : (
        <>
          <button type="submit" className="gv-btn is-primary is-wide gv-paybtn" disabled={busy || !ready}><Lock />{busy ? 'Paying…' : `Pay ${peso(amount)}`}</button>
          <div className="gv-payfoot">
            <button type="button" className="gv-btn is-quiet" onClick={onBack} disabled={busy}>Back</button>
            <span className="gv-secure-note"><Lock />The card fields are Stripe&apos;s, inside this window</span>
          </div>
        </>
      )}
    </form>
  );
}

function CopyButton({ text }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); } catch { /* shown anyway */ }
    setDone(true);
    setTimeout(() => setDone(false), 1500);
  };
  return <button type="button" className="gv-copy" onClick={copy} aria-live="polite">{done ? 'Copied' : 'Copy'}</button>;
}

function MethodLogo({ method }) {
  return (
    <span className={`gv-logo${method.wallet ? ' is-wallet' : ''}`} style={{ background: method.logo_url || method.wallet ? '#fff' : method.logo_color || '#1e3a8a' }} aria-hidden="true">
      {method.card ? <CardGlyph /> : method.wallet ? <QrPhMark /> : method.logo_url ? <img src={method.logo_url} alt="" /> : String(method.name || '?').trim().charAt(0).toUpperCase()}
    </span>
  );
}

// ---- Thank you, and (once) the offer of an account ----
function ThankYou({ gift, hasAccount, signedIn, giverName, onClose }) {
  const verse = verseFor(gift.receipt_no);
  const first = String(giverName || '').trim().split(/\s+/)[0];
  const [offer, setOffer] = useState(hasAccount ? 'exists' : 'ask'); // ask | form | made | declined | exists
  const [names, setNames] = useState(() => {
    const parts = String(giverName || '').trim().split(/\s+/).filter(Boolean);
    return { firstname: parts.length > 1 ? parts.slice(0, -1).join(' ') : parts[0] || '', lastname: parts.length > 1 ? parts[parts.length - 1] : '' };
  });
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const top = useRef(null);
  useEffect(() => { top.current?.focus(); }, []);
  const isDonation = gift.fund === 'Donation';

  const makeAccount = async (e) => {
    e.preventDefault();
    if (!names.firstname.trim() || !names.lastname.trim()) { setError('Please enter your first and last name.'); return; }
    if (password.length < 8) { setError('Your password needs at least 8 characters.'); return; }
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/giving/account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: gift.token, tokens: rememberedGifts(), ...names, password }),
      });
      const json = await res.json().catch(() => ({}));
      if (json.code === 'exists') { setOffer('exists'); return; }
      if (!json.success) throw new Error(json.message || 'Your account could not be made.');
      try {
        sessionStorage.setItem('userData', JSON.stringify(json.data));
        localStorage.setItem('userData', JSON.stringify(json.data));
      } catch { /* signed in for this page only */ }
      forgetGifts([gift.token]);
      window.dispatchEvent(new Event('viewer-change'));
      setOffer('made');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="gv-done">
      <div className="gv-done-mark" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
      </div>
      <h2 ref={top} tabIndex={-1}>Thank you{first ? `, ${first}` : ''}!</h2>
      <p className="gv-sub">
        We have your {peso(gift.amount)} {isDonation ? `for ${gift.campaign_title || 'the drive'}` : `for ${gift.fund}`}.
        {' '}We will email you when it is confirmed{isDonation ? ' - then it is counted in the jar' : ''}.
      </p>

      <div className="gv-receipt-mini">
        <dl className="gv-rows">
          <div><dt>Amount</dt><dd>{peso(gift.amount)}</dd></div>
          <div><dt>For</dt><dd>{fundLabel(gift)}</dd></div>
          <div><dt>Reference</dt><dd className="gv-mono">{gift.reference_no}</dd></div>
          <div><dt>Status</dt><dd><span className={`gv-status ${STATUSES[gift.status]?.tone || 'warn'}`}>{statusLabel(gift.status)}</span></dd></div>
        </dl>
        <a href={receiptPath(gift.token)} target="_blank" rel="noopener noreferrer">View receipt</a>
      </div>

      <blockquote className="gv-verse">
        &ldquo;{verse.text}&rdquo;
        <cite>{verse.ref}</cite>
      </blockquote>

      {signedIn ? (
        <div className="gv-actions is-center">
          <a href={INSIDE.myGiving} className="gv-btn">My giving</a>
          <button type="button" className="gv-btn is-primary" onClick={onClose}>Done</button>
        </div>
      ) : (
        <div className="gv-offer" aria-live="polite">
          {offer === 'ask' && (
            <>
              <h3>Keep track of your giving?</h3>
              <p>A free account keeps every gift and its receipt in one place.</p>
              <div className="gv-actions">
                <button type="button" className="gv-btn is-primary" onClick={() => setOffer('form')}>Yes, please</button>
                <button type="button" className="gv-btn is-quiet" onClick={() => setOffer('declined')}>No, thanks</button>
              </div>
            </>
          )}
          {offer === 'form' && (
            <form onSubmit={makeAccount} noValidate>
              <h3>Your free account</h3>
              <p>With {gift.donor_email}. Choose a password, and you are signed in.</p>
              <div className="gv-two">
                <div>
                  <label className="gv-label" htmlFor="gv-acc-first">First name</label>
                  <input id="gv-acc-first" className="gv-input" autoComplete="given-name" value={names.firstname} maxLength={60} onChange={(e) => setNames((n) => ({ ...n, firstname: e.target.value }))} />
                </div>
                <div>
                  <label className="gv-label" htmlFor="gv-acc-last">Last name</label>
                  <input id="gv-acc-last" className="gv-input" autoComplete="family-name" value={names.lastname} maxLength={60} onChange={(e) => setNames((n) => ({ ...n, lastname: e.target.value }))} />
                </div>
              </div>
              <div className="gv-section">
                <label className="gv-label" htmlFor="gv-acc-pass">Password <em>8 characters or more</em></label>
                <div className="gv-pass">
                  <input id="gv-acc-pass" className="gv-input" type={show ? 'text' : 'password'} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
                  <button type="button" onClick={() => setShow((v) => !v)}>{show ? 'Hide' : 'Show'}</button>
                </div>
              </div>
              {error && <p className="gv-error" role="alert">{error}</p>}
              <div className="gv-actions">
                <button type="submit" className="gv-btn is-primary" disabled={busy}>{busy ? 'Making it…' : 'Make my account'}</button>
                <button type="button" className="gv-btn is-quiet" onClick={() => setOffer('declined')} disabled={busy}>Not now</button>
              </div>
            </form>
          )}
          {offer === 'made' && (
            <>
              <h3>Your account is ready{names.firstname ? `, ${names.firstname.trim().split(/\s+/)[0]}` : ''}</h3>
              <p>You are signed in, and this gift is in My giving.</p>
              <div className="gv-actions">
                <a href={INSIDE.myGiving} className="gv-btn">My giving</a>
                <button type="button" className="gv-btn is-primary" onClick={onClose}>Done</button>
              </div>
            </>
          )}
          {offer === 'exists' && (
            <>
              <h3>You already have an account</h3>
              <p>Sign in, and this gift joins the others in My giving.</p>
              <div className="gv-actions">
                <a href={`/login?next=${encodeURIComponent(MY_GIVING_PATH)}&email=${encodeURIComponent(gift.donor_email || '')}`} className="gv-btn is-primary">Sign in</a>
                <button type="button" className="gv-btn is-quiet" onClick={onClose}>Not now</button>
              </div>
            </>
          )}
          {offer === 'declined' && (
            <>
              <h3>God bless you!</h3>
              <p>Your receipt number is {gift.receipt_no}, in case you ever need to ask us about it.</p>
              <div className="gv-actions">
                <button type="button" className="gv-btn is-primary" onClick={onClose}>Done</button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

// ---- The three steps ----
// preset { fund, amount, methodId }: chosen already (the dashboard's Tithes &
// Offerings page), so the window opens at "Send it".
// resume: back from HitPay (useGiveReturn) - the thank-you when it was paid,
// "going through" while HitPay finishes, else step 2 again with the amount.
function GiveForm({ mode, campaign, preset = null, resume = null, onClose, onBusy, onGiven }) {
  const { viewer } = useViewer();
  const isDonation = mode === 'donation';
  const back = resume && resume.state !== 'paid' ? resume : null;
  const start = back ? { fund: back.fund, amount: back.amount, methodId: WALLET_METHOD_ID } : preset;
  const [methods, setMethods] = useState(null);
  const [step, setStep] = useState(start?.amount && start?.methodId ? 1 : 0);
  const [fund, setFund] = useState(TITHE_FUNDS.includes(start?.fund) ? start.fund : 'Tithes');
  const [amountText, setAmountText] = useState(start?.amount ? String(start.amount) : '');
  const [custom, setCustom] = useState(!!start?.amount && !PRESET_AMOUNTS.includes(Number(start.amount)));
  const [methodId, setMethodId] = useState(start?.methodId || '');
  const [reference, setReference] = useState('');
  const [proof, setProof] = useState(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [error, setError] = useState(back && back.state !== 'processing' ? (back.left ? NOT_PAID.left : NOT_PAID[back.state] || NOT_PAID.open) : '');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(resume?.state === 'paid' && resume.gift ? { gift: resume.gift, hasAccount: resume.hasAccount, signedIn: null } : null);
  // A HitPay payment still going through: its token, until HitPay says.
  const [waiting, setWaiting] = useState(back?.state === 'processing' ? back.token : '');
  const [slow, setSlow] = useState(false);
  const [cardPage, setCardPage] = useState(false); // the card form inside the window failed: Stripe's page instead
  const head = useRef(null);
  const moved = useRef(false);
  const walletToken = useRef('');
  const givenRef = useRef(onGiven);
  givenRef.current = onGiven;

  // Paid on HitPay: the page's jar drops its hearts once the window closes.
  useEffect(() => {
    if (resume?.state === 'paid' && resume.gift) onGiven?.(resume.gift);
  // Once, for the gift it opened with.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Still going through: ask again every few seconds, for about a minute.
  useEffect(() => {
    if (!waiting) return undefined;
    let alive = true;
    let tries = 0;
    let timer = null;
    const ask = async () => {
      tries += 1;
      const j = await lookUpWalletGift(waiting, true);
      if (!alive) return;
      if (j?.success && j.state === 'paid' && j.gift) {
        setWaiting('');
        setDone({ gift: j.gift, hasAccount: !!j.hasAccount, signedIn: null });
        givenRef.current?.(j.gift);
        return;
      }
      if (j?.success && ['open', 'failed', 'expired'].includes(j.state)) {
        setWaiting('');
        setError(NOT_PAID[j.state]);
        return;
      }
      if (tries >= 20) { setSlow(true); return; }
      timer = setTimeout(ask, 3000);
    };
    timer = setTimeout(ask, 1500);
    return () => { alive = false; clearTimeout(timer); };
  }, [waiting]);

  // Back with the browser's Back button, the page as it was left (the
  // window still "opening HitPay"): ask how it went.
  useEffect(() => {
    const onShow = (e) => {
      if (!e.persisted || !walletToken.current) return;
      setBusy(false);
      const token = walletToken.current;
      lookUpWalletGift(token, true).then((j) => {
        if (!j?.success) return;
        forgetPending();
        if (j.state === 'paid' && j.gift) { setDone({ gift: j.gift, hasAccount: !!j.hasAccount, signedIn: null }); givenRef.current?.(j.gift); }
        else if (j.state === 'processing') setWaiting(token);
        else setError(NOT_PAID.left);
      });
    };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, []);

  useEffect(() => {
    let alive = true;
    loadMethods().then((m) => {
      if (!alive) return;
      setMethods(m);
      if (m.length === 1) setMethodId(m[0].id);
    });
    return () => { alive = false; };
  }, []);
  useEffect(() => { if (moved.current) head.current?.focus(); }, [step]);
  useEffect(() => { onBusy?.(busy); }, [busy, onBusy]);

  const amount = parseAmount(amountText);
  const method = (methods || []).find((m) => m.id === methodId) || null;
  const cardMethod = (methods || []).find((m) => m.card) || null;
  const walletMethod = (methods || []).find((m) => m.wallet) || null;
  const payNow = !!(cardMethod || walletMethod);
  const instant = !!(method?.card || method?.wallet);
  const apps = (methods || []).filter((m) => !m.card && !m.wallet);
  const pick = (id) => { setMethodId(id); setError(''); };
  const forLabel = isDonation ? campaign?.title : fund;
  const signedIn = !!viewer;
  const go = (n) => { moved.current = true; setError(''); setStep(n); };

  const next = () => {
    if (step === 0) {
      if (!amount || amount < MIN_AMOUNT) { setError('Choose or type an amount.'); return; }
      if (amount > MAX_AMOUNT) { setError(`For more than ${peso(MAX_AMOUNT)}, please message the church office.`); return; }
      go(1);
    } else if (step === 1) {
      if (!method) { setError('Choose where you are sending it.'); return; }
      if (method.card && amount < CARD_MIN) { setError(`By card, the smallest gift is ${peso(CARD_MIN)}. For less, choose GCash or Maya.`); return; }
      if (method.card && amount > CARD_MAX) { setError(`By card, one gift can be up to ${peso(CARD_MAX)}. For more, choose the bank.`); return; }
      if (method.wallet && amount < WALLET_MIN) { setError(`Through GCash, Maya or QR Ph, the smallest gift is ${peso(WALLET_MIN)}.`); return; }
      if (method.wallet && amount > WALLET_MAX) { setError(`Through GCash, Maya or QR Ph, one gift can be up to ${peso(WALLET_MAX)}. For more, choose the bank.`); return; }
      go(2);
    }
  };

  // By card: Stripe's checkout page takes it from here, and sends the giver
  // back to the receipt. The window stays busy while the page changes.
  const payByCard = async (e) => {
    e.preventDefault();
    const mail = (viewer?.email || email).trim();
    if (!EMAIL_RE.test(mail)) { setError('Enter your email, for your receipt.'); return; }
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/giving/stripe/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: String(amount),
          fund: isDonation ? 'Donation' : fund,
          campaignId: isDonation ? campaign.id : '',
          name: signedIn ? '' : name.trim(),
          email: mail,
          userId: viewer?.id || '',
          back: `${window.location.pathname}${window.location.search}${window.location.hash}`,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!json.success || !json.url) throw new Error(json.message || 'The card payment page could not be opened. Please try again.');
      if (!signedIn) rememberGift(json.token);
      window.location.assign(json.url);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  // By GCash, Maya or QR Ph: HitPay's page takes it from here, and sends the
  // giver back to this page (through /api/hitpay/return), where the window
  // opens again to say how it went.
  const payByWallet = async (e) => {
    e.preventDefault();
    const mail = (viewer?.email || email).trim();
    if (!EMAIL_RE.test(mail)) { setError('Enter your email, for your receipt.'); return; }
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/giving/hitpay/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: String(amount),
          fund: isDonation ? 'Donation' : fund,
          campaignId: isDonation ? campaign.id : '',
          name: signedIn ? '' : name.trim(),
          email: mail,
          userId: viewer?.id || '',
          // Paid or not, HitPay brings the giver back to this page.
          back: `${window.location.pathname}${window.location.search}${window.location.hash}`,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!json.success || !json.url) throw new Error(json.message || 'HitPay\u2019s payment page could not be opened. Please try again.');
      if (!signedIn) rememberGift(json.token);
      walletToken.current = json.token;
      rememberPending(json.token);
      window.location.assign(json.url);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const pickProof = async (file) => {
    setError('');
    if (!file) { setProof(null); return; }
    const small = await shrinkProofImage(file);
    if (small.size > PROOF_MAX_BYTES) { setError(`That file is larger than ${PROOF_MAX_LABEL}. Leave it out, or try a smaller one.`); return; }
    setProof(small);
  };

  const submit = async (e) => {
    e.preventDefault();
    const ref = reference.trim();
    const mail = (viewer?.email || email).trim();
    if (ref.length < 4) { setError(`Enter the reference number from your ${method?.name || ''} receipt.`); return; }
    if (!EMAIL_RE.test(mail)) { setError('Enter your email, so we can tell you when it is confirmed.'); return; }
    setBusy(true);
    setError('');
    try {
      const fields = {
        amount: String(amount),
        fund: isDonation ? 'Donation' : fund,
        campaignId: isDonation ? campaign.id : '',
        methodId,
        reference: ref,
        name: signedIn ? '' : name.trim(),
        email: mail,
        userId: viewer?.id || '',
      };
      let res;
      if (proof) {
        const form = new FormData();
        Object.entries(fields).forEach(([k, v]) => form.append(k, v));
        form.append('proof', proof, proof.name || 'receipt');
        res = await fetch('/api/giving/gifts', { method: 'POST', body: form });
      } else {
        res = await fetch('/api/giving/gifts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(fields) });
      }
      const json = await res.json().catch(() => ({}));
      if (!json.success) throw new Error(json.message || 'It could not be sent. Please try again.');
      if (!signedIn) rememberGift(json.data.token);
      setDone({ gift: json.data, hasAccount: !!json.hasAccount && !signedIn, signedIn });
      onGiven?.(json.data);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return <ThankYou gift={done.gift} hasAccount={done.hasAccount && !signedIn} signedIn={done.signedIn ?? signedIn} giverName={name || done.gift.donor_name || [viewer?.firstname, viewer?.lastname].filter(Boolean).join(' ')} onClose={onClose} />;
  }
  if (waiting) {
    return (
      <div className="gv-done gv-going" aria-live="polite">
        <QrPhTile big brands={walletMethod?.brands} />
        <h2 ref={head} tabIndex={-1}>{slow ? 'Still going through' : 'Your payment is going through'}</h2>
        <p className="gv-sub">
          {slow
            ? 'HitPay has not finished it yet. Your receipt is emailed as soon as it does - you can close this window.'
            : `${peso(amount)} · ${forLabel}. This takes a few seconds.`}
        </p>
        {!slow && <span className="gv-spinner" aria-hidden="true"></span>}
        <div className="gv-actions is-center">
          {slow && <a href={receiptPath(waiting)} className="gv-btn">See the receipt</a>}
          <button type="button" className="gv-btn is-primary" onClick={onClose}>{slow ? 'Close' : 'Close for now'}</button>
        </div>
      </div>
    );
  }
  if (methods === null) return <div className="gv-loading"><span className="gv-spinner" aria-label="Loading"></span></div>;
  if (!methods.length) {
    return (
      <div className="gv-done">
        <h2>Online giving is getting ready</h2>
        <p className="gv-sub">The church&apos;s GCash, Maya and bank accounts are not listed yet. Please give during the service for now.</p>
        <div className="gv-actions is-center"><button type="button" className="gv-btn is-primary" onClick={onClose}>Close</button></div>
      </div>
    );
  }

  const presetOn = (n) => !custom && amount === n;

  return (
    <div>
      <ol className="gv-steps" aria-label="Steps">
        {stepsFor(instant || (!method && payNow && !apps.length)).map((s, i) => (
          <li key={s} className={i === step ? 'on' : i < step ? 'done' : ''} aria-current={i === step ? 'step' : undefined}>{s}</li>
        ))}
      </ol>

      {step === 0 && (
        <div>
          <h2 ref={head} tabIndex={-1}>{isDonation ? `Donate to ${campaign.title}` : 'Tithes & Offering'}</h2>
          {!isDonation && (
            <div className="gv-section">
              <div className="gv-segment" role="group" aria-label="Give">
                {TITHE_FUNDS.map((f) => (
                  <button key={f.key} type="button" aria-pressed={fund === f.key} onClick={() => setFund(f.key)}>{f.label}</button>
                ))}
              </div>
            </div>
          )}
          <div className="gv-section">
            <div className="gv-choices is-amounts" role="group" aria-label="Amount">
              {PRESET_AMOUNTS.map((n) => (
                <button key={n} type="button" className="gv-choice" aria-pressed={presetOn(n)} onClick={() => { setAmountText(String(n)); setCustom(false); setError(''); }}>
                  <strong>{peso(n)}</strong>
                </button>
              ))}
            </div>
            <div className="gv-money">
              <span aria-hidden="true">₱</span>
              <input
                className="gv-input"
                inputMode="decimal"
                aria-label="Other amount, in pesos"
                placeholder="Other amount"
                value={custom ? amountText : ''}
                onChange={(e) => { setAmountText(e.target.value.replace(/[^\d.,]/g, '')); setCustom(true); setError(''); }}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); next(); } }}
              />
            </div>
          </div>
          {error && <p className="gv-error" role="alert">{error}</p>}
          <div className="gv-actions">
            <button type="button" className="gv-btn is-primary is-wide" onClick={next}>{amount ? `Continue with ${peso(amount)}` : 'Continue'}</button>
          </div>
        </div>
      )}

      {step === 1 && (
        <div>
          <h2 ref={head} tabIndex={-1}>Give {peso(amount)}</h2>
          <p className="gv-sub">{forLabel}.{payNow ? '' : ' Choose where to send it:'}</p>
          <div className="gv-section" role="radiogroup" aria-label="How to give">
            {payNow && (
              <>
                <div className="gv-lane"><span>{cardMethod && !walletMethod ? 'Pay now by card' : 'Pay now'}</span><em className="is-ok">Confirmed right away</em></div>
                <div className="gv-paynow">
                  {walletMethod && (
                    <button type="button" role="radio" aria-checked={methodId === walletMethod.id} className="gv-choice gv-cardtile gv-wallettile" onClick={() => pick(walletMethod.id)}>
                      <QrPhTile />
                      <span className="gv-cardtile-text"><strong>{walletMethod.name}</strong><span>Pay in your app. No receipt to upload</span></span>
                      <WalletMarks brands={walletMethod.brands} />
                    </button>
                  )}
                  {cardMethod && (
                    <button type="button" role="radio" aria-checked={methodId === cardMethod.id} className="gv-choice gv-cardtile" onClick={() => pick(cardMethod.id)}>
                      <CardArt small />
                      <span className="gv-cardtile-text"><strong>Debit or credit card</strong><span>Your receipt is emailed right away</span></span>
                      <CardMarks />
                    </button>
                  )}
                </div>
              </>
            )}
            {payNow && apps.length > 0 && <div className="gv-or"><span>or</span></div>}
            {apps.length > 0 && (
              <>
                {payNow && <div className="gv-lane"><span>Send from your app</span><em>The treasurer confirms it</em></div>}
                <div className="gv-methods">
                  {apps.map((m) => (
                    <button key={m.id} type="button" role="radio" aria-checked={methodId === m.id} className="gv-choice gv-method" onClick={() => pick(m.id)}>
                      <MethodLogo method={m} />
                      <strong>{m.name}</strong>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
          {method?.card && (
            <div className="gv-account gv-cardpay">
              <CardArt />
              <div>
                <dl className="gv-rows">
                  <div><dt>Amount</dt><dd>{peso(amount)}</dd></div>
                  <div><dt>For</dt><dd>{forLabel}</dd></div>
                </dl>
                <p className="gv-secure"><Lock />Secured by Stripe. Your card number goes to Stripe, never to this site.</p>
              </div>
            </div>
          )}
          {method?.wallet && (
            <div className="gv-account gv-cardpay gv-walletpay">
              <QrPhTile big brands={method.brands} />
              <div>
                <dl className="gv-rows">
                  <div><dt>Amount</dt><dd>{peso(amount)}</dd></div>
                  <div><dt>For</dt><dd>{forLabel}</dd></div>
                </dl>
                <p className="gv-secure"><Lock />On HitPay&apos;s secure page: pay with GCash, or scan the QR Ph code with Maya or any bank app. Paid or not, you come back here.</p>
              </div>
            </div>
          )}
          {method && !instant && (
            <div className={`gv-account ${method.qr_url ? '' : 'no-qr'}`}>
              {method.qr_url && (
                <a className="gv-qr" href={method.qr_url} target="_blank" rel="noopener noreferrer" aria-label={`Open the ${method.name} QR code to save it`}>
                  <img src={method.qr_url} alt={`${method.name} QR code`} />
                </a>
              )}
              <dl className="gv-rows">
                {method.account_name && <div><dt>Name</dt><dd>{method.account_name}</dd></div>}
                {method.account_number && <div><dt>Number</dt><dd><span className="gv-mono">{method.account_number}</span><CopyButton text={method.account_number} /></dd></div>}
                <div><dt>Amount</dt><dd>{peso(amount)}<CopyButton text={String(amount)} /></dd></div>
              </dl>
            </div>
          )}
          {method && !instant && (
            <p className="gv-hint">
              {method.qr_url ? `Scan the QR in ${method.name}, or send to the number. ` : `Send it from your ${method.category === 'bank' ? 'bank' : method.name} app. `}
              Then come back for step 3.
            </p>
          )}
          {error && <p className="gv-error" role="alert">{error}</p>}
          <div className="gv-actions is-split">
            <button type="button" className="gv-btn is-quiet" onClick={() => go(0)}>Back</button>
            <button type="button" className="gv-btn is-primary" onClick={next}>{instant ? <><Lock />Continue to pay {peso(amount)}</> : method ? 'I have sent it' : 'Continue'}</button>
          </div>
        </div>
      )}

      {step === 2 && method?.card && method.key && !cardPage && (
        <CardInWindow
          pk={method.key}
          test={method.test}
          amount={amount}
          forLabel={forLabel}
          gift={{ amount: String(amount), fund: isDonation ? 'Donation' : fund, campaignId: isDonation ? campaign.id : '' }}
          viewer={viewer}
          busy={busy}
          setBusy={setBusy}
          headRef={head}
          onBack={() => go(1)}
          onFallback={() => setCardPage(true)}
        />
      )}

      {step === 2 && method?.card && (!method.key || cardPage) && (
        <form onSubmit={payByCard} noValidate>
          <h2 ref={head} tabIndex={-1}>Pay by card</h2>
          <p className="gv-sub">{peso(amount)} · {forLabel}</p>
          {signedIn ? (
            <p className="gv-hint">Your receipt goes to {viewer.email}.</p>
          ) : (
            <div className="gv-two gv-section">
              <div>
                <label className="gv-label" htmlFor="gv-card-email">Email</label>
                <input id="gv-card-email" className="gv-input" type="email" autoComplete="email" value={email} maxLength={200} onChange={(e) => { setEmail(e.target.value); setError(''); }} placeholder="For your receipt" />
              </div>
              <div>
                <label className="gv-label" htmlFor="gv-card-name">Name <em>optional</em></label>
                <input id="gv-card-name" className="gv-input" autoComplete="name" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
              </div>
            </div>
          )}
          {method.test && (
            <p className="gv-banner warn gv-cardtest">Test mode: no real money moves. Use card 4242 4242 4242 4242, any future date and any 3-digit CVC.</p>
          )}
          {error && <p className="gv-error" role="alert">{error}</p>}
          <div className="gv-actions is-split">
            <button type="button" className="gv-btn is-quiet" onClick={() => go(1)} disabled={busy}>Back</button>
            <button type="submit" className="gv-btn is-primary" disabled={busy}>{busy ? 'Opening Stripe…' : `Pay ${peso(amount)} by card`}</button>
          </div>
        </form>
      )}

      {step === 2 && method?.wallet && (
        <form onSubmit={payByWallet} noValidate>
          <h2 ref={head} tabIndex={-1}>Pay by {method.name}</h2>
          <p className="gv-sub">{peso(amount)} · {forLabel}</p>
          {signedIn ? (
            <p className="gv-hint">Your receipt goes to {viewer.email}.</p>
          ) : (
            <div className="gv-two gv-section">
              <div>
                <label className="gv-label" htmlFor="gv-wallet-email">Email</label>
                <input id="gv-wallet-email" className="gv-input" type="email" autoComplete="email" value={email} maxLength={200} onChange={(e) => { setEmail(e.target.value); setError(''); }} placeholder="For your receipt" />
              </div>
              <div>
                <label className="gv-label" htmlFor="gv-wallet-name">Name <em>optional</em></label>
                <input id="gv-wallet-name" className="gv-input" autoComplete="name" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
              </div>
            </div>
          )}
          <p className="gv-hint">HitPay&apos;s page opens next. Pick GCash, or Maya / your bank app to scan the QR Ph code, and pay there.</p>
          {method.test && (
            <p className="gv-banner warn gv-cardtest">HitPay sandbox: no real money moves. QR Ph and GCash do not work in HitPay&apos;s sandbox (it says &ldquo;Service is not available&rdquo;). To test, pick Card on HitPay&apos;s page: 4242 4242 4242 4242, any future date, any 3-digit CVC. With live keys, QR Ph and GCash work.</p>
          )}
          {error && <p className="gv-error" role="alert">{error}</p>}
          <div className="gv-actions is-split">
            <button type="button" className="gv-btn is-quiet" onClick={() => go(1)} disabled={busy}>Back</button>
            <button type="submit" className="gv-btn is-primary" disabled={busy}>{busy ? 'Opening HitPay…' : <><Lock />Pay {peso(amount)}</>}</button>
          </div>
        </form>
      )}

      {step === 2 && !instant && (
        <form onSubmit={submit} noValidate>
          <h2 ref={head} tabIndex={-1}>Almost done</h2>
          <p className="gv-sub">{peso(amount)} · {forLabel} · {method?.name}</p>
          <div className="gv-section">
            <label className="gv-label" htmlFor="gv-ref">Reference number</label>
            <input id="gv-ref" className="gv-input gv-mono" value={reference} maxLength={40} autoComplete="off" spellCheck={false} onChange={(e) => { setReference(e.target.value); setError(''); }} placeholder={`From your ${method?.name || ''} receipt`} />
          </div>
          {!signedIn && (
            <div className="gv-two gv-section">
              <div>
                <label className="gv-label" htmlFor="gv-email">Email</label>
                <input id="gv-email" className="gv-input" type="email" autoComplete="email" value={email} maxLength={200} onChange={(e) => { setEmail(e.target.value); setError(''); }} placeholder="For your receipt" />
              </div>
              <div>
                <label className="gv-label" htmlFor="gv-name">Name <em>optional</em></label>
                <input id="gv-name" className="gv-input" autoComplete="name" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
              </div>
            </div>
          )}
          <label className="gv-file">
            <input type="file" accept="image/*,.pdf,application/pdf" onChange={(e) => pickProof(e.target.files?.[0] || null)} />
            <span>{proof ? `Screenshot: ${proof.name}` : 'Add a screenshot of the receipt (optional)'}</span>
          </label>
          {error && <p className="gv-error" role="alert">{error}</p>}
          <div className="gv-actions is-split">
            <button type="button" className="gv-btn is-quiet" onClick={() => go(1)} disabled={busy}>Back</button>
            <button type="submit" className="gv-btn is-primary" disabled={busy}>{busy ? 'Sending…' : 'Send'}</button>
          </div>
        </form>
      )}
    </div>
  );
}

// ---- The window ----
export function GiveModal({ mode, campaign = null, preset = null, resume = null, onClose, onGiven }) {
  const box = useRef(null);
  const titleId = useId();
  const busy = useRef(false);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const before = document.activeElement;
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    setTimeout(() => box.current?.querySelector('.gv-steps + div h2, h2')?.focus?.(), 60);
    const onKey = (e) => {
      if (e.key === 'Escape' && !busy.current) { closeRef.current?.(); return; }
      if (e.key !== 'Tab' || !box.current) return;
      const all = [...box.current.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      if (!all.length) return;
      const [a, z] = [all[0], all[all.length - 1]];
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      before?.focus?.();
    };
  }, []);

  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="gv-theme gv-modal-root">
      <div className="gv-overlay" aria-hidden="true"></div>
      <div ref={box} className="gv-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <span id={titleId} className="gv-visually-hidden">{mode === 'donation' ? `Donate to ${campaign?.title}` : 'Give your tithes and offerings'}</span>
        <button type="button" className="gv-x" onClick={() => { if (!busy.current) onClose(); }} aria-label="Close">×</button>
        <GiveForm mode={mode} campaign={campaign} preset={preset} resume={resume} onClose={onClose} onBusy={(b) => { busy.current = b; }} onGiven={onGiven} />
      </div>
    </div>,
    document.body,
  );
}

// onGiven(gift): called once the window closes after a gift was sent - the
// page's jar drops hearts for the giver (components/giving/GivingJar
// replayJar). It still shows only confirmed donations.
// Back from HitPay for this drive (useGiveReturn), its window opens by itself.
export function GiveButton({ mode, campaign = null, className = 'gv-btn is-primary', onGiven, children }) {
  const [open, setOpen] = useState(false);
  const [resume, clearResume] = useGiveReturn({ mode, campaignId: campaign?.id || '' });
  const given = useRef(null);
  const close = () => {
    setOpen(false);
    clearResume();
    const gift = given.current;
    given.current = null;
    if (gift) onGiven?.(gift);
  };
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>{children}</button>
      {(open || resume) && <GiveModal mode={mode} campaign={campaign} resume={open ? null : resume} onClose={close} onGiven={(g) => { given.current = g; }} />}
    </>
  );
}
