'use client';

// The login form after too many tries (the API answered 429). Instead of a
// red line that only says "wait", the wait itself is shown: a stopwatch whose
// ring is the time left, and Try again unlocks when it reaches zero. The
// length comes from the server's Retry-After, so it is the real wait.

import { useEffect, useState } from 'react';
import { Actions, ErrorScreen } from './ErrorScreen';
import { Stopwatch } from './ErrorArt';

const clock = (s) => (s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s}s`);

export default function TooManyTries({ until, total, onDone }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const left = Math.max(0, Math.ceil((until - now) / 1000));
  const span = Math.max(1, total || 60);

  return (
    <ErrorScreen
      compact
      heading="h2"
      chip="Error 429"
      chipIcon="fa-hourglass-half"
      title="Too many tries. Take a breather"
      art={<Stopwatch left={left / span} label={left > 0 ? clock(left) : 'Go'} />}
    >
      <p className="ep-lead">To keep your account safe, signing in pauses for a little while after too many tries.</p>
      <Actions>
        <button type="button" className="ep-btn" onClick={onDone} disabled={left > 0}>
          <i className="fas fa-right-to-bracket" aria-hidden="true"></i>Try again
        </button>
        <a className="ep-btn ep-soft" href="/forgot-password"><i className="fas fa-key" aria-hidden="true"></i>Forgot your password?</a>
      </Actions>
      {left > 0 && <p className="ep-note">You can try again in {clock(left)}.</p>}
      <p className="ep-note ep-good" aria-live="polite">{left === 0 ? 'You can try again now.' : ''}</p>
    </ErrorScreen>
  );
}
