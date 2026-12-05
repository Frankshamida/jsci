'use client';

// "Add a gift from its receipt" - in My giving and on a drive's page.
//
// Upload the Gift QR saved from a receipt, or a screenshot of the receipt:
// the QR is read in the browser (lib/readQrImage - nothing is uploaded), the
// gift is looked up by the link in it, and shown. Signed in, "Add to My
// giving" links it to the account - only when the account's email is the one
// the gift was sent with (/api/giving/claim). No QR to hand? Type the receipt
// number and that email instead.

import { useRef, useState } from 'react';
import './giftFromPicture.css';
import { jarPath, receiptPath } from '@/lib/giving';
import { useViewer } from '@/lib/viewer';
import { giftReceiptStatus, receiptDate, receiptMoney } from '@/lib/receiptKit';

const TOKEN_RE = /^[A-Za-z0-9_-]{16,64}$/;
const NOT_GIFT = "That QR isn't from one of our giving receipts. An Event Pass is checked in Check my registration, under Events.";
const NO_QR = "We couldn't find a QR in that picture. Try the saved Gift QR, a clearer screenshot, or type the receipt number.";

// The gift's token, from the QR's text: the receipt link, or a jar link.
function tokenFrom(text) {
  const raw = String(text || '').trim();
  try {
    const url = new URL(raw, window.location.origin);
    const m = url.pathname.match(/\/giving\/receipt\/([A-Za-z0-9_-]{16,64})\/?$/);
    if (m) return m[1];
    const gift = url.searchParams.get('gift');
    if (gift && TOKEN_RE.test(gift) && url.pathname.startsWith('/donation')) return gift;
  } catch { /* not a link */ }
  return '';
}

const HEADLINE = {
  successful: 'This gift is real',
  pending: 'This gift is waiting to be confirmed',
  failed: "This gift wasn't found in the church's account",
  refunded: 'This gift was given back',
};

export default function GiftFromPicture({ viewer: given, onAdded, startOpen = true }) {
  // The signed-in account: given by My giving, read here on a drive's page.
  const { viewer: mine } = useViewer();
  const viewer = given === undefined ? mine : given;
  const [open, setOpen] = useState(startOpen);
  const [phase, setPhase] = useState('pick'); // pick | reading | found
  const [fileName, setFileName] = useState('');
  const [error, setError] = useState('');
  const [found, setFound] = useState(null); // { gift, campaign }
  const [no, setNo] = useState('');
  const [email, setEmail] = useState('');
  const [over, setOver] = useState(false);
  const [add, setAdd] = useState({ state: '', text: '' }); // '' | busy | ok | bad
  const req = useRef(0);

  const show = async (url, label) => {
    const my = ++req.current;
    setPhase('reading');
    setFileName(label);
    setError('');
    setAdd({ state: '', text: '' });
    try {
      const res = await fetch(url, { cache: 'no-store' });
      const j = await res.json().catch(() => ({}));
      if (my !== req.current) return;
      if (!j.success || !j.data) { setError(j.message || 'We could not find that gift.'); setPhase('pick'); return; }
      setFound({ gift: j.data, campaign: j.campaign || null });
      setPhase('found');
    } catch {
      if (my !== req.current) return;
      setError('No connection. Check your internet and try again.');
      setPhase('pick');
    }
  };

  const onFile = async (file) => {
    if (!file) return;
    if (!/^image\/(png|jpe?g|webp)$/i.test(file.type || '')) {
      setError('Pictures only (PNG or JPG). Got a PDF? Take a screenshot of it.');
      return;
    }
    const my = ++req.current;
    setPhase('reading');
    setFileName(file.name || 'Your picture');
    setError('');
    try {
      const { readQrImage } = await import('@/lib/readQrImage');
      const text = await readQrImage(file);
      if (my !== req.current) return;
      const token = tokenFrom(text);
      if (!token) { setError(NOT_GIFT); setPhase('pick'); return; }
      show(`/api/giving/gifts?token=${encodeURIComponent(token)}`, file.name || 'Your picture');
    } catch {
      if (my !== req.current) return;
      setError(NO_QR);
      setPhase('pick');
    }
  };

  const onNumber = (e) => {
    e.preventDefault();
    const receiptNo = no.trim().toUpperCase().replace(/\s+/g, '');
    const mail = (viewer?.email || email).trim();
    if (!/^G-\d{6}-[A-Z0-9]{4}$/.test(receiptNo)) { setError('A receipt number looks like G-261204-7KQ4.'); return; }
    if (!mail) { setError('Type the email the gift was sent with, too.'); return; }
    show(`/api/giving/gifts?receiptNo=${encodeURIComponent(receiptNo)}&email=${encodeURIComponent(mail)}`, receiptNo);
  };

  const addToMine = async () => {
    if (!viewer?.id || !found) return;
    setAdd({ state: 'busy', text: '' });
    try {
      const res = await fetch('/api/giving/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: viewer.id, tokens: [found.gift.token] }),
      });
      const j = await res.json().catch(() => ({}));
      if (!j.success) throw new Error(j.message || 'It could not be added. Please try again.');
      if (j.linked > 0) {
        setAdd({ state: 'ok', text: 'Added to My giving.' });
        setFound((f) => (f ? { ...f, gift: { ...f.gift, has_account: true } } : f));
        onAdded?.();
      } else {
        setAdd({ state: 'bad', text: "It wasn't added: it was sent with a different email, or it is already in an account." });
      }
    } catch (err) {
      setAdd({ state: 'bad', text: err.message || 'It could not be added. Please try again.' });
    }
  };

  const again = () => { req.current += 1; setFound(null); setError(''); setPhase('pick'); setAdd({ state: '', text: '' }); };

  if (!open) {
    return (
      <button type="button" className="gfp-open" onClick={() => setOpen(true)}>
        <i className="fas fa-qrcode" aria-hidden="true"></i>
        <span><b>Check a gift from its receipt</b><small>Upload the Gift QR or a screenshot</small></span>
      </button>
    );
  }

  const g = found?.gift;
  const st = g ? giftReceiptStatus(g.status) : null;
  const first = String(g?.donor_name || '').trim().split(/\s+/)[0];
  const drive = found?.campaign;
  const loginHref = typeof window !== 'undefined' ? `/login?next=${encodeURIComponent(window.location.pathname)}` : '/login';

  return (
    <section className="gfp" aria-labelledby="gfp-title">
      {phase !== 'found' && (
        <>
          <div className="gfp-head">
            <h2 id="gfp-title">Add a gift from its receipt</h2>
            <p>Upload the Gift QR you saved, or a screenshot of your receipt.</p>
          </div>
          {phase === 'reading' ? (
            <div className="gfp-reading" role="status">
              <span className="gfp-spin" aria-hidden="true"></span>
              <span><b>Reading the QR code…</b><small>{fileName}</small></span>
            </div>
          ) : (
            <label
              className={`gfp-drop ${over ? 'is-over' : ''}`}
              onDragOver={(e) => { e.preventDefault(); setOver(true); }}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => { e.preventDefault(); setOver(false); onFile(e.dataTransfer?.files?.[0]); }}
            >
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="gfp-vh"
                onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; onFile(f); }}
              />
              <span className="gfp-drop-icon" aria-hidden="true"><i className="fas fa-qrcode"></i></span>
              <span className="gfp-drop-text"><b>Choose a picture</b><small>or drop it here · PNG or JPG</small></span>
            </label>
          )}
          {error && <p className="gfp-err" role="alert">{error}</p>}
          <div className="gfp-or" aria-hidden="true"><i />or<i /></div>
          <form className="gfp-form" onSubmit={onNumber}>
            <label htmlFor="gfp-no">Type the receipt number</label>
            <div className="gfp-row">
              <input id="gfp-no" className="gfp-input is-mono" value={no} onChange={(e) => setNo(e.target.value)} placeholder="G-261204-7KQ4" autoComplete="off" autoCapitalize="characters" spellCheck="false" maxLength={20} />
              <button type="submit" className="gfp-check" disabled={phase === 'reading'}>Check</button>
            </div>
            {!viewer?.email && (
              <input className="gfp-input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="The email the gift was sent with" autoComplete="email" maxLength={120} aria-label="The email the gift was sent with" />
            )}
          </form>
          <p className="gfp-small">Pictures only (PNG or JPG). Got a PDF? Take a screenshot of it.</p>
        </>
      )}

      {phase === 'found' && g && (
        <div className="gfp-found">
          <div className="gfp-found-head">
            <span className={`gfp-tick is-${st.tone}`} aria-hidden="true">
              <i className={`fas ${g.status === 'successful' ? 'fa-check' : g.status === 'pending' ? 'fa-hourglass-half' : 'fa-circle-info'}`}></i>
            </span>
            <div>
              <h2 id="gfp-title">{HEADLINE[g.status] || 'We found this gift'}</h2>
              <p>{first ? `Given by ${first}` : 'Given'}{g.given_at ? ` on ${receiptDate(g.given_at)}` : ''}</p>
            </div>
          </div>
          <dl className="gfp-rows">
            <div><dt>{g.campaign_title ? 'Drive' : 'For'}</dt><dd>{g.campaign_title || g.fund || 'Offering'}</dd></div>
            <div><dt>Amount</dt><dd className="is-strong">{receiptMoney(g.amount)}</dd></div>
            <div><dt>Receipt no.</dt><dd className="is-mono">{g.receipt_no}</dd></div>
            <div><dt>Status</dt><dd><span className={`gfp-pill is-${st.tone}`}><i aria-hidden="true" />{st.label}</span></dd></div>
          </dl>
          <div className="gfp-actions">
            {viewer?.id ? (
              g.has_account && add.state !== 'ok'
                ? <p className="gfp-small">This gift is already in an account. If it is yours, it is in your list.</p>
                : add.state !== 'ok' && (
                  <button type="button" className="gfp-add" onClick={addToMine} disabled={add.state === 'busy'}>
                    {add.state === 'busy' ? 'Adding…' : 'Add to My giving'}
                  </button>
                )
            ) : (
              <a className="gfp-add" href={loginHref}>Sign in to add it to My giving</a>
            )}
            {add.text && <p className={`gfp-note is-${add.state}`} role="status">{add.text}</p>}
            <div className="gfp-links">
              {drive?.is_published && drive.slug && g.status === 'successful' && <a href={jarPath(drive.slug, g.token)}>See it in the jar</a>}
              <a href={receiptPath(g.token)}>View the receipt</a>
              <button type="button" onClick={again}>Check another</button>
            </div>
          </div>
          <p className="gfp-small">It is added only if your account&apos;s email is the one the gift was sent with.</p>
        </div>
      )}
    </section>
  );
}
