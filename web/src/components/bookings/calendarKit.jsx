'use client';

// The pieces My calendar (PastorCalendar) and Pastor calendars
// (OfficeCalendar) share, from the "fits the screen" canvas
// (XcYbAzJfPAMweeSrsGSftk, boards Calendar, OfficeCalendar, PhoneCalendar):
//   eventsOf      a calendar's bookings, open requests, church services and
//                 meetings as blocks, each with a kind (its colour)
//   TimeGrid      day columns over the hours, blocks at their times; it
//                 stretches to the window height, so the page never scrolls
//   MonthGrid     the month, a few blocks a day
//   GiveForm      Accept: what they should give (amount, love offering,
//                 donation, free) and Take it
//   useNarrow     a phone-sized window (the phone layouts)

import { useEffect, useMemo, useState } from 'react';
import {
  DOW_SHORT, GIVE_KINDS, addDays, dayLabel, dowOf, hmToMin, minToHm, monthCells, peso, phParts, serviceBySlug,
  suggestedFor, timeLabel, todayYmd,
} from '@/lib/bookings';
import './fit.css';

export const firstOf = (name) => String(name || 'them').trim().split(/\s+/)[0] || 'them';
export const shortDay = (ymd) => dayLabel(ymd, { year: false });
export const weekStart = (ymd) => addDays(ymd, -dowOf(ymd));
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Dec 13 – 19, 2026", "Dec 27, 2026 – Jan 2, 2027" */
export function rangeTitle(from, days) {
  const to = addDays(from, days - 1);
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  if (days === 1) return dayLabel(from, { weekday: 'long' });
  if (fy !== ty) return `${MON[fm - 1]} ${fd}, ${fy} – ${MON[tm - 1]} ${td}, ${ty}`;
  if (fm !== tm) return `${MON[fm - 1]} ${fd} – ${MON[tm - 1]} ${td}, ${ty}`;
  return `${MON[fm - 1]} ${fd} – ${td}, ${ty}`;
}

/** "10:00–11:30 AM" from a start (minutes) and a length. */
export function spanLabel(start, minutes) {
  const end = Math.min(start + minutes, 1439);
  const a = minToHm(start); const b = minToHm(end);
  const ap = (m) => (m >= 720 ? 'PM' : 'AM');
  const part = (hm) => { const [h, m] = hm.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')}`; };
  return ap(start) === ap(end) ? `${part(a)}–${part(b)} ${ap(end)}` : `${part(a)} ${ap(start)}–${part(b)} ${ap(end)}`;
}

/** A clock time, short: "2 PM", "2:30 PM". */
export function clock(min) {
  const h = Math.floor(min / 60) % 24;
  const m = min % 60;
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h >= 12 ? 'PM' : 'AM'}`;
}

/** A block's time, short: "10–11 AM", "9–11:30 AM", "11 AM–12 PM". */
export function blockTime(start, minutes) {
  const a = clock(start);
  const b = clock(Math.min(start + minutes, 1439));
  const [an, ap] = a.split(' ');
  return ap === b.split(' ')[1] ? `${an}–${b}` : `${a}–${b}`;
}

/** "12 min ago", "3 hrs ago", "2 days ago" */
export function ago(iso) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 90) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) { const h = Math.round(s / 3600); return `${h} ${h === 1 ? 'hr' : 'hrs'} ago`; }
  const d = Math.round(s / 86400);
  return `${d} ${d === 1 ? 'day' : 'days'} ago`;
}

// What each colour means (the legend), in the order it is shown.
export const LEGEND = [
  ['open', 'Open request'], ['need', 'Needs a pastor'], ['wait', 'Waiting for your answer'], ['ok', 'Confirmed'],
  ['pay', 'Awaiting payment'], ['newtime', 'New time sent'], ['done', 'Done'], ['svc', 'Church service'], ['meet', 'Meeting'],
];

/** A booking's kind on a calendar, seen by `side` (pastor | office). */
export function kindOf(b, side = 'pastor') {
  if (b.open) {
    if (side === 'office') return b.needsReassign ? 'need' : 'open';
    return b.passedByMe ? 'passed' : 'open';
  }
  if (b.status === 'pending') return b.needsReassign && side === 'office' ? 'need' : 'wait';
  if (b.status === 'new_time') return 'newtime';
  if (b.status === 'awaiting_payment') return 'pay';
  if (b.status === 'confirmed') return 'ok';
  if (b.status === 'completed') return 'done';
  return null;
}

/** One line under a block's title. */
function subOf(b, kind) {
  const who = b.requesterName || 'Someone';
  if (kind === 'open') return `${who} · ${b.askedCount > 1 ? `${b.askedCount} pastors asked` : 'asked you'}`;
  if (kind === 'passed') return 'You passed';
  if (kind === 'need') return `${who} · no pastor yet`;
  if (kind === 'wait') return `${who} · answer it`;
  if (kind === 'newtime') return `${who} · waiting for them`;
  if (kind === 'pay') return b.paymentStatus === 'review' ? `${who} · receipt being checked` : `${who} · ${peso(b.amount)} due ${b.payBy ? dayLabel(b.payBy, { year: false, weekday: false }) : ''}`;
  if (kind === 'ok') {
    if (b.giveKind === 'amount') return `${who} · ${peso(b.paidAmount || b.amount)} ${b.paymentStatus === 'paid' ? 'paid' : 'unpaid'}`;
    return `${who} · ${b.giveKind === 'love' ? 'love offering' : b.giveKind === 'donation' ? 'donation' : 'free'}`;
  }
  if (kind === 'done') return `${who} · done`;
  return '';
}

/**
 * Everything on a calendar as blocks: [{ key, ymd, start, minutes, title, sub,
 * kind, b?, pastorId?, extra }]. `side`: pastor | office.
 */
export function eventsOf(data, { side = 'pastor' } = {}) {
  if (!data) return [];
  const out = [];
  (data.services || []).forEach((s) => out.push({ key: `svc-${s.ymd}-${s.hm}`, ymd: s.ymd, start: hmToMin(s.hm), minutes: s.minutes, title: s.name, sub: 'Main sanctuary', kind: 'svc', svc: s }));
  (data.meetings || []).forEach((m) => {
    const p = phParts(m.at);
    out.push({ key: `m-${m.id}`, ymd: p.ymd, start: p.minutes, minutes: 60, title: m.title, sub: m.location || 'Meeting', kind: 'meet', meet: m, for: m.for || null });
  });
  (data.bookings || []).forEach((b) => {
    const kind = kindOf(b, side);
    if (!kind) return;
    const at = phParts(b.startAt);
    const minutes = Number(b.minutes) || 60;
    out.push({ key: b.id, ymd: at.ymd, start: at.minutes, minutes, title: b.serviceName, sub: subOf(b, kind), kind, b, pastorId: b.pastorId || null });
    if (b.status === 'new_time' && b.proposedStartAt) {
      const p = phParts(b.proposedStartAt);
      out.push({ key: `${b.id}-new`, ymd: p.ymd, start: p.minutes, minutes, title: b.serviceName, sub: `New time · ${b.requesterName || ''}`, kind: 'newtime', b, pastorId: b.pastorId || null });
    }
  });
  return out.sort((a, b) => a.ymd.localeCompare(b.ymd) || a.start - b.start);
}

/** Side-by-side lanes for blocks that overlap in one column. */
function layout(list) {
  const sorted = [...list].sort((a, b) => a.start - b.start || b.minutes - a.minutes);
  const out = [];
  let group = [];
  let groupEnd = -1;
  const flush = () => {
    const lanes = [];
    group.forEach((e) => {
      let lane = lanes.findIndex((end) => end <= e.start);
      if (lane === -1) { lane = lanes.length; lanes.push(0); }
      lanes[lane] = e.start + Math.max(e.minutes, 30);
      out.push({ ...e, lane });
    });
    out.slice(out.length - group.length).forEach((e) => { e.lanes = lanes.length; });
    group = [];
  };
  sorted.forEach((e) => {
    if (group.length && e.start >= groupEnd) flush();
    group.push(e);
    groupEnd = Math.max(groupEnd, e.start + Math.max(e.minutes, 30));
  });
  if (group.length) flush();
  return out;
}

/** The hours a grid shows: 7 AM to 9 PM, wider if something is outside. */
export function hourSpan(events, plans = []) {
  let lo = 7 * 60; let hi = 21 * 60;
  events.forEach((e) => { lo = Math.min(lo, Math.floor(e.start / 60) * 60); hi = Math.max(hi, Math.ceil((e.start + e.minutes) / 60) * 60); });
  plans.forEach((p) => { if (p?.from) lo = Math.min(lo, Math.floor(hmToMin(p.from) / 60) * 60); if (p?.to) hi = Math.max(hi, Math.ceil(hmToMin(p.to) / 60) * 60); });
  return { lo: Math.max(0, lo), hi: Math.min(24 * 60, hi) };
}

/** Is the church clock "now" inside this day? -> minutes, or null. */
export function nowOn(ymd) {
  const p = phParts(Date.now());
  return p.ymd === ymd ? p.minutes : null;
}

/**
 * Columns over the hours. cols: [{ key, head: { top, big, sub, today, off },
 * events, off, onHead? }]. Blocks are buttons when onPick is given.
 */
export function TimeGrid({ cols, span, pickedKey, onPick, label = 'Calendar', headWidth }) {
  const hours = [];
  for (let m = span.lo; m < span.hi; m += 60) hours.push(m);
  const total = span.hi - span.lo;
  const pct = (m) => `${((m - span.lo) / total) * 100}%`;
  return (
    <div className="bf-grid" role="grid" aria-label={label} style={{ '--cols': cols.length, '--hours': hours.length, ...(headWidth ? { '--gutter': headWidth } : {}) }}>
      <div className="bf-grid-corner" aria-hidden="true" />
      <div className="bf-grid-heads" role="row">
        {cols.map((c) => (
          <div key={c.key} role="columnheader" className={`bf-gh ${c.head.today ? 'today' : ''} ${c.head.lane ? 'lane' : ''} ${c.cls || ''}`}>
            {c.head.lane ? (
              <>
                <span className={`bf-gh-av ${c.head.avClass || ''}`} aria-hidden="true">{c.head.ini}</span>
                <span className="bf-gh-name"><b>{c.head.big}</b>{c.head.sub && <span className="bf-gh-sub">{c.head.sub}</span>}</span>
              </>
            ) : (
              <>
                {c.onHead
                  ? <button type="button" className="bf-gh-btn" onClick={c.onHead} aria-label={c.head.aria || c.head.big}>{c.head.top && <small>{c.head.top}</small>}<b>{c.head.big}</b></button>
                  : <>{c.head.top && <small>{c.head.top}</small>}<b>{c.head.big}</b></>}
                {c.head.sub && <span className="bf-gh-sub">{c.head.sub}</span>}
              </>
            )}
          </div>
        ))}
      </div>
      <div className="bf-hours" aria-hidden="true">
        {hours.map((m) => <span key={m} style={{ top: pct(m) }}>{timeLabel(minToHm(m)).replace(':00', '')}</span>)}
      </div>
      <div className="bf-cols">
        {cols.map((c) => {
          const now = c.nowYmd ? nowOn(c.nowYmd) : null;
          return (
            <div key={c.key} className={`bf-col ${c.off ? 'off' : ''} ${c.cls || ''}`} role="gridcell" aria-label={c.head.aria || c.head.big}>
              {c.off && c.offLabel && <span className="bf-col-off">{c.offLabel}</span>}
              {layout(c.events).map((e) => {
                const style = {
                  top: pct(Math.max(e.start, span.lo)),
                  height: `calc(${(Math.max(e.minutes, 20) / total) * 100}% - 2px)`,
                  left: `calc(${(e.lane / e.lanes) * 100}% + 3px)`,
                  width: `calc(${100 / e.lanes}% - 6px)`,
                };
                // An hour or less: the name first (the hour lines say when).
                const short = e.minutes <= 60;
                return (
                  <button key={e.key} type="button" className={`bf-ev k-${e.kind} ${short ? 'short' : ''}`} style={style} aria-pressed={pickedKey === e.key} onClick={() => onPick?.(e)}
                    title={`${e.title} · ${spanLabel(e.start, e.minutes)}${e.sub ? ` · ${e.sub}` : ''}`}>
                    <b>{e.title}</b><span className="t">{blockTime(e.start, e.minutes)}</span>{e.sub && !short && <span>{e.sub}</span>}
                  </button>
                );
              })}
              {now != null && now >= span.lo && now <= span.hi && <span className="bf-now" style={{ top: pct(now) }} aria-label={`Now, ${timeLabel(minToHm(now))}`} />}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** The month: a few blocks a day; a day opens in Day view. */
export function MonthGrid({ ym, events, plan = {}, onDay, onPick, pickedKey }) {
  const cells = monthCells(ym);
  const today = todayYmd();
  const byDay = useMemo(() => {
    const m = {};
    events.forEach((e) => { (m[e.ymd] = m[e.ymd] || []).push(e); });
    return m;
  }, [events]);
  return (
    <div className="bf-month">
      <div className="bf-mdow" aria-hidden="true">{DOW_SHORT.map((d) => <span key={d}>{d}</span>)}</div>
      <div className="bf-mcells" style={{ gridTemplateRows: `repeat(${cells.length / 7}, minmax(0, 1fr))` }}>
        {cells.map((c, i) => {
          if (!c) return <span key={`b${i}`} className="bf-mcell blank" aria-hidden="true" />;
          const list = byDay[c.ymd] || [];
          const off = plan[c.ymd]?.s === 'off';
          return (
            <div key={c.ymd} className={`bf-mcell ${off ? 'off' : ''}`}>
              <button type="button" className={`bf-mnum ${c.ymd === today ? 'today' : ''}`} onClick={() => onDay(c.ymd)} aria-label={`${dayLabel(c.ymd, { weekday: 'long' })}: open the day`}>{c.n}</button>
              {off && <span className="bf-moff">{plan[c.ymd].why === 'away' ? 'Time away' : 'Day off'}</span>}
              {list.slice(0, 3).map((e) => (
                <button key={e.key} type="button" className={`bf-mchip k-${e.kind}`} aria-pressed={pickedKey === e.key} onClick={() => (onPick ? onPick(e) : onDay(c.ymd))}>
                  {timeLabel(minToHm(e.start)).replace(':00', '')} {e.title}
                </button>
              ))}
              {list.length > 3 && <button type="button" className="bf-mmore" onClick={() => onDay(c.ymd)}>+{list.length - 3} more</button>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** The service's answers, as label/value rows. */
/** One answer as people read it: a list joined, a date as "Tue, Dec 1, 2026". */
export function answerText(f, v) {
  if (Array.isArray(v)) return v.join(', ');
  if (f?.kind === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(String(v))) return dayLabel(String(v));
  return String(v);
}

export function answersOf(b) {
  const service = serviceBySlug(b.serviceSlug);
  return (service?.fields || []).filter((f) => b.details?.[f.key]).map((f) => ({ k: f.label, v: answerText(f, b.details[f.key]) }));
}

/** Accept: what should they give? Then "Take it". */
export function GiveForm({ b, busy, onSend, onCancel, cta = 'Take it' }) {
  const service = serviceBySlug(b.serviceSlug);
  const sug = suggestedFor(service, b.venueKind);
  const [give, setGive] = useState(service?.price === 'love' ? 'love' : service?.price === 'free' ? 'free' : 'amount');
  const [amount, setAmount] = useState(sug ? String(sug.min) : '');
  const [payBy, setPayBy] = useState('week');
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const amt = Math.round(Number(String(amount).replace(/[,₱\s]/g, ''))) || 0;
  const startYmd = phParts(b.startAt).ymd;
  const due = (k) => { const d = k === 'day' ? startYmd : addDays(startYmd, k === '3days' ? -3 : -7); return d < todayYmd() ? todayYmd() : d; };
  const send = () => {
    if (give === 'amount' && !(amt >= 50)) { setErr('Write the amount (₱50 or more).'); return; }
    setErr('');
    onSend({ give, amount: amt, payBy, note });
  };
  const hint = give === 'amount' ? `They pay ${amt ? peso(amt) : 'it'} by ${dayLabel(due(payBy), { year: false })}; then it turns gold.`
    : give === 'love' ? 'They give what they wish on the day. Confirmed right away.'
      : give === 'donation' ? 'It goes to the church and is recorded in Giving. Confirmed right away.'
        : 'Nothing to pay. Confirmed right away.';
  return (
    <div className="bf-give">
      <b className="bf-give-q">What should they give?</b>
      <div className="bf-give-opts" role="radiogroup" aria-label="What they should give">
        {Object.entries(GIVE_KINDS).map(([k, g]) => (
          <button key={k} type="button" role="radio" aria-checked={give === k} onClick={() => setGive(k)}>{k === 'amount' ? 'An amount' : g.title}</button>
        ))}
      </div>
      {give === 'amount' && (
        <div className="bf-give-amt">
          <label className="bf-f">Amount
            <span className="bk-peso"><span>₱</span><input inputMode="numeric" value={amount} aria-invalid={!!err || undefined}
              onChange={(e) => setAmount(e.target.value.replace(/[^\d,]/g, '').slice(0, 9))} /></span>
          </label>
          <label className="bf-f">Pay by
            <select className="bk-in" value={payBy} onChange={(e) => setPayBy(e.target.value)}>
              {[['week', '1 week before'], ['3days', '3 days before'], ['day', 'On the day']].map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </label>
          {sug && <small className="bf-fine">Suggested: {peso(sug.min)}–{peso(sug.max)} {sug.label}</small>}
        </div>
      )}
      <label className="bf-f">Note to {firstOf(b.requesterName)} <span className="bf-opt">(optional)</span>
        <textarea className="bk-in bf-note" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="See you on the day. Let us meet before to plan it." />
      </label>
      <small className="bf-fine">{hint}</small>
      {err && <div className="bk-msg err" role="alert">{err}</div>}
      <div className="bf-two">
        {onCancel && <button type="button" className="bf-btn" onClick={onCancel} disabled={busy}>Back</button>}
        <button type="button" className="bf-btn gold" onClick={send} disabled={busy}>{busy ? 'Saving…' : cta}</button>
      </div>
    </div>
  );
}

/** A phone-sized window? (re-checked when the window changes) */
export function useNarrow(px = 760) {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(`(max-width: ${px}px)`);
    const on = () => setNarrow(mq.matches);
    on();
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, [px]);
  return narrow;
}

/**
 * The width of an element, kept up to date (0 until it is measured): a layout
 * that depends on the room it really has, sidebar open or closed.
 * Use: const [ref, width] = useWidth(); <div ref={ref}>
 */
export function useWidth() {
  const [el, setEl] = useState(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver((entries) => setW(Math.round(entries[0]?.contentRect.width || 0)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [setEl, w];
}

/** A bottom sheet on a phone: the picked block's panel. Escape closes it. */
export function Sheet({ label, onClose, children }) {
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="bf-sheet-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section className="bf-sheet bk-dash" role="dialog" aria-modal="true" aria-label={label}>
        <span className="bf-sheet-handle" aria-hidden="true" />
        {children}
      </section>
    </div>
  );
}

export { hmToMin, minToHm, timeLabel, todayYmd };
