'use client';

// Dashboard > My calendar: a pastor's week on one screen, from the canvas
// (XcYbAzJfPAMweeSrsGSftk, boards "Calendar" and "PhoneCalendar").
//   Day · Week · Month   blocks at their times; the page never scrolls
//   dashed navy          an open request sent to them: Accept or Not for me,
//                        right from the calendar (the first to accept takes it)
//   gold                 theirs, confirmed; dashed gold = awaiting payment
//   navy / blue          church services and meetings (nobody can book them then)
//   right panel          the picked block and what to do next; under it the week
// On a phone: a week strip, the day's list, and a sheet for the picked block.
// The church office (Admin, Super Admin) gets Pastor calendars instead
// (OfficeCalendar); one who is also a pastor can switch between the two.

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  DOW_SHORT, addDays, dayLabel, dowOf, giveLabel, monthLabel, peso, phParts, statusLabel, todayYmd,
} from '@/lib/bookings';
import { api } from '@/components/bookings/BookingBits';
import {
  GiveForm, LEGEND, MonthGrid, Sheet, TimeGrid, ago, answersOf, clock, eventsOf, firstOf, hourSpan, rangeTitle, spanLabel, useNarrow, weekStart,
} from '@/components/bookings/calendarKit';
import OfficeCalendar from '@/components/bookings/OfficeCalendar';
import '@/components/bookings/bookings.css';

const BASE_KEYS = ['open', 'ok', 'pay', 'svc', 'meet'];
const addMonth = (ym, n) => { const [y, m] = ym.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1 + n, 1)); return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}`; };
const daysIn = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };

/** What to do with the picked block (the right panel, or the phone's sheet). */
function Panel({ e, actorId, meName, onOpen, onMessage, onChanged, showToast }) {
  const [giving, setGiving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  useEffect(() => { setGiving(false); setMsg(null); }, [e?.key]);
  if (!e) {
    return (
      <div className="bf-empty">
        <b>Pick something on the calendar</b>
        <span>Click a block to see it here. Open requests are dashed: the first pastor to accept takes them.</span>
      </div>
    );
  }
  const b = e.b;
  const when = `${dayLabel(e.ymd, { year: false })} · ${spanLabel(e.start, e.minutes)}`;

  if (!b) {
    const svc = e.kind === 'svc';
    return (
      <>
        <span className={`bf-chip ${svc ? 'navy' : 'blue'}`}>{svc ? 'Church service' : 'Meeting'}</span>
        <div className="bf-what"><h2>{e.title}</h2><span>{when}</span><span>{e.sub}</span></div>
        <p className="bf-note-box" role="status">{svc ? 'Nobody can book you at this time. It comes from the Weekly Schedule.' : 'Nobody can book you during a meeting you are in.'}</p>
        <div className="bf-actions">
          <button type="button" className="bf-btn" onClick={() => onOpen?.(svc ? 'weekly-schedule' : 'ministry-meetings')}>{svc ? 'Open Weekly Schedule' : 'Open in Meetings'}</button>
        </div>
      </>
    );
  }

  const first = firstOf(b.requesterName);
  const where = b.venuePlace || (b.venueKind === 'venue' ? 'At their venue' : 'At the church');
  const past = new Date(b.startAt).getTime() <= Date.now();
  const from = `${b.requesterName || 'Someone'}${b.requesterKind ? ` · ${b.requesterKind === 'guest' ? 'Guest' : b.requesterKind === 'member' ? 'Church member' : b.requesterKind}` : ''}`;
  const act = async (action, body = {}, ok) => {
    setBusy(true); setMsg(null);
    const r = await api(`/api/bookings/${b.id}`, { method: 'PATCH', body: { actorId, action, ...body } });
    setBusy(false);
    if (!r.ok) {
      setMsg({ tone: 'red', text: r.message });
      if (['TAKEN', 'STALE', 'CLASH'].includes(r.code)) onChanged?.();
      return false;
    }
    if (ok) showToast?.(ok, 'success');
    setGiving(false);
    onChanged?.(r.booking);
    return true;
  };
  const rows = [['From', from]];
  const open = (label = 'Open the booking') => <button type="button" className="bf-btn" onClick={() => onOpen?.('pastor-bookings', { id: b.id })}>{label}</button>;
  const talk = b.requesterKind && b.requesterKind !== 'guest' && onMessage
    ? <button type="button" className="bf-btn" onClick={() => onMessage(b.requesterId)}>Message {first}</button>
    : b.requesterPhone
      ? <a className="bf-btn" href={`tel:${b.requesterPhone.replace(/[^\d+]/g, '')}`}>Call {first}</a>
      : null;
  let chip; let note = null; let actions = null;

  if (e.kind === 'open') {
    chip = <span className="bf-chip navy">Open request · first to accept takes it</span>;
    const others = (b.askedNames || []).filter((n) => n !== meName);
    const asked = others.length ? `You and ${others.length === 1 ? others[0] : `${others.length} other pastors`}` : 'Only you';
    rows.push(['Asked', `${asked}${b.openedAt ? ` · ${ago(b.openedAt)}` : ''}`]);
    answersOf(b).slice(0, 4).forEach((a) => rows.push([a.k, a.v]));
    if (b.note) rows.push(['Note', b.note]);
    actions = giving
      ? <GiveForm b={b} busy={busy} cta="Accept and take it" onCancel={() => setGiving(false)}
        onSend={(g) => act('accept', g, `It is yours. ${first} has been told.`)} />
      : (
        <div className="bf-actions">
          <button type="button" className="bf-btn gold" disabled={busy} onClick={() => setGiving(true)}>Accept and take it</button>
          <button type="button" className="bf-btn" disabled={busy} onClick={() => act('pass', {}, 'Passed. It stays open for the other pastors.')}>Not for me</button>
        </div>
      );
  } else if (e.kind === 'passed') {
    chip = <span className="bf-chip">You passed</span>;
    note = 'It stays open for the other pastors. If nobody accepts it within 24 hours, the church office assigns it.';
    actions = <div className="bf-actions"><button type="button" className="bf-btn" disabled={busy} onClick={() => act('unpass', {}, 'Back on your list.')}>Undo</button></div>;
  } else if (e.kind === 'wait') {
    chip = <span className="bf-chip yellow">Waiting for your answer</span>;
    note = 'The church office gave this one to you. Accept it, suggest a new time, or give it back.';
    answersOf(b).slice(0, 3).forEach((a) => rows.push([a.k, a.v]));
    actions = giving
      ? <GiveForm b={b} busy={busy} cta="Accept" onCancel={() => setGiving(false)} onSend={(g) => act('accept', g, `Accepted. ${first} has been told.`)} />
      : (
        <div className="bf-actions">
          <button type="button" className="bf-btn gold" disabled={busy || past} onClick={() => setGiving(true)}>Accept</button>
          {open('Suggest a new time or give it back')}
        </div>
      );
  } else if (e.kind === 'ok' || e.kind === 'done') {
    const done = e.kind === 'done';
    chip = <span className={`bf-chip ${done ? '' : 'green'}`}>{done ? 'Done' : 'Yours · confirmed'}</span>;
    rows.push(['To give', giveLabel(b)]);
    if (!done) rows.push(['Reminders', `${dayLabel(addDays(e.ymd, -1), { year: false })} and ${dayLabel(e.ymd, { year: false })}, to you and ${first}`]);
    if (done) note = `Marked as done${b.completedAt ? ` on ${dayLabel(phParts(b.completedAt).ymd, { year: false })}` : ''}. ${first} got a thank-you.`;
    actions = (
      <div className="bf-actions">
        {!done && (
          <button type="button" className={`bf-btn ${past ? 'gold' : ''}`} disabled={busy || !past} onClick={() => act('done', {}, `Marked as done. ${first} gets a thank-you.`)}>
            {past ? (busy ? 'Saving…' : 'Mark as done') : `Mark as done · opens ${dayLabel(e.ymd, { year: false })}`}
          </button>
        )}
        {talk}
        {done ? open() : !past && <button type="button" className="bf-btn" onClick={() => onOpen?.('pastor-bookings', { id: b.id })}>Change the time</button>}
      </div>
    );
  } else if (e.kind === 'pay') {
    const review = b.paymentStatus === 'review';
    chip = <span className="bf-chip yellow">{review ? 'Receipt being checked' : 'Awaiting payment'}</span>;
    rows.push(['To give', `${peso(b.amount)} · ${review ? 'receipt sent' : 'not paid yet'}`, review ? '' : 'due']);
    if (b.payBy) rows.push(['Due', `${dayLabel(b.payBy, { year: false })} · then it turns gold`]);
    actions = (
      <div className="bf-actions">
        {!review && <button type="button" className="bf-btn gold" disabled={busy} onClick={() => act('remind', {}, `${first} was reminded to pay.`)}>Remind {first} to pay</button>}
        {open()}
      </div>
    );
  } else if (e.kind === 'newtime') {
    chip = <span className="bf-chip">New time sent</span>;
    if (b.proposedStartAt) rows.push(['New time', `${dayLabel(phParts(b.proposedStartAt).ymd, { year: false })} · ${spanLabel(phParts(b.proposedStartAt).minutes, e.minutes)}`]);
    note = `Waiting for ${first}: they take the new time, or send it to the other pastors.`;
    actions = <div className="bf-actions">{talk}{open()}</div>;
  } else {
    chip = <span className="bf-chip">{statusLabel(b, 'pastor')}</span>;
    actions = <div className="bf-actions">{open()}</div>;
  }

  return (
    <>
      {chip}
      <div className="bf-what"><h2>{b.serviceName}</h2><span>{when}</span><span>{where}</span></div>
      <dl className="bf-dl">
        {rows.map(([k, v, cls]) => <div key={k}><dt>{k}</dt><dd className={cls || undefined}>{v}</dd></div>)}
      </dl>
      {note && <p className="bf-note-box" role="status">{note}</p>}
      {msg && <p className={`bf-note-box ${msg.tone}`} role="alert">{msg.text}</p>}
      {actions}
    </>
  );
}

function MyCalendar({ userData, active, showToast, onOpen, onMessage, switcher }) {
  const actorId = userData?.id;
  const today = todayYmd();
  const narrow = useNarrow(760);
  const [view, setView] = useState('week');
  const [day, setDay] = useState(today);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [state, setState] = useState({ data: null, loading: true, error: '' });
  const [pickedKey, setPickedKey] = useState(null);
  const [sheet, setSheet] = useState(false);

  const mode = narrow ? 'week' : view;
  const range = useMemo(() => {
    if (mode === 'month') return { from: `${month}-01`, days: daysIn(month) };
    if (mode === 'day') return { from: day, days: 1 };
    return { from: weekStart(day), days: 7 };
  }, [mode, day, month]);

  const load = useCallback(async () => {
    if (!actorId) return;
    const r = await api(`/api/bookings/calendar?actorId=${encodeURIComponent(actorId)}&from=${range.from}&days=${range.days}`);
    setState((s) => ({ data: r.ok ? r : s.data, loading: false, error: r.ok ? '' : r.message }));
  }, [actorId, range.from, range.days]);
  useEffect(() => { if (active) load(); }, [active, load]);
  useEffect(() => {
    if (!active) return undefined;
    const t = setInterval(load, 45000);
    return () => clearInterval(t);
  }, [active, load]);

  const data = state.data;
  const events = useMemo(() => eventsOf(data, { side: 'pastor' }), [data]);
  const picked = events.find((e) => e.key === pickedKey)
    || (!narrow && (events.find((e) => e.kind === 'open' && e.ymd >= today) || events.find((e) => e.b && e.ymd >= today))) || null;
  const plan = useMemo(() => data?.plan || {}, [data]);
  const span = useMemo(() => hourSpan(events, Object.values(plan)), [events, plan]);
  const days = Array.from({ length: range.days }, (_, i) => addDays(range.from, i));
  const kinds = new Set(events.map((e) => e.kind));
  const legend = LEGEND.filter(([k]) => BASE_KEYS.includes(k) || kinds.has(k));

  const pick = (e) => { setPickedKey(e.key); if (narrow) setSheet(true); };
  const changed = () => { load(); };
  const openDay = (ymd) => { setDay(ymd); setView('day'); };
  const step = (n) => {
    if (mode === 'month') setMonth(addMonth(month, n));
    else setDay(addDays(day, n * (mode === 'day' ? 1 : 7)));
  };
  const goToday = () => { setDay(today); setMonth(today.slice(0, 7)); };
  const atToday = mode === 'month' ? month === today.slice(0, 7) : mode === 'day' ? day === today : weekStart(day) === weekStart(today);
  const title = mode === 'month' ? monthLabel(month) : mode === 'day' ? dayLabel(day, { weekday: 'long' }) : rangeTitle(weekStart(day), 7);

  // The summary under the panel.
  const inRange = events.filter((e) => e.ymd >= range.from && e.ymd <= addDays(range.from, range.days - 1));
  const n = (k) => inRange.filter((e) => e.kind === k).length;
  const offs = days.filter((d) => plan[d]?.s === 'off').length;
  const sumTitle = mode === 'week' ? 'THIS WEEK' : mode === 'day' ? 'THIS DAY' : 'THIS MONTH';
  const sumLine = `${n('ok')} confirmed · ${n('open')} open ${n('open') === 1 ? 'request' : 'requests'} you can take · ${n('pay')} awaiting payment${n('wait') ? ` · ${n('wait')} to answer` : ''} · ${offs} ${offs === 1 ? 'day' : 'days'} off`;

  const cols = days.map((d) => {
    const p = plan[d];
    const off = p?.s === 'off';
    return {
      key: d,
      nowYmd: d === today ? d : null,
      head: { top: DOW_SHORT[dowOf(d)], big: String(Number(d.slice(8))), today: d === today, aria: `${dayLabel(d, { weekday: 'long' })}: open the day` },
      onHead: mode === 'week' ? () => openDay(d) : undefined,
      off,
      offLabel: off ? (p.why === 'away' ? 'Time away' : 'Day off') : '',
      events: events.filter((e) => e.ymd === d),
    };
  });

  const panelProps = { actorId, meName: data?.pastor?.name || '', onOpen, onMessage, showToast, onChanged: changed };

  // ---------------------------------------------------------------- phone
  if (narrow) {
    const ws = weekStart(day);
    const strip = Array.from({ length: 7 }, (_, i) => addDays(ws, i));
    const list = events.filter((e) => e.ymd === day);
    const p = plan[day];
    const openCount = events.filter((e) => e.kind === 'open').length;
    return (
      <div className="bk-dash bf">
        <div className="bf-head">
          <div className="bf-head-t"><h1>My calendar</h1></div>
          {switcher}
          <button type="button" className="bf-pillbtn" onClick={() => onOpen?.('my-availability')}>My hours</button>
        </div>
        <div className="bf-bar">
          <b className="bf-title" aria-live="polite">{rangeTitle(ws, 7)}</b>
          <span className="bf-grow" />
          {!atToday && <button type="button" className="bf-today" onClick={goToday}>Today</button>}
        </div>
        <div className="bf-strip" role="group" aria-label="Pick a day">
          <button type="button" className="bf-round" aria-label="Last week" onClick={() => setDay(addDays(day, -7))}>‹</button>
          {strip.map((d) => (
            <button key={d} type="button" aria-pressed={d === day} className={d === today ? 'today' : ''} onClick={() => setDay(d)} aria-label={dayLabel(d, { weekday: 'long' })}>
              <small>{DOW_SHORT[dowOf(d)].slice(0, 1)}</small><b>{Number(d.slice(8))}</b>
              <i className={events.some((e) => e.ymd === d && e.b) ? 'on' : ''} aria-hidden="true" />
            </button>
          ))}
          <button type="button" className="bf-round" aria-label="Next week" onClick={() => setDay(addDays(day, 7))}>›</button>
        </div>
        {openCount > 0 && (
          <p className="bf-note-box" role="status"><b>{openCount} open {openCount === 1 ? 'request' : 'requests'}</b> this week. Tap a dashed one to accept it.</p>
        )}
        {state.error && <p className="bf-note-box red" role="alert">{state.error}</p>}
        <div className="bf-agenda" aria-label={dayLabel(day, { weekday: 'long' })}>
          {state.loading && !data ? <div className="bf-skel" /> : (
            <>
              {p?.s === 'off' && <div className="bf-dayoff">{p.why === 'away' ? 'Time away' : 'Day off'} · nobody can book you</div>}
              {list.map((e) => (
                <button key={e.key} type="button" className={`bf-aitem k-${e.kind}`} aria-pressed={sheet && pickedKey === e.key} onClick={() => pick(e)}>
                  <span>{clock(e.start)}</span>
                  <span><b>{e.title}</b><small>{e.sub}</small></span>
                </button>
              ))}
              {!list.length && p?.s !== 'off' && <div className="bf-empty"><b>A free day</b><span>Nothing on {dayLabel(day, { year: false })}.</span></div>}
            </>
          )}
        </div>
        {sheet && picked && (
          <Sheet label={picked.title} onClose={() => setSheet(false)}>
            <Panel e={picked} {...panelProps} />
            <button type="button" className="bf-btn" onClick={() => setSheet(false)}>Close</button>
          </Sheet>
        )}
      </div>
    );
  }

  // ---------------------------------------------------------------- computer
  return (
    <div className="bk-dash bf">
      <div className="bf-head">
        <div className="bf-head-t">
          <h1>My calendar</h1>
          <span>Your bookings, open requests you can take, church services and meetings.</span>
        </div>
        {switcher}
        <button type="button" className="bf-pillbtn" onClick={() => onOpen?.('my-availability')}>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
          Set my hours and days off
        </button>
      </div>

      <div className="bf-bar">
        <div className="bf-sw" role="group" aria-label="View">
          {[['day', 'Day'], ['week', 'Week'], ['month', 'Month']].map(([k, t]) => (
            <button key={k} type="button" aria-pressed={view === k} onClick={() => { setView(k); if (k === 'month') setMonth(day.slice(0, 7)); }}>{t}</button>
          ))}
        </div>
        <button type="button" className="bf-round" aria-label="Earlier" onClick={() => step(-1)}>‹</button>
        <button type="button" className="bf-round" aria-label="Later" onClick={() => step(1)}>›</button>
        <b className="bf-title" aria-live="polite">{title}</b>
        {!atToday && <button type="button" className="bf-today" onClick={goToday}>Today</button>}
        <span className="bf-grow" />
        <div className="bf-legend" aria-label="What the colours mean">
          {legend.map(([k, t]) => <span key={k}><i className={`k-${k}`} aria-hidden="true" />{k === 'ok' ? 'Yours, confirmed' : t}</span>)}
        </div>
      </div>

      {state.error && <p className="bf-note-box red" role="alert">{state.error}</p>}

      <div className="bf-body">
        <section className="bf-card" aria-label="Calendar">
          {state.loading && !data ? <div className="bf-skel" style={{ margin: 14 }} />
            : mode === 'month'
              ? <MonthGrid ym={month} events={events} plan={plan} onDay={openDay} onPick={pick} pickedKey={picked?.key} />
              : <TimeGrid cols={cols} span={span} pickedKey={picked?.key} onPick={pick} label={title} />}
        </section>
        <aside className="bf-panel hide-narrow" aria-label="The picked item">
          <div className="bf-box"><Panel e={picked} {...panelProps} /></div>
          <div className="bf-sum"><b>{sumTitle}</b><span>{sumLine}</span></div>
        </aside>
      </div>
    </div>
  );
}

export default function PastorCalendar({ userData, active = true, showToast, onOpen, onMessage, isPastor = true, isOffice = false }) {
  const [mode, setMode] = useState(isOffice ? 'office' : 'mine');
  const both = isPastor && isOffice;
  const switcher = both ? (
    <div className="bf-sw" role="group" aria-label="Whose calendar">
      <button type="button" aria-pressed={mode === 'mine'} onClick={() => setMode('mine')}>My calendar</button>
      <button type="button" aria-pressed={mode === 'office'} onClick={() => setMode('office')}>Pastor calendars</button>
    </div>
  ) : null;
  if (isOffice && (mode === 'office' || !isPastor)) {
    return <OfficeCalendar userData={userData} active={active} showToast={showToast} onOpen={onOpen} onMessage={onMessage} switcher={switcher} />;
  }
  return <MyCalendar userData={userData} active={active} showToast={showToast} onOpen={onOpen} onMessage={onMessage} switcher={switcher} />;
}

