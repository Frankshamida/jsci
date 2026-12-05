'use client';

// Dashboard > Pastor calendars (the church office: Admin, Super Admin), from
// the canvas (XcYbAzJfPAMweeSrsGSftk, board "OfficeCalendar"). One screen:
//   One day · all pastors    "Not taken yet" and every pastor side by side
//   One week · one pastor    that pastor's seven days
//   Needs a pastor (right)   requests nobody took in 24 hours, or every pastor
//                            asked passed, or one a pastor gave back: pick a
//                            free pastor and assign it
//   Still waiting            open requests under 24 hours old (no action yet)

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ACTIVE_STATUSES, DOW_SHORT, addDays, dayLabel, dowOf, phParts, todayYmd,
} from '@/lib/bookings';
import { api } from '@/components/bookings/BookingBits';
import {
  LEGEND, Sheet, TimeGrid, ago, clock, eventsOf, firstOf, hourSpan, rangeTitle, spanLabel, useNarrow, weekStart,
} from '@/components/bookings/calendarKit';
import '@/components/bookings/bookings.css';

const ini = (name) => String(name || '').replace(/^(Ptr\.|Pastor|Dr\.|Rev\.)\s+/i, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
const short = (name) => String(name || '').replace(/^Ptr\.\s+/i, '');
const hoursSince = (iso) => Math.floor((Date.now() - new Date(iso).getTime()) / 3600e3);

/** Why a booking needs the office, in a few words. */
function whyNeeds(b) {
  if (b.open) {
    if (b.askedCount > 0 && b.passedCount >= b.askedCount) return b.askedCount === 2 ? 'Both pastors asked passed' : b.askedCount === 1 ? 'The one pastor asked passed' : `All ${b.askedCount} pastors asked passed`;
    if (!b.askedCount) return 'No pastor was free then';
    const h = hoursSince(b.openedAt);
    if (h >= 24) return `${b.askedCount} asked · no answer in ${h} hours`;
    return 'Soon, and nobody took it yet';
  }
  if (b.status === 'declined') return `${b.pastorName || 'The pastor'} gave it back`;
  return `${b.pastorName || 'The pastor'} asked the office to move it`;
}
const needsOffice = (b) => new Date(b.startAt).getTime() > Date.now()
  && (b.status === 'declined' || (b.needsReassign && ACTIVE_STATUSES.includes(b.status)));

/** Assign one request: the pastors free then, pick one, Assign. */
export function Assign({ b, actorId, onDone, onMessage, onOpen }) {
  const [list, setList] = useState(null);
  const [err, setErr] = useState('');
  const [choice, setChoice] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let on = true;
    setList(null); setChoice(''); setErr('');
    api(`/api/bookings/${b.id}?actorId=${encodeURIComponent(actorId)}&who=free`).then((r) => {
      if (!on) return;
      if (r.ok) setList(r.pastors || []); else { setErr(r.message); setList([]); }
    });
    return () => { on = false; };
  }, [b.id, actorId]);
  const at = phParts(b.startAt);
  const first = firstOf(b.requesterName);
  const chosen = (list || []).find((p) => p.id === choice);
  const assign = async () => {
    if (!chosen) return;
    setBusy(true); setErr('');
    const r = await api(`/api/bookings/${b.id}`, { method: 'PATCH', body: { actorId, action: 'assign', pastorId: chosen.id } });
    setBusy(false);
    if (!r.ok) { setErr(r.message); return; }
    onDone(`${b.serviceName} went to ${chosen.name}. It waits on their calendar for their answer, and ${first} is told.`);
  };
  return (
    <div className="bf-assign">
      <b>Assign {b.serviceName} · {dayLabel(at.ymd, { year: false })}</b>
      <span className="bf-fine">{b.requesterName}{b.requesterKind ? ` · ${b.requesterKind === 'guest' ? 'Guest' : 'Church member'}` : ''} · {spanLabel(at.minutes, Number(b.minutes) || 60)}</span>
      {list === null ? <div className="bf-skel" style={{ minHeight: 120 }} /> : (
        <div className="bf-options" role="radiogroup" aria-label="Pastor">
          {list.map((p) => (
            <button key={p.id} type="button" role="radio" aria-checked={choice === p.id} disabled={!p.free} onClick={() => setChoice(p.id)}>
              <span className="bf-gh-av" aria-hidden="true">{p.initials || ini(p.name)}</span>
              <span><b>{p.name}</b><span className={p.free && !p.passed ? 'free' : ''}>{p.free ? (p.passed ? 'Free · passed on it' : 'Free then') : p.why}</span></span>
            </button>
          ))}
          {!list.length && !err && <p className="bf-note-box">No pastors to show.</p>}
        </div>
      )}
      {err && <p className="bf-note-box red" role="alert">{err}</p>}
      <button type="button" className="bf-btn gold" disabled={!chosen || busy} onClick={assign}>{busy ? 'Assigning…' : chosen ? `Assign to ${short(chosen.name)}` : 'Pick a free pastor'}</button>
      {b.requesterKind === 'member' && onMessage
        ? <button type="button" className="bf-linkbtn" onClick={() => onMessage(b.requesterId)}>Message {first} instead</button>
        : b.requesterPhone ? <a className="bf-linkbtn" href={`tel:${b.requesterPhone.replace(/[^\d+]/g, '')}`}>Call {first} instead</a> : null}
      <button type="button" className="bf-linkbtn" onClick={() => onOpen?.('pastor-bookings', { id: b.id })}>Open in Church Bookings</button>
    </div>
  );
}

/** The tray on the right: needs a pastor, the picked block, still waiting. */
function Tray({ all, sel, setSel, picked, actorId, onAssigned, onMessage, onOpen, done, compact = false }) {
  const needs = all.filter(needsOffice).sort((a, b) => a.startAt.localeCompare(b.startAt));
  const waiting = all.filter((b) => b.open && !b.needsReassign && new Date(b.startAt).getTime() > Date.now())
    .sort((a, b) => a.openedAt.localeCompare(b.openedAt));
  const cur = needs.find((b) => b.id === sel) || null;
  if (compact) {
    if (cur) return <Assign key={cur.id + cur.updatedAt} b={cur} actorId={actorId} onDone={onAssigned} onMessage={onMessage} onOpen={onOpen} />;
    if (!picked) return null;
  }
  return (
    <>
      {!compact && <div className="bf-tray-h"><h2>Needs a pastor</h2><span className="bf-count">{needs.length}</span></div>}
      {!compact && <span className="bf-fine">Nobody accepted within 24 hours, every pastor asked passed, or a pastor gave it back.</span>}
      {!compact && needs.map((b) => {
        const at = phParts(b.startAt);
        return (
          <button key={b.id} type="button" className="bf-need" aria-pressed={sel === b.id} onClick={() => setSel(b.id, at.ymd)}>
            <b>{b.serviceName}</b>
            <span>{dayLabel(at.ymd, { year: false })} · {spanLabel(at.minutes, Number(b.minutes) || 60)} · {firstOf(b.requesterName)}</span>
            <small>{whyNeeds(b)}</small>
          </button>
        );
      })}
      {!compact && !needs.length && <p className="bf-note-box green" role="status">Every request has a pastor. Nice.</p>}
      {done && <p className="bf-note-box green" role="status">{done}</p>}
      {cur && <Assign key={cur.id + cur.updatedAt} b={cur} actorId={actorId} onDone={onAssigned} onMessage={onMessage} onOpen={onOpen} />}
      {picked && !cur && (
        <div className="bf-picked">
          <span className={`bf-chip ${picked.kind === 'svc' ? 'navy' : picked.kind === 'meet' ? 'blue' : picked.kind === 'ok' ? 'green' : picked.kind === 'pay' ? 'yellow' : picked.kind === 'need' ? 'red' : ''}`}>
            {LEGEND.find(([k]) => k === picked.kind)?.[1] || 'Booking'}
          </span>
          <b>{picked.title}</b>
          <span>{dayLabel(picked.ymd, { year: false })} · {spanLabel(picked.start, picked.minutes)}</span>
          <span className="bf-fine">
            {picked.b
              ? picked.b.open
                ? `${picked.b.requesterName} · asked ${(picked.b.askedNames || []).map(short).join(', ') || 'nobody'} · sent ${ago(picked.b.openedAt)}`
                : `${picked.b.requesterName} · ${picked.b.pastorName || 'no pastor yet'}`
              : picked.sub}
          </span>
          {picked.b && <button type="button" className="bf-linkbtn" onClick={() => onOpen?.('pastor-bookings', { id: picked.b.id })}>Open in Church Bookings</button>}
        </div>
      )}
      {!compact && <div className="bf-waiting">
        <b>STILL WAITING, UNDER 24 HOURS</b>
        {waiting.length
          ? waiting.slice(0, 6).map((b) => <span key={b.id}>{b.serviceName} · {dayLabel(phParts(b.startAt).ymd, { year: false, weekday: false })} · sent {ago(b.openedAt)}</span>)
          : <span>Nothing waiting.</span>}
      </div>}
    </>
  );
}

export default function OfficeCalendar({ userData, active = true, showToast, onOpen, onMessage, switcher }) {
  const actorId = userData?.id;
  const today = todayYmd();
  const narrow = useNarrow(980);
  const [view, setView] = useState('day');
  const [day, setDay] = useState(today);
  const [one, setOne] = useState('');
  const [hidden, setHidden] = useState([]);
  const [cal, setCal] = useState({ data: null, loading: true, error: '' });
  const [all, setAll] = useState([]);
  const [sel, setSelId] = useState('');
  const [pickedKey, setPickedKey] = useState(null);
  const [done, setDone] = useState('');
  const [phoneTab, setPhoneTab] = useState('needs');
  const [sheet, setSheet] = useState(false);

  const from = view === 'day' ? day : weekStart(day);
  const loadCal = useCallback(async () => {
    if (!actorId) return;
    const q = view === 'day'
      ? `all=1&from=${from}&days=1`
      : `from=${from}&days=7${one ? `&pastorId=${encodeURIComponent(one)}` : ''}`;
    const r = await api(`/api/bookings/calendar?actorId=${encodeURIComponent(actorId)}&${q}`);
    setCal((s) => ({ data: r.ok ? r : s.data, loading: false, error: r.ok ? '' : r.message }));
    if (r.ok && view === 'week' && !one && r.pastor) setOne(r.pastor.id);
  }, [actorId, view, from, one]);
  const loadAll = useCallback(async () => {
    if (!actorId) return;
    const r = await api(`/api/bookings?actorId=${encodeURIComponent(actorId)}&scope=office`);
    if (r.ok) setAll(r.bookings || []);
  }, [actorId]);
  useEffect(() => { if (active) loadCal(); }, [active, loadCal]);
  useEffect(() => { if (active) loadAll(); }, [active, loadAll]);
  useEffect(() => {
    if (!active) return undefined;
    const t = setInterval(() => { loadCal(); loadAll(); }, 45000);
    return () => clearInterval(t);
  }, [active, loadCal, loadAll]);

  const data = cal.data;
  const pastors = useMemo(() => (data?.pastors || []), [data]);
  const people = pastors;

  const events = useMemo(() => eventsOf(data, { side: 'office' }), [data]);
  const picked = events.find((e) => e.key === pickedKey) || null;
  const span = useMemo(() => hourSpan(events), [events]);

  const cols = useMemo(() => {
    if (!data) return [];
    if (view === 'day') {
      const openHere = events.filter((e) => e.b && !e.b.pastorId);
      const lanes = [{
        key: 'open', cls: 'open',
        head: { lane: true, ini: '?', avClass: 'gold', big: 'Not taken yet', sub: `${openHere.length} open`, aria: 'Not taken yet' },
        events: openHere,
      }];
      (data.pastors || []).filter((p) => !hidden.includes(p.id)).forEach((p) => {
        const plan = p.plan?.[day];
        const off = plan?.s === 'off';
        const mine = events.filter((e) => (e.kind === 'svc') || (e.kind === 'meet' && (e.for || []).includes(p.id)) || (e.b && e.b.pastorId === p.id));
        const n = mine.filter((e) => e.b).length;
        lanes.push({
          key: p.id, off,
          offLabel: off ? (plan.why === 'away' ? 'Time away' : 'Day off') : '',
          head: { lane: true, ini: p.initials || ini(p.name), big: short(p.name), sub: off ? (plan.why === 'away' ? 'Time away' : 'Day off') : `${n} ${n === 1 ? 'booking' : 'bookings'}`, aria: p.name },
          events: mine,
        });
      });
      return lanes;
    }
    return Array.from({ length: 7 }, (_, i) => {
      const d = addDays(from, i);
      const plan = data.plan?.[d];
      const off = plan?.s === 'off';
      const list = events.filter((e) => e.ymd === d);
      return {
        key: d, off, nowYmd: d === today ? d : null,
        offLabel: off ? (plan.why === 'away' ? 'Time away' : 'Day off') : '',
        head: { top: DOW_SHORT[dowOf(d)], big: String(Number(d.slice(8))), today: d === today, sub: off ? 'Off' : `${list.filter((e) => e.b).length || 'No'} bookings`, aria: `${dayLabel(d, { weekday: 'long' })}: open the day` },
        onHead: () => { setDay(d); setView('day'); },
        events: list,
      };
    });
  }, [data, view, events, hidden, day, from, today]);

  // the now line on the day view: every lane is today
  const colsNow = view === 'day' && day === today ? cols.map((c) => ({ ...c, nowYmd: today })) : cols;

  const setSel = (id, ymd) => {
    setSelId(id); setDone(''); setPickedKey(null);
    if (ymd) { setDay(ymd); setView('day'); }
    if (narrow) setSheet(true);
  };
  const onAssigned = (text) => {
    setSelId(''); setDone(text); setSheet(false);
    showToast?.('Assigned.', 'success');
    loadAll(); loadCal();
  };
  const pick = (e) => { setPickedKey(e.key); setSelId(''); setDone(''); if (narrow) setSheet(true); };
  const step = (n) => setDay(addDays(day, n * (view === 'day' ? 1 : 7)));
  const title = view === 'day' ? dayLabel(day, { weekday: 'long' }) : rangeTitle(from, 7);
  const atToday = view === 'day' ? day === today : weekStart(day) === weekStart(today);
  const legend = LEGEND.filter(([k]) => ['open', 'need', 'ok', 'pay', 'svc', 'meet'].includes(k));
  const trayProps = { all, sel, setSel, picked, actorId, onAssigned, onMessage, onOpen, done };

  const chips = (
    <>
      <span className="bf-fine">{view === 'day' ? 'Show' : 'Pastor'}</span>
      <div className="bf-chips">
        {people.map((p) => {
          const on = view === 'day' ? !hidden.includes(p.id) : one === p.id;
          return (
            <button key={p.id} type="button" className="bf-pchip" aria-pressed={on}
              onClick={() => (view === 'day'
                ? setHidden(on ? [...hidden, p.id] : hidden.filter((x) => x !== p.id))
                : setOne(p.id))}>
              <span className="bf-gh-av" aria-hidden="true">{p.initials || ini(p.name)}</span>{short(p.name)}
            </button>
          );
        })}
      </div>
    </>
  );

  // ---------------------------------------------------------------- phone
  if (narrow) {
    const needN = all.filter(needsOffice).length;
    const dayList = events.filter((e) => e.ymd === day).sort((a, b) => a.start - b.start);
    return (
      <div className="bk-dash bf">
        <div className="bf-head">
          <div className="bf-head-t"><h1>Pastor calendars</h1></div>
          {switcher}
        </div>
        <div className="bf-sw" role="group" aria-label="Show">
          <button type="button" aria-pressed={phoneTab === 'needs'} onClick={() => setPhoneTab('needs')}>Needs a pastor{needN ? ` · ${needN}` : ''}</button>
          <button type="button" aria-pressed={phoneTab === 'day'} onClick={() => { setPhoneTab('day'); setView('day'); }}>The day</button>
        </div>
        {phoneTab === 'needs' ? (
          <div className="bf-agenda bf-tray">
            <Tray {...trayProps} sel="" picked={null} />
          </div>
        ) : (
          <>
            <div className="bf-bar">
              <button type="button" className="bf-round" aria-label="Day before" onClick={() => step(-1)}>‹</button>
              <b className="bf-title" aria-live="polite">{dayLabel(day, { year: false })}</b>
              <button type="button" className="bf-round" aria-label="Day after" onClick={() => step(1)}>›</button>
              <span className="bf-grow" />
              {!atToday && <button type="button" className="bf-today" onClick={() => setDay(today)}>Today</button>}
            </div>
            <div className="bf-agenda">
              {cal.loading && !data ? <div className="bf-skel" /> : (
                <>
                  {dayList.map((e) => (
                    <button key={e.key} type="button" className={`bf-aitem k-${e.kind}`} onClick={() => pick(e)}>
                      <span>{clock(e.start)}</span>
                      <span><b>{e.title}</b><small>{e.b ? (e.b.pastorName ? `${short(e.b.pastorName)} · ${e.sub}` : e.sub) : e.sub}</small></span>
                    </button>
                  ))}
                  {!dayList.length && <div className="bf-empty"><b>A quiet day</b><span>Nothing booked on {dayLabel(day, { year: false })}.</span></div>}
                </>
              )}
            </div>
          </>
        )}
        {sheet && (sel || picked) && (
          <Sheet label={sel ? 'Assign a pastor' : picked?.title || 'Booking'} onClose={() => { setSheet(false); setSelId(''); }}>
            <Tray {...trayProps} compact />
            <button type="button" className="bf-btn" onClick={() => { setSheet(false); setSelId(''); }}>Close</button>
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
          <h1>Pastor calendars</h1>
          <span>Every pastor side by side. Requests nobody took wait for you on the right.</span>
        </div>
        {switcher}
        <div className="bf-sw" role="group" aria-label="View">
          {[['day', 'One day · all pastors'], ['week', 'One week · one pastor']].map(([k, t]) => (
            <button key={k} type="button" aria-pressed={view === k} onClick={() => { setView(k); setPickedKey(null); }}>{t}</button>
          ))}
        </div>
      </div>

      <div className="bf-bar">
        <button type="button" className="bf-round" aria-label="Earlier" onClick={() => step(-1)}>‹</button>
        <button type="button" className="bf-round" aria-label="Later" onClick={() => step(1)}>›</button>
        <b className="bf-title" aria-live="polite">{title}</b>
        {!atToday && <button type="button" className="bf-today" onClick={() => setDay(today)}>Today</button>}
        <span className="bf-grow" />
        {chips}
      </div>

      {cal.error && <p className="bf-note-box red" role="alert">{cal.error}</p>}

      <div className="bf-body">
        <section className="bf-card" aria-label="Calendars">
          {cal.loading && !data ? <div className="bf-skel" style={{ margin: 14 }} />
            : <TimeGrid cols={colsNow} span={span} pickedKey={pickedKey} onPick={pick} label={title} />}
          <div className="bf-legend bf-legend-foot" aria-label="What the colours mean">
            {legend.map(([k, t]) => <span key={k}><i className={`k-${k}`} aria-hidden="true" />{t}</span>)}
          </div>
        </section>
        <aside className="bf-box bf-tray" aria-label="Needs a pastor">
          <Tray {...trayProps} />
        </aside>
      </div>
    </div>
  );
}

