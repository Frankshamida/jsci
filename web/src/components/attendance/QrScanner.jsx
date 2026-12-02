'use client';

// The QR side of the Attendance desk's check-in dock: the laptop's or the
// phone's camera reads the QR on a member's ID card (My ID, a link ending in
// /id/<code>) and hands the text to onScan. The same code seen again within a
// few seconds is one scan. The camera is turned off when this goes away.

import { useCallback, useEffect, useRef, useState } from 'react';

const SAME_CODE_MS = 4000;

export default function QrScanner({ onScan, disabled, disabledText }) {
  const [elId] = useState(() => `ad-qr-${Math.random().toString(36).slice(2, 9)}`);
  const [state, setState] = useState('idle'); // idle | starting | on | error
  const [err, setErr] = useState('');
  const scannerRef = useRef(null);
  const lastRef = useRef({ text: '', at: 0 });
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  const stop = useCallback(async () => {
    const s = scannerRef.current;
    scannerRef.current = null;
    if (s) {
      try { await s.stop(); } catch { /* already stopped */ }
      try { s.clear(); } catch { /* nothing drawn */ }
    }
    setState('idle');
  }, []);

  const start = useCallback(async () => {
    setErr('');
    setState('starting');
    try {
      const { Html5Qrcode } = await import('html5-qrcode');
      const s = new Html5Qrcode(elId, { verbose: false });
      scannerRef.current = s;
      await s.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: (w, h) => { const side = Math.max(120, Math.floor(Math.min(w, h) * 0.72)); return { width: side, height: side }; } },
        (text) => {
          const now = Date.now();
          if (text === lastRef.current.text && now - lastRef.current.at < SAME_CODE_MS) return;
          lastRef.current = { text, at: now };
          onScanRef.current?.(text);
        },
        () => {},
      );
      setState('on');
    } catch (e) {
      scannerRef.current = null;
      setState('error');
      const why = String(e?.message || e || '');
      setErr(/permission|denied|notallowed/i.test(why)
        ? 'The camera was blocked. Allow camera access for this site in the browser settings, then try again.'
        : /secure|https/i.test(why) ? 'The camera only works on the https site.' : 'No camera could be started on this device.');
    }
  }, [elId]);

  useEffect(() => () => { stop(); }, [stop]);
  useEffect(() => { if (disabled && scannerRef.current) stop(); }, [disabled, stop]);

  return (
    <>
      <div className={`ad-art ad-vf ${state === 'on' ? 'on' : ''}`}>
        <div id={elId} className="ad-vf-video" />
        {state !== 'on' && <i className="fas fa-qrcode ad-vf-icon" aria-hidden="true"></i>}
        <i className="ad-c c1" /><i className="ad-c c2" /><i className="ad-c c3" /><i className="ad-c c4" />
        {state === 'on' && <span className="ad-scanline" />}
      </div>
      <div className="ad-stage-text">
        <h4>{state === 'on' ? 'Show a member ID to the camera' : 'Scan the QR on a member ID'}</h4>
        <p>{disabled ? disabledText : 'Every member ID (My ID) has a QR code. Hold it up to this camera; a phone works too, so a Pastor or usher can check people in anywhere.'}</p>
        {err && <p className="ad-err"><i className="fas fa-triangle-exclamation"></i> {err}</p>}
        <div className="ad-stage-actions">
          {state === 'on'
            ? <button type="button" className="ad-btn" onClick={stop}><i className="fas fa-stop"></i> Turn the camera off</button>
            : <button type="button" className="ad-btn gold" onClick={start} disabled={disabled || state === 'starting'}><i className="fas fa-camera"></i> {state === 'starting' ? 'Starting the camera…' : 'Start the camera'}</button>}
        </div>
      </div>
    </>
  );
}
