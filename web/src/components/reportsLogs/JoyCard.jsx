'use client';

// Joy's card at the top of each Reports & Logs page: her few sentences about
// what the page shows, an ask box and suggested questions. Asking opens the
// Ask Joy drawer with the question already sent.
//
// The sentences come from /api/reports/joy (mode 'brief'). When the AI is
// off, or writes a number that is not in the counts, they are the plain
// version written from the counts, and the card says so.

import { useEffect, useState } from 'react';
import { JOY_IMG, askJoy } from './parts';

export default function JoyCard({ actorId, scope, period, days, title, chips = [], placeholder, onAsk, badge, reloadKey = 0, onBrief }) {
  const [brief, setBrief] = useState(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');

  useEffect(() => {
    let gone = false;
    setBrief(null);
    setError('');
    askJoy(actorId, { scope, mode: 'brief', period, days })
      .then((d) => { if (!gone) { setBrief(d); onBrief?.(d); } })
      .catch((e) => { if (!gone) setError(e.message); });
    return () => { gone = true; };
    // onBrief is the page's setter and does not change what is read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actorId, scope, period, days, reloadKey]);

  const submit = (e) => {
    e.preventDefault();
    const text = q.trim();
    if (!text) return;
    onAsk({ text });
    setQ('');
  };

  return (
    <section className="rl-card rl-joy" aria-label={title}>
      <img src={JOY_IMG} alt="Joy" />
      <div className="rl-joy-body">
        <div className="rl-joy-head">
          <h2 className="rl-h2">{title}</h2>
          {badge}
        </div>
        {error ? (
          <p className="rl-joy-text rl-muted">Joy could not read the numbers just now. {error}</p>
        ) : !brief ? (
          <div className="rl-joy-text wait" aria-label="Joy is reading the numbers">
            <span className="rl-skel" style={{ width: '92%' }}></span>
            <span className="rl-skel" style={{ width: '78%' }}></span>
            <span className="rl-skel" style={{ width: '54%' }}></span>
          </div>
        ) : (
          <>
            <p className="rl-joy-text" aria-live="polite">{brief.summary}</p>
            {Array.isArray(brief.changes) && brief.changes.length > 0 && (
              <ul className="rl-joy-changes" aria-label="Numbers that moved a lot">
                {brief.changes.map((c) => (
                  <li key={c.text} className={c.tone}>
                    <i className={`fas ${c.tone === 'up' ? 'fa-arrow-trend-up' : 'fa-arrow-trend-down'}`} aria-hidden="true"></i>
                    <span>{c.text}</span>
                  </li>
                ))}
              </ul>
            )}
            <span className="rl-by">
              {brief.by === 'ai' ? 'Written by Joy · every number checked against the counts' : 'Written from the counts'}
            </span>
          </>
        )}
        <form className="rl-ask" onSubmit={submit} aria-label="Ask Joy">
          <label>
            <i className="fas fa-wand-magic-sparkles" aria-hidden="true"></i>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} aria-label="Ask Joy" maxLength={500} />
          </label>
          <button type="submit" className="rl-btn gold">Ask Joy</button>
        </form>
        {chips.length > 0 && (
          <div className="rl-chips">
            {chips.map((c) => (
              <button key={c.label} type="button" className="rl-chip" onClick={() => onAsk({ text: c.ask || c.label, mode: c.mode })}>{c.label}</button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
