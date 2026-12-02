'use client';

// Events RFID > one event's door. The day being checked in, four numbers, the
// tap pad (passed in, so the page keeps the readers), what happened at the
// door today, what Joy noticed, and the door list with quick filters.

import { memo, useDeferredValue, useMemo, useRef, useState } from 'react';
import { formatUid, normalizeUid } from '@/lib/rfid';
import { eventTodayKey } from '@/lib/eventFormat';
import {
  cameOn, doorFacts, doorNotes, eventSpan, manilaDayKey, manilaTime, eventTapResult,
} from '@/lib/rfidInsights';
import { JOY_IMG, RowMenu, initials } from './parts';

const PAGE = 150;

const DoorRow = memo(function DoorRow({ r, dayCols, day, hasDays, armed, onAction, up }) {
  const inChosen = cameOn(r, day, hasDays);
  return (
    <tr className={armed ? 'armed' : ''}>
      <td className="c-person">
        <div className="rp-person">
          <span className="rp-av" aria-hidden="true">{initials(r.attendee_name)}</span>
          <span>
            <b>{r.attendee_name}</b>
            <small>{r.church_name || r.attendee_mobile || 'Attendee'}</small>
          </span>
        </div>
      </td>
      <td className="c-more" data-label="Card">
        {r.card ? <span className="rp-uid">{formatUid(r.card.uid)}</span> : <span className="rp-pill warn">No card yet</span>}
      </td>
      {dayCols.map((d) => {
        const came = cameOn(r, d.number, hasDays);
        return (
          <td key={d.number} className="c-more" data-label={d.label}>
            {came ? <span className="rp-pill ok">In{came.attended_at ? ` · ${manilaTime(came.attended_at)}` : ''}</span>
              : d.started ? <span className="rp-pill idle">Not yet</span>
                : <span className="rp-pill idle" title="This day has not started">—</span>}
          </td>
        );
      })}
      <td className="c-acts">
        <div className="rp-actions">
          {armed ? (
            <button type="button" className="rp-btn gold rp-sm" onClick={() => onAction('cancel-give', r)}>
              <span className="rp-spin"></span> Waiting for a tap
            </button>
          ) : !r.card ? (
            <button type="button" className="rp-btn gold rp-sm" onClick={() => onAction('give', r)}>
              <i className="fas fa-id-card"></i>Give card
            </button>
          ) : null}
          {r.card && !armed && (
            <RowMenu
              label={`More for ${r.attendee_name}`}
              up={up}
              items={[
                !inChosen && { label: 'Check in now', icon: 'fa-check', onClick: () => onAction('checkin', r) },
                { label: 'Replace the card', icon: 'fa-arrows-rotate', onClick: () => onAction('give', r) },
                'sep',
                { label: 'Take the card back', icon: 'fa-rotate-left', danger: true, onClick: () => onAction('takeback', r) },
              ]}
            />
          )}
        </div>
      </td>
    </tr>
  );
});

function RfidEventDoor({
  event, days, day, onDay, summary, regs, loading, scans,
  pad, armedId, filter, onFilter, onBack, onRefresh, onAskJoy, onExport, onAction,
}) {
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const listRef = useRef(null);
  const q = useDeferredValue(search).trim().toLowerCase();
  const today = eventTodayKey();
  const hasDays = summary?.hasDays !== false;

  const facts = useMemo(
    () => doorFacts({ regs, summary, days, dayNumber: day, scans }),
    [regs, summary, days, day, scans],
  );
  const notes = useMemo(() => doorNotes(facts), [facts]);
  const chosen = days.find((d) => d.number === facts.day);
  const dayCols = days.length <= 4 ? days : (chosen ? [chosen] : days.slice(0, 1));

  // The door's taps from today, newest first. Only this event's.
  const todays = useMemo(
    () => scans.filter((s) => manilaDayKey(s.scanned_at) === today).slice(0, 7),
    [scans, today],
  );

  const counts = { all: facts.total, nocard: facts.noCard.length, notin: facts.notIn.length, in: facts.inDay.length };
  const rows = useMemo(() => {
    const base = filter === 'nocard' ? facts.noCard : filter === 'notin' ? facts.notIn : filter === 'in' ? facts.inDay : regs;
    if (!q) return base;
    const qUid = normalizeUid(q);
    return base.filter((r) => `${r.attendee_name || ''} ${r.church_name || ''} ${r.attendee_mobile || ''}`.toLowerCase().includes(q)
      || (qUid && r.card && normalizeUid(r.card.uid).includes(qUid)));
  }, [filter, facts, regs, q]);
  const visible = rows.slice(0, limit);

  const showFilter = (f) => {
    onFilter(f);
    setLimit(PAGE);
    requestAnimationFrame(() => listRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

  const prev = facts.perDay.filter((d) => d.number < facts.day).slice(-1)[0];
  // A one-day event has no "Day 1" to speak of.
  const inWord = facts.multiDay ? `In · ${facts.dayLabel}` : 'Checked in';
  const notInWord = facts.multiDay ? `Not in · ${facts.dayLabel}` : 'Not in yet';

  return (
    <>
      <button type="button" className="rp-back" onClick={onBack}><i className="fas fa-arrow-left"></i>All events</button>

      <div className="rp-doorhead">
        <div>
          <h3>{event?.title || 'Event'}</h3>
          <p>{eventSpan(event?.event_date, event?.end_date)}{event?.location ? ` · ${event.location}` : ''}</p>
        </div>
        <div className="rp-doorhead-acts">
          {days.length > 1 && (
            <div className="rp-seg" role="group" aria-label="Which day taps check in for">
              {days.map((d) => (
                <button
                  key={d.number}
                  type="button"
                  className={facts.day === d.number ? 'on' : ''}
                  aria-pressed={facts.day === d.number}
                  disabled={!d.started}
                  title={d.started ? d.when : 'This day has not started yet'}
                  onClick={() => onDay(d.number)}
                >
                  {d.label}{d.dateKey === today ? ' · Today' : ''}
                </button>
              ))}
            </div>
          )}
          <button type="button" className="rp-btn line" onClick={() => onAskJoy()}>
            <i className="fas fa-wand-magic-sparkles"></i>Ask Joy
          </button>
          <button type="button" className="rp-btn line" onClick={() => onExport({ kind: 'door' })}>
            <i className="fas fa-download"></i>Export
          </button>
          <button type="button" className="rp-btn icon" onClick={onRefresh} disabled={loading} aria-label="Refresh the door list" title="Refresh">
            <i className={`fas fa-rotate ${loading ? 'fa-spin' : ''}`}></i>
          </button>
        </div>
      </div>

      <section className="rp-card rp-kpis" aria-label="At a glance">
        <div className="rp-kpi"><span className="rp-lbl">Verified</span><b>{facts.total}</b><span>on the door list</span></div>
        <div className="rp-kpi">
          <span className="rp-lbl">Have a card</span>
          <b>{facts.carded}<small>of {facts.total}</small></b>
          <span>{facts.noCard.length ? `${facts.noCard.length} still ${facts.noCard.length === 1 ? 'needs' : 'need'} one` : 'everyone has one'}</span>
        </div>
        <div className="rp-kpi">
          <span className="rp-lbl">{inWord}</span>
          <b className="ok">{facts.inDay.length}<small>of {facts.total}</small></b>
          <span>{prev ? `${prev.label} had ${prev.came}` : facts.notIn.length ? `${facts.notIn.length} not in yet` : 'everyone is in'}</span>
        </div>
        <div className="rp-kpi">
          <span className="rp-lbl">Taps today</span>
          <b className={facts.strangers.length ? 'warn' : ''}>{facts.tapsToday}</b>
          <span>{facts.strangers.length ? `${facts.strangers.length} unknown ${facts.strangers.length === 1 ? 'card' : 'cards'}` : 'at this door'}</span>
        </div>
      </section>

      <div className="rp-split">
        {pad}
        <div className="rp-side">
          <section className="rp-card rp-side-card" aria-label="At the door today">
            <div className="rp-side-head"><h3>At the door today</h3><span>This event only</span></div>
            {todays.length === 0 ? (
              <p className="rp-taps-empty">No taps at this door today yet.</p>
            ) : (
              <ul className="rp-taps">
                {todays.map((s) => {
                  const res = eventTapResult(s.result);
                  return (
                    <li key={s.id || `${s.uid}-${s.scanned_at}`}>
                      <time>{manilaTime(s.scanned_at)}</time>
                      <span className="who">
                        <b>{s.registration?.attendee_name || (s.registration_id ? 'Attendee' : 'Unknown card')}</b>
                        <code>{formatUid(s.uid)}</code>
                      </span>
                      <span className={`rp-pill ${res.tone}`}>{res.label}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="rp-card rp-joy" aria-label="Joy noticed">
            <div className="rp-joy-head">
              <img src={JOY_IMG} alt="Joy" />
              <div><h3>Joy noticed</h3><span>From the door list and today&apos;s taps</span></div>
            </div>
            <ul className="rp-notes">
              {notes.map((n) => (
                <li key={n.text}>
                  <span>{n.text}</span>
                  {n.filter && n.filter !== filter && (
                    <button type="button" className="rp-linkbtn" onClick={() => showFilter(n.filter)}>Show</button>
                  )}
                </li>
              ))}
            </ul>
            <button type="button" className="rp-linkbtn" onClick={() => onAskJoy()}>
              Ask Joy a question<i className="fas fa-arrow-right"></i>
            </button>
          </section>
        </div>
      </div>

      <section className="rp-card rp-list" aria-label="Door list" data-rp-list ref={listRef} style={{ scrollMarginTop: 16 }}>
        <div className="rp-list-head">
          <h3>Door list <span className="rp-count">{facts.total}</span></h3>
          <div className="rp-seg" role="group" aria-label="Show">
            {[
              ['all', 'All'],
              ['nocard', 'No card'],
              ['notin', notInWord],
              ['in', inWord],
            ].map(([k, label]) => (
              <button key={k} type="button" className={filter === k ? 'on' : ''} aria-pressed={filter === k} onClick={() => { onFilter(k); setLimit(PAGE); }}>
                {label} <em>{counts[k]}</em>
              </button>
            ))}
          </div>
          <label className="rp-search">
            <i className="fas fa-magnifying-glass" aria-hidden="true"></i>
            <input
              type="search"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setLimit(PAGE); }}
              placeholder="Search name, church, mobile or card"
              aria-label="Search the door list"
              autoComplete="new-password"
              data-lpignore="true"
              data-form-type="other"
            />
          </label>
          <button type="button" className="rp-btn line rp-sm" onClick={() => onExport({ kind: 'door', filter })} disabled={!rows.length}>
            <i className="fas fa-download"></i>Export this list
          </button>
        </div>

        {loading && !regs.length ? (
          <p className="rp-empty"><span className="rp-spin"></span> Loading the door list…</p>
        ) : !regs.length ? (
          <p className="rp-empty">Nobody is verified for this event yet. Only verified registrations can get a card; verify them under Events first.</p>
        ) : !rows.length ? (
          <p className="rp-empty">Nobody matches. <button type="button" className="rp-linkbtn" onClick={() => { onFilter('all'); setSearch(''); }}>Show everyone</button></p>
        ) : (
          <table className="rp-table">
            <thead>
              <tr>
                <th scope="col">Attendee</th>
                <th scope="col">Card</th>
                {dayCols.map((d) => (
                  <th key={d.number} scope="col" className={d.number === facts.day ? 'now' : ''}>
                    {d.label}{d.dateKey === today ? ' · Today' : ''}
                  </th>
                ))}
                <th scope="col"><span className="rp-sr">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {visible.map((r, i) => (
                <DoorRow
                  key={r.id}
                  r={r}
                  dayCols={dayCols}
                  day={facts.day}
                  hasDays={hasDays}
                  armed={armedId === r.id}
                  onAction={onAction}
                  up={visible.length > 4 && i >= visible.length - 2}
                />
              ))}
            </tbody>
          </table>
        )}
        <div className="rp-list-foot">
          <span>
            {rows.length > visible.length ? `Showing ${visible.length} of ${rows.length}` : `${rows.length} ${rows.length === 1 ? 'person' : 'people'}`}
            {' · '}Only verified registrations are on the door list.
          </span>
          {rows.length > visible.length && (
            <button type="button" className="rp-btn rp-sm" onClick={() => setLimit((n) => n + PAGE)}>Show more</button>
          )}
        </div>
      </section>
    </>
  );
}

export default memo(RfidEventDoor);
