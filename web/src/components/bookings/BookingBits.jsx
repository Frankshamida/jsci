'use client';

// The small pieces every booking screen shares: icons, the status chip, a
// pastor's round initials, a small window, and the month calendar with its
// open times (the booking form and "Change the time").

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  DOW_SHORT, addMonths, dayLabel, monthCells, monthLabel, statusLabel, timeLabel, todayYmd,
} from '@/lib/bookings';

const S = { fill: 'none', stroke: 'currentColor', strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };
export const Icon = {
  check: (p) => <svg width="16" height="16" viewBox="0 0 24 24" strokeWidth="2.2" {...S} {...p}><path d="M20 6 9 17l-5-5" /></svg>,
  search: (p) => <svg width="20" height="20" viewBox="0 0 24 24" strokeWidth="2" {...S} {...p}><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>,
  people: (p) => <svg width="14" height="14" viewBox="0 0 24 24" strokeWidth="2" {...S} {...p}><circle cx="9" cy="8" r="3" /><path d="M3 20a6 6 0 0 1 12 0" /><circle cx="17" cy="9" r="2.5" /><path d="M15 15a5 5 0 0 1 6 5" /></svg>,
  arrow: (p) => <svg width="16" height="16" viewBox="0 0 24 24" strokeWidth="2" {...S} {...p}><path d="M5 12h14M13 6l6 6-6 6" /></svg>,
  info: (p) => <svg width="20" height="20" viewBox="0 0 24 24" strokeWidth="2" {...S} {...p}><circle cx="12" cy="12" r="9" /><path d="M12 8v5M12 16h.01" /></svg>,
  file: (p) => <svg width="20" height="20" viewBox="0 0 24 24" strokeWidth="2" {...S} {...p}><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" /><path d="M14 3v6h6" /></svg>,
  cal: (p) => <svg width="18" height="18" viewBox="0 0 24 24" strokeWidth="1.8" {...S} {...p}><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>,
  calOk: (p) => <svg width="20" height="20" viewBox="0 0 24 24" strokeWidth="2" {...S} {...p}><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M3 10h18M8 3v4M16 3v4" /><path d="m9 15 2 2 4-4" /></svg>,
  pin: (p) => <svg width="18" height="18" viewBox="0 0 24 24" strokeWidth="1.8" {...S} {...p}><path d="M12 21s-6-5.3-6-11a6 6 0 0 1 12 0c0 5.7-6 11-6 11z" /><circle cx="12" cy="10" r="2" /></svg>,
  person: (p) => <svg width="18" height="18" viewBox="0 0 24 24" strokeWidth="1.8" {...S} {...p}><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>,
  bell: (p) => <svg width="20" height="20" viewBox="0 0 24 24" strokeWidth="1.8" {...S} {...p}><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>,
  clock: (p) => <svg width="18" height="18" viewBox="0 0 24 24" strokeWidth="1.8" {...S} {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>,
  warn: (p) => <svg width="22" height="22" viewBox="0 0 24 24" strokeWidth="2" {...S} {...p}><path d="M12 3 2 20h20z" /><path d="M12 10v4M12 17h.01" /></svg>,
  plane: (p) => <svg width="20" height="20" viewBox="0 0 24 24" strokeWidth="1.8" {...S} {...p}><path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z" /></svg>,
  back: (p) => <svg width="20" height="20" viewBox="0 0 24 24" strokeWidth="2" {...S} {...p}><path d="m15 18-6-6 6-6" /></svg>,
};

/** The chip for a booking's status, from one side or the other. */
export function StatusChip({ b, side = 'requester', small = false }) {
  let tone = { pending: 'wait', new_time: 'newtime', awaiting_payment: 'pay', confirmed: 'ok', completed: 'done', declined: 'off', cancelled: 'off' }[b.status] || 'wait';
  let text = statusLabel(b, side);
  if (b.status === 'confirmed' && side === 'requester') {
    if (b.giveKind === 'free') text = 'Confirmed · Free';
    else if (b.giveKind === 'love') text = 'Confirmed · Love offering';
    else if (b.giveKind === 'donation') text = 'Confirmed · Donation';
    else if (b.giveKind === 'amount' && b.paymentStatus === 'paid') text = 'Confirmed · Paid';
  }
  if (b.status === 'pending' && b.needsReassign) { tone = 'wait'; text = side === 'requester' ? 'Finding you a pastor' : 'To reassign'; }
  return <span className={`bk-st ${tone} ${small ? 'sm' : ''}`}>{text}</span>;
}

export function Avatar({ name, initials, photo, dim = false, any = false, small = false }) {
  const txt = initials || String(name || '').replace(/^(Ptr\.|Dr\.|Rev\.)\s+/i, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  return (
    <span className={`bk-av ${dim ? 'dim' : ''} ${any ? 'any' : ''} ${small ? 'sm' : ''}`} aria-hidden="true">
      {photo && !dim ? <img src={photo} alt="" referrerPolicy="no-referrer" /> : (any ? '?' : txt || '?')}
    </span>
  );
}

/** A small window. Escape or the backdrop closes it. */
export function Modal({ title, onClose, children, labelledBy = 'bk-modal-title' }) {
  const box = useRef(null);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const first = box.current?.querySelector('input, select, textarea, button');
    first?.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="bk-modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="bk-modal bk-dash" role="dialog" aria-modal="true" aria-labelledby={labelledBy} ref={box}>
        <h2 id={labelledBy}>{title}</h2>
        {children}
      </div>
    </div>
  );
}

/** The open times for a service, a month at a time: { data, loading, error, reload }. */
export function useAvailability(slug, month, exceptId = null) {
  const [state, setState] = useState({ data: null, loading: true, error: '' });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!slug) return undefined;
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: '' }));
    const q = new URLSearchParams({ service: slug, month });
    if (exceptId) q.set('exceptId', exceptId);
    fetch(`/api/bookings/availability?${q}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => { if (alive) setState({ data: j.success ? j : null, loading: false, error: j.success ? '' : (j.message || 'The open times could not be loaded.') }); })
      .catch(() => { if (alive) setState({ data: null, loading: false, error: 'The open times could not be loaded. Check your connection.' }); });
    return () => { alive = false; };
  }, [slug, month, exceptId, tick]);
  return { ...state, reload: () => setTick((t) => t + 1) };
}

/** Which times on a day are open, for one pastor or any. */
export function timesFor(data, ymd, pastorId = null) {
  const list = data?.days?.[ymd] || [];
  // One pastor: only the times they are free (their busy hours are not shown).
  if (pastorId) return list.filter((t) => t.free.includes(pastorId)).map((t) => ({ hm: t.hm, free: t.free, ok: true }));
  return list.map((t) => ({ hm: t.hm, free: t.free, ok: t.free.length > 0 }));
}
export const dayOpen = (data, ymd, pastorId = null) => timesFor(data, ymd, pastorId).some((t) => t.ok);

/** The month calendar of open days. */
export function MonthCalendar({ month, setMonth, data, value, onPick, pastorId = null, loading = false }) {
  const cells = useMemo(() => monthCells(month), [month]);
  const today = todayYmd();
  const first = data?.first || today.slice(0, 7);
  const last = data?.last || addMonths(today, 12).slice(0, 7);
  return (
    <div className="bk-cal">
      <div className="bk-cal-nav">
        <button type="button" className="bk-sq" aria-label="Previous month" disabled={month <= first} onClick={() => setMonth(addMonths(`${month}-01`, -1).slice(0, 7))}>‹</button>
        <b aria-live="polite">{monthLabel(month)}</b>
        <button type="button" className="bk-sq" aria-label="Next month" disabled={month >= last} onClick={() => setMonth(addMonths(`${month}-01`, 1).slice(0, 7))}>›</button>
      </div>
      <div className="bk-dow" aria-hidden="true">{DOW_SHORT.map((d) => <span key={d}>{d}</span>)}</div>
      <div className="bk-days">
        {cells.map((c, i) => {
          if (!c) return <span key={`b${i}`} className="bk-day blank" aria-hidden="true" />;
          const open = !loading && dayOpen(data, c.ymd, pastorId);
          const sel = value === c.ymd;
          const label = `${dayLabel(c.ymd, { weekday: 'long' })}, ${sel ? 'selected' : open ? 'open' : 'not open'}`;
          return (
            <button key={c.ymd} type="button" aria-label={label} aria-pressed={sel}
              className={`bk-day ${sel ? 'sel' : open ? '' : 'shut'}`}
              disabled={!open && !sel} onClick={() => onPick(c.ymd)}>
              {c.n}
            </button>
          );
        })}
      </div>
      <div className="bk-cal-key">
        <span><i style={{ background: '#FFC300' }} />Open</span>
        <span><i style={{ background: '#d9d4c7' }} />Fully booked or day off</span>
      </div>
    </div>
  );
}

/** The time buttons for the picked day. */
export function TimeButtons({ data, ymd, value, onPick, pastorId = null }) {
  const times = timesFor(data, ymd, pastorId);
  if (!ymd) return <span className="bk-fine">Pick a day to see the open times.</span>;
  if (!times.length) return <span className="bk-fine">No open times that day.</span>;
  return (
    <>
      <span className="bk-times-title">{dayLabel(ymd, { weekday: 'long', year: false })} · open times</span>
      <div className="bk-times">
        {times.map((t) => (
          <button key={t.hm} type="button" aria-pressed={value === t.hm} disabled={!t.ok}
            className={`bk-time ${t.ok ? '' : 'taken'}`} onClick={() => onPick(t.hm)}>
            {timeLabel(t.hm)}{t.ok ? '' : ' · taken'}
          </button>
        ))}
      </div>
    </>
  );
}

/** Calendar + times in a small window: "Change the time". */
export function SlotPicker({ slug, pastorId = null, exceptId = null, startMonth, onPick, busy = false, cta = 'Send' }) {
  const [month, setMonth] = useState(startMonth || todayYmd().slice(0, 7));
  const [ymd, setYmd] = useState('');
  const [hm, setHm] = useState('');
  const { data, loading, error } = useAvailability(slug, month, exceptId);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {error && <div className="bk-msg err" role="alert">{error}</div>}
      <MonthCalendar month={month} setMonth={(m) => { setMonth(m); setYmd(''); setHm(''); }} data={data} value={ymd} loading={loading}
        pastorId={pastorId} onPick={(d) => { setYmd(d); setHm(''); }} />
      <TimeButtons data={data} ymd={ymd} value={hm} pastorId={pastorId} onPick={setHm} />
      <button type="button" className="bk-send" disabled={!ymd || !hm || busy} onClick={() => onPick({ ymd, hm })}>
        {busy ? 'Sending…' : cta}
      </button>
    </div>
  );
}

/** fetch + JSON, with the error message the server gave. */
export async function api(url, { method = 'GET', body, form } = {}) {
  try {
    const res = await fetch(url, {
      method,
      cache: 'no-store',
      ...(form ? { body: form } : body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j.success === false) return { ok: false, message: j.message || 'Something went wrong. Please try again.', ...j };
    return { ok: true, ...j };
  } catch {
    return { ok: false, message: 'Could not reach the server. Check your connection and try again.' };
  }
}
