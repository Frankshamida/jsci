'use client';

// Events RFID > Events: one card per event, today's first, with Joy's short
// brief above them. Picking a card opens that event's door.

import { memo, useDeferredValue, useMemo, useState } from 'react';
import { eventTiming, eventsBrief, eventSpan } from '@/lib/rfidInsights';
import { JOY_IMG } from './parts';

const ORDER = { today: 0, soon: 1, none: 2, past: 3 };
const SUGGESTIONS = ['Who still needs a card?', 'Which event is on today?', 'Unknown card taps'];

function RfidEventsHome({ cards, loading, onOpen, onRefresh, onAskJoy, onExport }) {
  const [search, setSearch] = useState('');
  const [question, setQuestion] = useState('');
  const q = useDeferredValue(search).trim().toLowerCase();

  // Today's events first, then the next ones, then the ones already over -
  // a card desk is nearly always working on today or what comes next.
  const timed = useMemo(() => cards
    .map((ev) => ({ ev, t: eventTiming(ev), s: ev.summary || { verified: 0, carded: 0, attended: 0 } }))
    .sort((a, b) => {
      const o = ORDER[a.t.when] - ORDER[b.t.when];
      if (o) return o;
      if (a.t.when === 'soon') return a.t.inDays - b.t.inDays;
      if (a.t.when === 'past') return a.t.agoDays - b.t.agoDays;
      return 0;
    }), [cards]);
  const shown = useMemo(() => (q
    ? timed.filter(({ ev }) => `${ev.title || ''} ${ev.location || ''}`.toLowerCase().includes(q))
    : timed), [timed, q]);
  const brief = useMemo(() => eventsBrief(cards), [cards]);

  const ask = (text) => {
    const v = String(text || '').trim();
    if (!v) return;
    setQuestion('');
    onAskJoy(v);
  };

  return (
    <>
      <section className="rp-card rp-joy" aria-label="Joy's brief">
        <div className="rp-joy-head">
          <img src={JOY_IMG} alt="Joy" />
          <div>
            <h3>Joy&apos;s brief</h3>
            <span>From today&apos;s door lists and card counts</span>
          </div>
        </div>
        <p className="rp-joy-brief">{loading && !cards.length ? 'Reading the events…' : brief}</p>
        <form className="rp-joy-form" onSubmit={(e) => { e.preventDefault(); ask(question); }}>
          <label className="rp-search">
            <i className="fas fa-wand-magic-sparkles" aria-hidden="true"></i>
            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask Joy about an event, a card or who came"
              aria-label="Ask Joy"
              maxLength={500}
              autoComplete="off"
              data-lpignore="true"
              data-form-type="other"
            />
          </label>
          <button type="submit" className="rp-btn gold" disabled={!question.trim()}>Ask</button>
        </form>
        <div className="rp-suggs">
          {SUGGESTIONS.map((s) => <button key={s} type="button" className="rp-sugg" onClick={() => ask(s)}>{s}</button>)}
        </div>
      </section>

      <div className="rp-toolbar">
        <h3>Events <span className="rp-count">{cards.length}</span></h3>
        <label className="rp-search">
          <i className="fas fa-magnifying-glass" aria-hidden="true"></i>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search events"
            aria-label="Search events"
            autoComplete="new-password"
            data-lpignore="true"
            data-form-type="other"
          />
        </label>
        <button type="button" className="rp-btn line" onClick={onExport} disabled={!cards.length}>
          <i className="fas fa-download"></i>Export
        </button>
        <button type="button" className="rp-btn" onClick={onRefresh} disabled={loading} aria-label="Refresh">
          <i className={`fas fa-rotate ${loading ? 'fa-spin' : ''}`}></i><span className="rp-hide-sm">Refresh</span>
        </button>
      </div>

      {loading && !cards.length ? (
        <p className="rp-empty"><span className="rp-spin"></span> Loading events…</p>
      ) : !shown.length ? (
        <p className="rp-empty">
          {cards.length ? 'No events match that search.' : 'No published events yet. Create one under Events and it appears here.'}
        </p>
      ) : (
        <div className="rp-evgrid">
          {shown.map(({ ev, t, s }) => {
            const pct = s.verified > 0 ? Math.round((s.carded / s.verified) * 100) : 0;
            const missing = Math.max(0, s.verified - s.carded);
            return (
              <button type="button" key={ev.id} className="rp-card rp-ev" onClick={() => onOpen(ev)}>
                <span className="rp-ev-top">
                  <span><span className={`rp-pill ${t.tone}`}>{t.tone === 'live' && <i className="fas fa-circle" style={{ fontSize: 7 }}></i>}{t.label}</span></span>
                  <span className="rp-ev-title">{ev.title}</span>
                  <span className="rp-ev-meta">
                    <i className="fas fa-calendar-day" aria-hidden="true"></i>
                    <span>{eventSpan(ev.event_date, ev.end_date)}{ev.location ? ` · ${ev.location}` : ''}</span>
                  </span>
                </span>
                <span className="rp-ev-tiles">
                  <span className="rp-ev-tile"><b>{s.verified}</b><span>Verified</span></span>
                  <span className="rp-ev-tile"><b>{s.carded}</b><span>Have a card</span></span>
                  <span className={`rp-ev-tile ${s.attended ? 'in' : ''}`}><b>{s.attended}</b><span>Checked in</span></span>
                </span>
                <span className="rp-ev-bar" aria-hidden="true"><span style={{ width: `${pct}%` }}></span></span>
                <span className="rp-ev-foot">
                  <span>
                    {s.verified === 0 ? 'Nobody verified yet'
                      : missing === 0 ? 'Everyone has a card'
                        : `${missing} still without a card`}
                  </span>
                  <b>{t.when === 'today' ? 'Open the door' : missing > 0 && s.verified > 0 ? 'Give cards' : 'Open'}<i className="fas fa-arrow-right"></i></b>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}

export default memo(RfidEventsHome);
