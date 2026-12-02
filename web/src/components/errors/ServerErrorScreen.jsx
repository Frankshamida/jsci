'use client';

// "Something went wrong on our side" - the 500, for app/error.js (inside the
// site's navbar) and app/global-error.js (when even the layout failed).
//
// `digest` is the code Next gives a server error; the same code is in the
// Vercel logs beside the real error, so somebody who reads it out to the
// church office has handed over exactly what is needed to find it. A crash in
// the browser has no digest, and then no code is shown.

import { useEffect, useRef, useState } from 'react';
import { Actions, ErrorScreen } from './ErrorScreen';
import { BrokenGears } from './ErrorArt';

// When a retry fails, the page throws again and this screen is drawn anew -
// its state gone. The time of the last retry outlives it here, so the new one
// knows to say it did not work.
let lastRetryAt = 0;
const RETRY_MEMORY_MS = 8000;

export default function ServerErrorScreen({ digest, onRetry }) {
  const [trying, setTrying] = useState(false);
  const [stillBroken, setStillBroken] = useState(() => Date.now() - lastRetryAt < RETRY_MEMORY_MS);
  const [copied, setCopied] = useState('');
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  // Trying again re-renders the page. If it works, this screen is gone; if it
  // is still here a moment later, it did not.
  const retry = () => {
    setTrying(true);
    setStillBroken(false);
    lastRetryAt = Date.now();
    try { onRetry?.(); } catch { /* shown below */ }
    timer.current = setTimeout(() => { setTrying(false); setStillBroken(true); }, 1500);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(String(digest));
      setCopied('Copied');
    } catch {
      setCopied('Select the code to copy it');
    }
  };

  return (
    <ErrorScreen
      chip="Error 500"
      chipIcon="fa-gears"
      title="Something went wrong on our side"
      art={<BrokenGears />}
    >
      <p className="ep-lead">It&apos;s not you. This page hit a problem while loading. Trying again usually fixes it.</p>
      <Actions>
        <button type="button" className="ep-btn" onClick={retry} disabled={trying}>
          <i className={`fas fa-rotate-right${trying ? ' fa-spin' : ''}`} aria-hidden="true"></i>
          {trying ? 'Trying again…' : 'Try again'}
        </button>
        <a className="ep-btn ep-soft" href="/"><i className="fas fa-house" aria-hidden="true"></i>Go home</a>
      </Actions>
      <p className="ep-note" aria-live="polite">
        {stillBroken ? 'Still not working. Go home for now, or try again in a minute.' : ''}
      </p>
      {digest && (
        <div className="ep-ref">
          <span>If it keeps happening, tell the church office this code:</span>
          <code>{digest}</code>
          <button type="button" className="ep-link-btn" onClick={copy}>{copied || 'Copy'}</button>
        </div>
      )}
    </ErrorScreen>
  );
}
