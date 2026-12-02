'use client';

// You're offline - on every page (mounted in app/layout.js).
//
// When the browser loses its connection a window comes up over the page; the
// page stays underneath exactly as it was, half-typed forms included, because
// nothing is unmounted. It tries again on its own (10s, then 15s, then every
// 30s) and closes by itself when the site answers. "Keep reading" folds it
// into a pill at the bottom for somebody who only wants what is on screen.
//
// The browser's own online/offline events start it; a real request to the
// site ends it, since "online" only means a network is there.

import { useCallback, useEffect, useRef, useState } from 'react';
import { useBranding } from '@/components/BrandingProvider';
import { Actions, ErrorScreen } from './ErrorScreen';
import { NoSignal } from './ErrorArt';

const WAITS = [10, 15, 30];
const SHOW_AFTER_MS = 1500;  // a blip while switching networks is not worth a window
const BACK_SHOWN_MS = 2600;

const timeOf = (d) => new Intl.DateTimeFormat('en-PH', { hour: 'numeric', minute: '2-digit' }).format(d);

export default function OfflineNotice() {
  const brand = useBranding();
  const [view, setView] = useState('hidden'); // hidden | window | pill | back
  const [left, setLeft] = useState(WAITS[0]);
  const [checking, setChecking] = useState(false);
  const [since, setSince] = useState(null);
  const round = useRef(0);
  const showTimer = useRef(null);
  const backTimer = useRef(null);
  const tryBtn = useRef(null);
  const offline = view === 'window' || view === 'pill';

  const backOnline = useCallback(() => {
    clearTimeout(showTimer.current);
    setView((v) => (v === 'window' || v === 'pill' ? 'back' : v));
    clearTimeout(backTimer.current);
    backTimer.current = setTimeout(() => setView((v) => (v === 'back' ? 'hidden' : v)), BACK_SHOWN_MS);
  }, []);

  const probe = useCallback(async () => {
    setChecking(true);
    try {
      const res = await fetch(`/api/branding?ping=${Date.now()}`, { cache: 'no-store' });
      if (res.ok) { backOnline(); return; }
    } catch { /* still offline */ }
    finally { setChecking(false); }
    round.current = Math.min(round.current + 1, WAITS.length - 1);
    setLeft(WAITS[round.current]);
  }, [backOnline]);

  useEffect(() => {
    const goOffline = () => {
      clearTimeout(showTimer.current);
      showTimer.current = setTimeout(() => {
        if (navigator.onLine) return;
        round.current = 0;
        setLeft(WAITS[0]);
        setSince(new Date());
        setView((v) => (v === 'pill' ? 'pill' : 'window'));
      }, SHOW_AFTER_MS);
    };
    const goOnline = () => { probe(); };
    window.addEventListener('offline', goOffline);
    window.addEventListener('online', goOnline);
    if (!navigator.onLine) goOffline();
    return () => {
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', goOnline);
      clearTimeout(showTimer.current);
      clearTimeout(backTimer.current);
    };
  }, [probe]);

  // The countdown to the next try, and the try when it runs out.
  useEffect(() => {
    if (!offline || checking) return undefined;
    if (left <= 0) { probe(); return undefined; }
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [offline, checking, left, probe]);

  // Focus the window when it opens; Escape folds it into the pill.
  useEffect(() => {
    if (view !== 'window') return undefined;
    tryBtn.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') setView('pill'); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [view]);

  if (view === 'hidden') return null;

  const status = checking ? 'Checking…' : `Trying again in ${left}s`;

  if (view === 'back') {
    return (
      <div className="ep-pill ep-back" role="status">
        <i className="fas fa-wifi" aria-hidden="true"></i><span>You&apos;re back online</span>
      </div>
    );
  }

  if (view === 'pill') {
    return (
      <div className="ep-pill" role="status">
        <i className="fas fa-wifi" aria-hidden="true"></i>
        <span>You&apos;re offline · {status}</span>
        <button type="button" onClick={() => setView('window')}>More</button>
      </div>
    );
  }

  return (
    <div className="ep-offline" role="dialog" aria-modal="true" aria-labelledby="ep-offline-title">
      <div className="ep-offline-card">
        <ErrorScreen
          heading="h2"
          titleId="ep-offline-title"
          chip="No connection"
          chipIcon="fa-wifi"
          title="You're offline"
          art={<NoSignal />}
        >
          <p className="ep-lead">
            We can&apos;t reach {brand?.name || 'the site'} right now. Check your Wi-Fi or mobile data. We&apos;ll keep trying on our own.
          </p>
          <Actions>
            <button ref={tryBtn} type="button" className="ep-btn" onClick={probe} disabled={checking}>
              <i className={`fas fa-rotate-right${checking ? ' fa-spin' : ''}`} aria-hidden="true"></i>Try now
            </button>
            <button type="button" className="ep-btn ep-soft" onClick={() => setView('pill')}>
              <i className="fas fa-book-open" aria-hidden="true"></i>Keep reading
            </button>
          </Actions>
          <p className="ep-note">{status}</p>
          {since && <p className="ep-note">Went offline at {timeOf(since)}. What&apos;s on screen may be out of date, and changes can&apos;t be saved until you&apos;re back.</p>}
        </ErrorScreen>
      </div>
    </div>
  );
}
