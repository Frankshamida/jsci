'use client';

// "Check my registration" - the button in the Events section, and the window
// it opens. Somebody who registered without an account finds their
// registration three ways, all in the window:
//
//   Upload QR   a photo or screenshot of their Event Pass - or of their
//               event receipt, which carries the same QR, big
//   Scan        the camera, pointed at the pass or the receipt
//   Type code   the code printed on the pass (JSC-7F3K-2P9Q) and their last name
//
// and sees where it stands right there (PassStatus). A paid registration also
// has its receipt, under Receipt: saved as a picture, or printed. The QR
// readers load only when they are used, so the button costs the home page
// nothing.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './eventPass.css';
import { codePrefix, tokenFromScan } from '@/lib/eventPass';
import { readQrImage } from '@/lib/readQrImage';
import { printReceipt } from '@/lib/printReceipt';
import { receiptBrand } from '@/lib/receiptKit';
import { useBranding } from '@/components/BrandingProvider';
import Receipt from '@/components/receipts/Receipt';
import PassStatus, { PassBanner } from './PassStatus';
import { passQr, savePassImage } from './PassCard';

const NOT_PASS = "That QR isn't one of our event passes or receipts. A GCash or Maya payment QR won't work here.";
const GIFT_QR = "That's a giving receipt. Check it in My giving, or on the donation drive's page.";
const NO_QR = "We couldn't find a QR in that picture. Try a clearer screenshot of the pass or receipt, or type the code instead.";

function CameraScan({ onText }) {
  const [state, setState] = useState('idle'); // idle | starting | on | error
  const [err, setErr] = useState('');
  const scanner = useRef(null);
  const onTextRef = useRef(onText);
  onTextRef.current = onText;

  const stop = useCallback(async () => {
    const s = scanner.current;
    scanner.current = null;
    if (s) {
      try { await s.stop(); } catch { /* already stopped */ }
      try { s.clear(); } catch { /* nothing drawn */ }
    }
  }, []);

  const start = async () => {
    setErr('');
    setState('starting');
    try {
      const { Html5Qrcode } = await import('html5-qrcode');
      const s = new Html5Qrcode('epx-cam-video', { verbose: false });
      scanner.current = s;
      let done = false;
      await s.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: (w, h) => { const side = Math.max(140, Math.floor(Math.min(w, h) * 0.7)); return { width: side, height: side }; } },
        (text) => {
          if (done) return;
          done = true;
          stop();
          onTextRef.current(text);
        },
        () => {},
      );
      setState('on');
    } catch (e) {
      scanner.current = null;
      setState('error');
      const why = String(e?.message || e || '');
      setErr(/permission|denied|notallowed/i.test(why)
        ? 'The camera was blocked. Allow camera access for this site, or upload a screenshot of the pass instead.'
        : 'No camera could be started on this device. Upload a screenshot of the pass instead.');
    }
  };

  useEffect(() => () => { stop(); }, [stop]);

  return (
    <div className="epx-cam">
      <div id="epx-cam-video" className="epx-cam-video" />
      {state === 'on' && <><i className="epx-corner c1" /><i className="epx-corner c2" /><i className="epx-corner c3" /><i className="epx-corner c4" /></>}
      {state !== 'on' && (
        <div className="epx-cam-idle">
          <i className="fas fa-camera" aria-hidden="true"></i>
          <span>{err || 'Point your camera at the QR on your event pass or receipt.'}</span>
          <button type="button" className="epx-btn" onClick={start} disabled={state === 'starting'} data-autofocus>
            {state === 'starting' ? 'Starting the camera…' : 'Start the camera'}
          </button>
        </div>
      )}
    </div>
  );
}

// The attendee's event receipt (components/receipts/Receipt), carrying the
// Event Pass QR big - so a screenshot of it reads back here like the pass.
function receiptModel(pass, qr) {
  const rc = pass.receipt;
  return {
    kind: 'Event receipt',
    noun: 'payment',
    no: rc.no,
    amount: rc.amount,
    purpose: rc.purpose,
    status: 'Paid',
    tone: 'ok',
    rows: [
      { label: 'Date paid', value: rc.paidAt },
      { label: 'Name', value: pass.name },
      { label: 'Paid through', value: rc.method, mark: rc.mark },
      rc.reference ? { label: 'Reference', value: rc.reference, mono: true } : null,
    ].filter(Boolean),
    qrBig: true,
    qrSrc: qr,
    qrAlt: 'QR code for this event pass and receipt',
    qrCode: pass.code,
    qrLabel: 'Your Event Pass and receipt in one. Show it at the desk, or upload this picture in Check my registration.',
  };
}

function Found({ pass, view, onView, onAgain }) {
  const siteBrand = useBranding();
  const brand = useMemo(() => receiptBrand(siteBrand), [siteBrand]);
  const [qr, setQr] = useState('');
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState({ text: '', ok: true });
  useEffect(() => {
    let live = true;
    passQr(pass.path).then((d) => { if (live) setQr(d); }, () => {});
    return () => { live = false; };
  }, [pass.path]);

  const hasReceipt = !!pass.receipt;
  const showReceipt = hasReceipt && view === 'receipt';
  const r = hasReceipt ? receiptModel(pass, qr) : null;

  const save = async () => {
    setBusy('pass');
    setNote({ text: '', ok: true });
    try {
      const how = await savePassImage(pass, qr);
      if (how === 'downloaded' || how === 'shared') setNote({ text: 'Saved.', ok: true });
    } catch {
      setNote({ text: 'The picture could not be made here. Take a screenshot instead.', ok: false });
    } finally {
      setBusy('');
    }
  };

  const saveReceipt = async () => {
    if (!r || !qr) return;
    setBusy('receipt');
    setNote({ text: '', ok: true });
    try {
      const { saveReceiptImage } = await import('@/lib/receiptImage');
      const how = await saveReceiptImage(r, brand);
      if (how === 'downloaded' || how === 'shared') setNote({ text: 'Saved. Upload it here any time to check your registration.', ok: true });
    } catch {
      setNote({ text: 'The picture could not be made here. Take a screenshot instead.', ok: false });
    } finally {
      setBusy('');
    }
  };

  const print = () => {
    const el = document.getElementById('epx-receipt');
    if (el) printReceipt(el, { title: `Event receipt ${pass.receipt?.no || ''}`.trim() });
  };

  const tab = (id, label) => (
    <button
      type="button"
      role="tab"
      id={`epx-show-${id}`}
      aria-selected={(id === 'receipt') === showReceipt}
      aria-controls="epx-show-panel"
      className="epx-tab"
      onClick={() => { onView(id); setNote({ text: '', ok: true }); }}
    >
      {label}
    </button>
  );

  return (
    <>
      {hasReceipt && (
        <>
          <PassBanner status={pass.status} />
          <div className="epx-tabs is-two" role="tablist" aria-label="Show">
            {tab('registration', 'Registration')}
            {tab('receipt', 'Receipt')}
          </div>
        </>
      )}
      <div id="epx-show-panel" role={hasReceipt ? 'tabpanel' : undefined} aria-labelledby={hasReceipt ? `epx-show-${showReceipt ? 'receipt' : 'registration'}` : undefined} className="epx-show">
        {showReceipt ? (
          <>
            <div className="epx-receipt-wrap">
              <Receipt id="epx-receipt" r={r} brand={brand} />
            </div>
            <div className="epx-actions epx-receipt-acts">
              <button type="button" className="epx-btn" onClick={saveReceipt} disabled={busy === 'receipt' || !qr}>
                <i className={`fas ${busy === 'receipt' ? 'fa-spinner fa-spin' : 'fa-download'}`} aria-hidden="true"></i>Save receipt
              </button>
              <button type="button" className="epx-btn epx-soft" onClick={print}>
                <i className="fas fa-print" aria-hidden="true"></i>Print
              </button>
            </div>
            {note.text && <p className={`epx-note ${note.ok ? 'ok' : ''}`} aria-live="polite">{note.text}</p>}
            <a className="epx-link epx-center" href={pass.path}>Open the full pass</a>
          </>
        ) : (
          <>
            <PassStatus pass={pass} showBanner={!hasReceipt} />
            <div className="epx-mini">
              {qr ? <img src={qr} alt="" width="48" height="48" /> : <span className="epx-skel" style={{ width: 48, height: 48 }} aria-hidden="true"></span>}
              <div><span>Your pass</span><code>{pass.code}</code></div>
              <button type="button" className="epx-btn" onClick={save} disabled={busy === 'pass'}>
                <i className={`fas ${busy === 'pass' ? 'fa-spinner fa-spin' : 'fa-download'}`} aria-hidden="true"></i>Save
              </button>
            </div>
            {note.text && <p className={`epx-note ${note.ok ? 'ok' : ''}`} aria-live="polite">{note.text}</p>}
            <div className="epx-actions">
              <a className="epx-btn epx-soft" href={pass.path}><i className="fas fa-ticket" aria-hidden="true"></i>Open the full pass</a>
              {pass.event?.contact && (
                <a className="epx-btn epx-soft" href={`tel:${String(pass.event.contact).replace(/[^\d+]/g, '')}`}>
                  <i className="fas fa-phone" aria-hidden="true"></i>{pass.event.contact}
                </a>
              )}
            </div>
          </>
        )}
      </div>
      <button type="button" className="epx-link epx-back" onClick={onAgain}>← Check another</button>
    </>
  );
}

function CheckWindow({ onClose }) {
  const [tab, setTab] = useState('upload');
  const [phase, setPhase] = useState('pick'); // pick | reading | result
  const [reading, setReading] = useState('');
  const [error, setError] = useState('');
  const [pass, setPass] = useState(null);
  // What the result shows: the registration, or its receipt.
  const [view, setView] = useState('registration');
  const [code, setCode] = useState('');
  const [last, setLast] = useState('');
  const [over, setOver] = useState(false);
  const winRef = useRef(null);
  const req = useRef(0);

  // While open: the page behind does not scroll, Escape closes, and Tab stays
  // inside the window.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); return; }
      if (e.key !== 'Tab' || !winRef.current) return;
      const f = [...winRef.current.querySelectorAll('button:not([disabled]), a[href], input:not([disabled]):not([type=file]), label[tabindex]')]
        .filter((el) => el.offsetParent !== null);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = prev; document.removeEventListener('keydown', onKey); };
  }, [onClose]);

  // Focus the first thing to use whenever the view changes.
  useEffect(() => {
    const t = setTimeout(() => winRef.current?.querySelector('[data-autofocus]')?.focus(), 40);
    return () => clearTimeout(t);
  }, [tab, phase]);

  const lookup = async (request, label) => {
    const my = ++req.current;
    setPhase('reading');
    setReading(label);
    setError('');
    try {
      const res = await request();
      const j = await res.json().catch(() => ({}));
      if (my !== req.current) return;
      if (j.success) { setPass(j.data); setPhase('result'); return; }
      setError(j.message || "We couldn't find that registration.");
      setPhase('pick');
    } catch {
      if (my !== req.current) return;
      setError('No connection. Check your internet and try again.');
      setPhase('pick');
    }
  };

  const fromText = (text, label) => {
    const token = tokenFromScan(text);
    if (!token) { setError(/\/giving\/receipt\//.test(String(text || '')) ? GIFT_QR : NOT_PASS); setPhase('pick'); return; }
    lookup(() => fetch(`/api/events/pass?token=${token}`, { cache: 'no-store' }), label);
  };

  const onFile = async (file) => {
    if (!file) return;
    if (file.type && !file.type.startsWith('image/')) { setError('Choose a picture (a photo or screenshot of the pass or receipt). Got a PDF? Take a screenshot of it.'); return; }
    const my = ++req.current;
    setPhase('reading');
    setReading(file.name || 'Your picture');
    setError('');
    try {
      const text = await readQrImage(file);
      if (my !== req.current) return;
      fromText(text, file.name || 'Your picture');
    } catch {
      if (my !== req.current) return;
      setError(NO_QR);
      setPhase('pick');
    }
  };

  const onCode = (e) => {
    e.preventDefault();
    if (!codePrefix(code)) { setError('The code is on the pass, under the QR. It looks like JSC-7F3K-2P9Q.'); return; }
    if (!last.trim()) { setError('Type your last name too, as you wrote it when you registered.'); return; }
    lookup(() => fetch('/api/events/pass', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, lastName: last }),
    }), code.toUpperCase());
  };

  const again = () => { req.current += 1; setPass(null); setView('registration'); setError(''); setPhase('pick'); };
  const pickTab = (t) => { setTab(t); setError(''); };

  const tabBtn = (id, label) => (
    <button type="button" role="tab" id={`epx-tab-${id}`} aria-selected={tab === id} aria-controls="epx-panel" className="epx-tab" onClick={() => pickTab(id)}>
      {label}
    </button>
  );

  return createPortal(
    <div className="epx-modal" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`epx-win ${phase === 'result' && pass?.receipt ? 'is-wide' : ''}`} ref={winRef} role="dialog" aria-modal="true" aria-labelledby="epx-title">
        <div className="epx-head">
          <span className="epx-cta-icon"><i className="fas fa-qrcode" aria-hidden="true"></i></span>
          <div><h2 id="epx-title">Check my registration</h2><small>No account needed</small></div>
          <button type="button" className="epx-x" onClick={onClose} aria-label="Close"><i className="fas fa-xmark" aria-hidden="true"></i></button>
        </div>
        <div className="epx-body">
          {phase === 'result' && pass && <Found pass={pass} view={view} onView={setView} onAgain={again} />}

          {phase === 'reading' && (
            <div className="epx-reading" role="status">
              <span className="epx-spin" aria-hidden="true"></span>
              <b>Checking your registration…</b>
              <small>{reading}</small>
            </div>
          )}

          {phase === 'pick' && (
            <>
              <div className="epx-tabs" role="tablist" aria-label="How to check">
                {tabBtn('upload', 'Upload QR')}
                {tabBtn('scan', 'Scan')}
                {tabBtn('type', 'Type code')}
              </div>
              {error && <p className="epx-err" role="alert">{error}</p>}
              <div id="epx-panel" role="tabpanel" aria-labelledby={`epx-tab-${tab}`}>
                {tab === 'upload' && (
                  <label
                    className={`epx-drop ${over ? 'over' : ''}`}
                    onDragOver={(e) => { e.preventDefault(); setOver(true); }}
                    onDragLeave={() => setOver(false)}
                    onDrop={(e) => { e.preventDefault(); setOver(false); onFile(e.dataTransfer?.files?.[0]); }}
                  >
                    <span className="epx-drop-icon"><i className="fas fa-arrow-up-from-bracket" aria-hidden="true"></i></span>
                    <b>Drop your event pass or receipt here</b>
                    <small>or choose a photo or screenshot of either one</small>
                    <span className="epx-btn">Choose a photo</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="epx-vh"
                      data-autofocus
                      onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; onFile(f); }}
                    />
                  </label>
                )}
                {tab === 'scan' && <CameraScan onText={(text) => fromText(text, 'The scanned pass')} />}
                {tab === 'type' && (
                  <form className="epx-form" onSubmit={onCode}>
                    <label>
                      Code on your pass
                      <input className="epx-input code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="JSC-7F3K-2P9Q" autoComplete="off" autoCapitalize="characters" spellCheck="false" maxLength={20} data-autofocus />
                    </label>
                    <label>
                      Last name
                      <input className="epx-input" value={last} onChange={(e) => setLast(e.target.value)} placeholder="As you registered" autoComplete="family-name" maxLength={60} />
                    </label>
                    <button type="submit" className="epx-btn">Check registration</button>
                  </form>
                )}
              </div>
              <p className="epx-safe"><i className="fas fa-lock" aria-hidden="true"></i><span>A pass or receipt opens only its own registration. Nobody else&apos;s details are ever shown.</span></p>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

export default function CheckRegistration({ className = '' }) {
  const [open, setOpen] = useState(false);
  const btn = useRef(null);
  const close = useCallback(() => {
    setOpen(false);
    setTimeout(() => btn.current?.focus(), 0);
  }, []);
  return (
    <>
      <button ref={btn} type="button" className={`epx-cta ${className}`} onClick={() => setOpen(true)} aria-haspopup="dialog">
        <span className="epx-cta-icon"><i className="fas fa-qrcode" aria-hidden="true"></i></span>
        <span className="epx-cta-text"><b>Check my registration</b><small>Upload or scan your pass or receipt</small></span>
        <i className="fas fa-chevron-right epx-cta-go" aria-hidden="true"></i>
      </button>
      {open && <CheckWindow onClose={close} />}
    </>
  );
}
