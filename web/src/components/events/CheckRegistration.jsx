'use client';

// "Check my registration" - the button in the Events section, and the window
// it opens. Somebody who registered without an account finds their
// registration three ways, all in the window:
//
//   Upload QR   a photo or screenshot of their Event Pass, read in the browser
//   Scan        the camera, pointed at the pass
//   Type code   the code printed on the pass (JSC-7F3K-2P9Q) and their last name
//
// and sees where it stands right there (PassStatus). The QR readers load only
// when they are used, so the button costs the home page nothing.

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './eventPass.css';
import { codePrefix, tokenFromScan } from '@/lib/eventPass';
import PassStatus from './PassStatus';
import { passQr, savePassImage } from './PassCard';

const READER_ID = 'epx-qr-reader';
const NOT_PASS = "That QR isn't one of our event passes. A GCash or Maya payment QR won't work here.";
const NO_QR = "We couldn't find a QR in that picture. Try a clearer screenshot of the pass, or type the code instead.";

// Big phone photos are shrunk first: reading a 12-megapixel picture is slow
// and no more accurate.
async function shrink(file) {
  if (typeof createImageBitmap !== 'function') return file;
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  if (scale === 1) { bmp.close?.(); return file; }
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  const blob = await new Promise((resolve) => { c.toBlob(resolve, 'image/png'); });
  return blob ? new File([blob], 'pass.png', { type: 'image/png' }) : file;
}

// The phone's own QR reader when it has one (fast, nothing to load), else html5-qrcode.
async function readQr(file) {
  if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
    try {
      const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
      const bmp = await createImageBitmap(file);
      try {
        const found = await detector.detect(bmp);
        if (found?.[0]?.rawValue) return found[0].rawValue;
      } finally { bmp.close?.(); }
    } catch { /* not supported here: the library below */ }
  }
  const { Html5Qrcode } = await import('html5-qrcode');
  const reader = new Html5Qrcode(READER_ID, { verbose: false });
  try {
    return await reader.scanFile(await shrink(file), false);
  } finally {
    try { reader.clear(); } catch { /* nothing drawn */ }
  }
}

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
          <span>{err || 'Point your camera at the QR on your event pass.'}</span>
          <button type="button" className="epx-btn" onClick={start} disabled={state === 'starting'} data-autofocus>
            {state === 'starting' ? 'Starting the camera…' : 'Start the camera'}
          </button>
        </div>
      )}
    </div>
  );
}

function Found({ pass, onAgain }) {
  const [qr, setQr] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  useEffect(() => {
    let live = true;
    passQr(pass.path).then((d) => { if (live) setQr(d); }, () => {});
    return () => { live = false; };
  }, [pass.path]);

  const save = async () => {
    setBusy(true);
    setNote('');
    try {
      const how = await savePassImage(pass, qr);
      if (how === 'downloaded' || how === 'shared') setNote('Saved.');
    } catch {
      setNote('The picture could not be made here. Take a screenshot instead.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PassStatus pass={pass} />
      <div className="epx-mini">
        {qr ? <img src={qr} alt="" width="48" height="48" /> : <span className="epx-skel" style={{ width: 48, height: 48 }} aria-hidden="true"></span>}
        <div><span>Your pass</span><code>{pass.code}</code></div>
        <button type="button" className="epx-btn" onClick={save} disabled={busy}>
          <i className={`fas ${busy ? 'fa-spinner fa-spin' : 'fa-download'}`} aria-hidden="true"></i>Save
        </button>
      </div>
      {note && <p className="epx-note ok" aria-live="polite">{note}</p>}
      <div className="epx-actions">
        <a className="epx-btn epx-soft" href={pass.path}><i className="fas fa-ticket" aria-hidden="true"></i>Open the full pass</a>
        {pass.event?.contact && (
          <a className="epx-btn epx-soft" href={`tel:${String(pass.event.contact).replace(/[^\d+]/g, '')}`}>
            <i className="fas fa-phone" aria-hidden="true"></i>{pass.event.contact}
          </a>
        )}
      </div>
      <button type="button" className="epx-link epx-back" onClick={onAgain}>← Check another pass</button>
    </>
  );
}

function CheckWindow({ onClose }) {
  const [tab, setTab] = useState('upload');
  const [phase, setPhase] = useState('pick'); // pick | reading | result
  const [reading, setReading] = useState('');
  const [error, setError] = useState('');
  const [pass, setPass] = useState(null);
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
    if (!token) { setError(NOT_PASS); setPhase('pick'); return; }
    lookup(() => fetch(`/api/events/pass?token=${token}`, { cache: 'no-store' }), label);
  };

  const onFile = async (file) => {
    if (!file) return;
    if (file.type && !file.type.startsWith('image/')) { setError('Choose a picture (a photo or screenshot of the pass).'); return; }
    const my = ++req.current;
    setPhase('reading');
    setReading(file.name || 'Your picture');
    setError('');
    try {
      const text = await readQr(file);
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

  const again = () => { req.current += 1; setPass(null); setError(''); setPhase('pick'); };
  const pickTab = (t) => { setTab(t); setError(''); };

  const tabBtn = (id, label) => (
    <button type="button" role="tab" id={`epx-tab-${id}`} aria-selected={tab === id} aria-controls="epx-panel" className="epx-tab" onClick={() => pickTab(id)}>
      {label}
    </button>
  );

  return createPortal(
    <div className="epx-modal" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="epx-win" ref={winRef} role="dialog" aria-modal="true" aria-labelledby="epx-title">
        <div className="epx-head">
          <span className="epx-cta-icon"><i className="fas fa-qrcode" aria-hidden="true"></i></span>
          <div><h2 id="epx-title">Check my registration</h2><small>No account needed</small></div>
          <button type="button" className="epx-x" onClick={onClose} aria-label="Close"><i className="fas fa-xmark" aria-hidden="true"></i></button>
        </div>
        <div className="epx-body">
          {phase === 'result' && pass && <Found pass={pass} onAgain={again} />}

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
                    <b>Drop your event pass here</b>
                    <small>or choose a photo or screenshot of the QR</small>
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
              <p className="epx-safe"><i className="fas fa-lock" aria-hidden="true"></i><span>A pass opens only its own registration. Nobody else&apos;s details are ever shown.</span></p>
            </>
          )}
          <div id={READER_ID} className="epx-hidden-reader" aria-hidden="true"></div>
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
        <span className="epx-cta-text"><b>Check my registration</b><small>Upload or scan your pass</small></span>
        <i className="fas fa-chevron-right epx-cta-go" aria-hidden="true"></i>
      </button>
      {open && <CheckWindow onClose={close} />}
    </>
  );
}
