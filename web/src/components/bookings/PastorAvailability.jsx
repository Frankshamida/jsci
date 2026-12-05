'use client';

// Dashboard > My availability - a pastor plans ahead which days people can
// book them. 1:1 with "UI-PastorAvailability".
//   1 · Pick what to mark    Available / Not available / Some hours (From-To) /
//                            Use weekly hours
//   2 · Click the days       on the month; drag to mark several
//   Save                     the booking page follows it right away
//   right                    My weekly hours (Edit), Time away, Booking rules

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DOW_SHORT, RULE_CHOICES, addDays, dayLabel, dayPlan, monthCells, monthLabel, normalizeWeekly, rangeLabel,
  timeLabel, todayYmd,
} from '@/lib/bookings';
import { api } from '@/components/bookings/BookingBits';

const HOURS = Array.from({ length: 17 }, (_, i) => `${String(i + 6).padStart(2, '0')}:00`); // 6 AM - 10 PM
const BRUSHES = [['open', 'Available'], ['off', 'Not available'], ['some', 'Some hours'], ['clear', 'Use weekly hours']];
const WORDS = { open: 'Available', some: 'Some hours', off: 'Not available' };
const RULE_LABELS = {
  windowMonths: 'How far ahead people can book',
  noticeDays: 'Book at least',
  maxPerDay: 'Most bookings in a day',
  bufferMin: 'Travel time between bookings',
};
const shiftMonth = (ym, n) => { const [y, m] = ym.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1 + n, 1)); return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}`; };
const hoursOf = (p) => (p.s === 'off' ? '' : rangeLabel(p.from, p.to));
const weekHours = (w) => (w.s === 'off' ? 'Day off' : `${timeLabel(w.from)} – ${timeLabel(w.to)}`);

function HourSelect({ value, onChange, label, list = HOURS }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      {list.map((h) => <option key={h} value={h}>{timeLabel(h)}</option>)}
    </select>
  );
}

export default function PastorAvailability({ userData, active = true, showToast, onOpen }) {
  const actorId = userData?.id;
  const today = todayYmd();
  const first = today.slice(0, 7);
  const [month, setMonth] = useState(first);
  const [srv, setSrv] = useState({ weekly: null, rules: null, days: {}, away: [], booked: {}, loading: true, error: '' });
  const [ov, setOv] = useState({}); // ymd -> { s, from, to } | null (back to weekly)
  const [brush, setBrush] = useState('off');
  const [some, setSome] = useState({ from: '13:00', to: '17:00' });
  const [warn, setWarn] = useState(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [editWeek, setEditWeek] = useState(null);
  const [awayForm, setAwayForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const dragging = useRef(false);

  const load = useCallback(async (ym) => {
    if (!actorId) return;
    const r = await api(`/api/bookings/settings?actorId=${encodeURIComponent(actorId)}&from=${ym}&months=1`);
    if (!r.ok) { setSrv((s) => ({ ...s, loading: false, error: r.message })); return; }
    setSrv((s) => ({
      weekly: normalizeWeekly(r.weekly), rules: r.rules, away: r.away || [],
      days: { ...s.days, ...(r.days || {}) }, booked: { ...s.booked, ...(r.booked || {}) }, loading: false, error: '',
    }));
  }, [actorId]);
  useEffect(() => { if (active) load(month); }, [active, month, load]);
  useEffect(() => {
    const up = () => { dragging.current = false; };
    window.addEventListener('pointerup', up);
    return () => window.removeEventListener('pointerup', up);
  }, []);

  const weekly = srv.weekly || normalizeWeekly(null);
  const merged = { ...srv.days };
  Object.entries(ov).forEach(([d, v]) => { if (v) merged[d] = v; else delete merged[d]; });
  const planOf = (ymd) => dayPlan(ymd, { weekly, days: merged, away: srv.away });
  const edits = Object.keys(ov).length;

  const paint = (ymd) => {
    if (ymd < today) return;
    const want = brush === 'clear' ? null : brush === 'some' ? { s: 'some', from: some.from, to: some.to } : { s: brush };
    const cur = ymd in ov ? ov[ymd] : srv.days[ymd] || null;
    const same = (!want && !cur) || (want && cur && want.s === cur.s && (want.s !== 'some' || (want.from === cur.from && want.to === cur.to)));
    if (same && !(ymd in ov)) return;
    const prev = ov[ymd];
    const had = ymd in ov;
    setOv((o) => {
      const next = { ...o };
      // Back to what is saved: no change to keep.
      const savedOwn = srv.days[ymd] || null;
      const backToSaved = (!want && !savedOwn) || (want && savedOwn && want.s === savedOwn.s && (want.s !== 'some' || (want.from === savedOwn.from && want.to === savedOwn.to)));
      if (backToSaved) delete next[ymd]; else next[ymd] = want;
      return next;
    });
    setSaved(false);
    const books = srv.booked[ymd] || [];
    if (brush === 'off' && books.length) {
      // The warning opens above the month and pushes it down: the day that
      // slides under a held mouse button must not be marked too.
      dragging.current = false;
      setWarn({ ymd, books, prev, had });
    } else if (warn?.ymd === ymd) setWarn(null);
  };
  const keepOpen = () => {
    if (!warn) return;
    setOv((o) => { const n = { ...o }; if (warn.had) n[warn.ymd] = warn.prev; else delete n[warn.ymd]; return n; });
    setWarn(null);
  };
  const askReassign = async () => {
    if (!warn) return;
    setBusy(true);
    const r = await api('/api/bookings/settings', { method: 'POST', body: { actorId, action: 'ask-reassign', ymd: warn.ymd } });
    setBusy(false);
    if (!r.ok) { setMsg(r.message); return; }
    showToast?.(r.count ? `The church office was asked to give ${r.count === 1 ? 'that booking' : `those ${r.count} bookings`} to another pastor.` : 'Nothing to reassign on that day.', 'success');
    setWarn(null);
  };

  const save = async () => {
    if (!edits) return;
    setSaving(true); setMsg('');
    const days = Object.entries(ov).map(([ymd, v]) => (v ? { ymd, s: v.s, from: v.from, to: v.to } : { ymd, s: null }));
    const r = await api('/api/bookings/settings', { method: 'PUT', body: { actorId, days } });
    setSaving(false);
    if (!r.ok) { setMsg(r.message); return; }
    setSrv((s) => ({ ...s, days: merged }));
    setOv({});
    setSaved(true);
    setWarn(null);
    showToast?.('Saved. The booking page follows your new days.', 'success');
  };

  const saveWeek = async () => {
    setBusy(true); setMsg('');
    const r = await api('/api/bookings/settings', { method: 'PUT', body: { actorId, weekly: editWeek } });
    setBusy(false);
    if (!r.ok) { setMsg(r.message); return; }
    setSrv((s) => ({ ...s, weekly: normalizeWeekly(editWeek) }));
    setEditWeek(null);
    showToast?.('Your weekly hours were saved.', 'success');
  };
  const saveRule = async (k, v) => {
    const rules = { ...srv.rules, [k]: Number(v) };
    setSrv((s) => ({ ...s, rules }));
    const r = await api('/api/bookings/settings', { method: 'PUT', body: { actorId, rules } });
    if (!r.ok) { setMsg(r.message); load(month); return; }
    showToast?.('Booking rule saved.', 'success');
  };
  const addAway = async () => {
    const f = awayForm;
    setBusy(true); setMsg('');
    const r = await api('/api/bookings/settings', { method: 'POST', body: { actorId, action: 'add-away', start: f.start, end: f.end || f.start, reason: f.reason } });
    setBusy(false);
    if (!r.ok) { setMsg(r.message); return; }
    setSrv((s) => ({ ...s, away: [...s.away, r.away].sort((a, b) => a.start.localeCompare(b.start)) }));
    setAwayForm(null);
    const books = Object.entries(srv.booked).filter(([d]) => d >= r.away.start && d <= r.away.end);
    showToast?.(books.length ? 'Saved. Some of those days already have bookings: they stay booked until moved.' : 'Time away saved.', books.length ? 'warning' : 'success');
  };
  const removeAway = async (id) => {
    setBusy(true);
    const r = await api('/api/bookings/settings', { method: 'POST', body: { actorId, action: 'remove-away', id } });
    setBusy(false);
    if (!r.ok) { setMsg(r.message); return; }
    setSrv((s) => ({ ...s, away: s.away.filter((a) => a.id !== id) }));
  };

  const cells = monthCells(month);
  const count = { open: 0, some: 0, off: 0 };
  cells.forEach((c) => { if (c) count[planOf(c.ymd).s] += 1; });
  const rules = srv.rules || {};
  const lastMonth = shiftMonth(first, 11);
  const warnName = warn ? dayLabel(warn.ymd, { year: false, weekday: false }) : '';
  const saveText = saved && !edits
    ? 'Saved. The booking page now shows your new open days, and the church office can see them.'
    : edits
      ? `${edits} ${edits > 1 ? 'changes are' : 'change is'} not saved yet. Bookings you already accepted are not touched.`
      : 'Mark the days, then save. Bookings you already accepted are not touched.';

  return (
    <div className="bk-dash">
      <div className="bk-head">
        <div>
          <h1>My availability</h1>
          <p>Plan ahead which days people can book you. The booking page follows this right away.</p>
        </div>
        <div className="bk-head-btns"><button type="button" className="bk-btn" onClick={() => onOpen?.('my-calendar')}>Back to My Calendar</button></div>
      </div>
      {srv.error && <div className="bk-msg err" role="alert">{srv.error}</div>}

      <div className="bk-cols">
        <div className="bk-main">
          <div className="bk-brushbar" role="group" aria-label="Pick what to mark">
            <b>1 · Pick what to mark</b>
            {BRUSHES.map(([k, label]) => (
              <button key={k} type="button" className="bk-brush" aria-pressed={brush === k} onClick={() => setBrush(k)}>
                <i className={`bk-sw ${k}`} aria-hidden="true" />{label}
              </button>
            ))}
            {brush === 'some' && (
              <span className="bk-hours">
                <label>From <HourSelect label="From" value={some.from} onChange={(v) => setSome((s) => ({ from: v, to: s.to > v ? s.to : HOURS[Math.min(HOURS.indexOf(v) + 4, HOURS.length - 1)] }))} list={HOURS.slice(0, -1)} /></label>
                <label>to <HourSelect label="To" value={some.to} onChange={(v) => setSome((s) => ({ ...s, to: v }))} list={HOURS.filter((h) => h > some.from)} /></label>
              </span>
            )}
            <span className="hint">2 · Click the days on the calendar</span>
          </div>

          {warn && (
            <div className="bk-warn" role="alert">
              <span>{warnName} already has {warn.books.length > 1 ? `${warn.books.length} bookings: ` : 'a booking: '}{warn.books.join(' and ')}. Those stay booked. Move them, or ask the church office to give them to another pastor.</span>
              <div className="bk-warn-btns">
                <button type="button" className="bk-btn gold" disabled={busy} onClick={askReassign}>Ask the office to reassign</button>
                <button type="button" className="bk-btn" onClick={keepOpen}>Keep the day open</button>
              </div>
            </div>
          )}

          <div className="bk-avail">
            <div className="bk-avail-top">
              <div>
                <button type="button" className="bk-sq line" aria-label="Earlier month" disabled={month <= first} onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
                <button type="button" className="bk-sq line" aria-label="Later month" disabled={month >= lastMonth} onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
                <b aria-live="polite">{monthLabel(month)}</b>
              </div>
              <span>{count.open} days available · {count.some} some hours · {count.off} not available</span>
            </div>
            <div className="bk-scroll">
              <div className="bk-avail-grid">
                <div className="bk-avail-dow">{DOW_SHORT.map((d) => <span key={d}>{d}</span>)}</div>
                <div className="bk-avail-days" onPointerLeave={() => { dragging.current = false; }}>
                  {cells.map((c, i) => {
                    if (!c) return <div key={`b${i}`} className="bk-acell blank" aria-hidden="true" />;
                    const p = planOf(c.ymd);
                    const own = c.ymd in ov ? !!ov[c.ymd] : !!srv.days[c.ymd];
                    const past = c.ymd < today;
                    const books = srv.booked[c.ymd] || [];
                    const label = p.why === 'away' ? 'Away' : p.s === 'off' ? (own ? 'Not available' : 'Day off') : p.s === 'some' ? hoursOf(p) : own ? 'Open' : hoursOf(p);
                    const name = dayLabel(c.ymd, { year: false, weekday: 'long' });
                    return (
                      <button key={c.ymd} type="button" className={`bk-acell ${p.s} ${own || p.why === 'away' ? 'own' : ''} ${past ? 'past' : ''}`}
                        disabled={past} aria-label={`${name}: ${WORDS[p.s]}${p.s !== 'off' ? `, ${hoursOf(p)}` : ''}${books.length ? `, ${books.length} booked` : ''}. Click to mark it with the chosen option.`}
                        onPointerDown={(e) => { if (e.button !== 0 || past) return; dragging.current = true; paint(c.ymd); }}
                        onPointerEnter={() => { if (dragging.current) paint(c.ymd); }}
                        onClick={(e) => { if (e.detail === 0) paint(c.ymd); }}
                        style={c.ymd === today ? { outline: '2px solid var(--bk-ink)', outlineOffset: -2 } : undefined}>
                        <b>{c.n}</b>
                        <span className="l">{label}</span>
                        {books.length > 0 && <span className="bk-count" title={books.join(', ')}>{books.length}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
            <div className="bk-avail-key">
              <span><i className="open" aria-hidden="true" />Available</span>
              <span><i className="some" aria-hidden="true" />Some hours only</span>
              <span><i className="off" aria-hidden="true" />Not available</span>
              <span><i className="own" aria-hidden="true" />Changed from your weekly hours</span>
              <span><span className="n" aria-hidden="true">1</span>Already booked</span>
            </div>
          </div>

          {msg && <div className="bk-msg err" role="alert">{msg}</div>}
          <div className="bk-savebar">
            <span aria-live="polite">{saveText}</span>
            <button type="button" className={edits ? 'ready' : ''} disabled={!edits || saving} onClick={save}>{saving ? 'Saving…' : 'Save changes'}</button>
          </div>
        </div>

        <aside className="bk-side">
          <section className="bk-aside-box" aria-labelledby="bk-week-h">
            <div className="bk-aside-head">
              <h2 id="bk-week-h">My weekly hours</h2>
              {!editWeek && <button type="button" className="bk-link" onClick={() => setEditWeek(normalizeWeekly(weekly))}>Edit</button>}
            </div>
            <small>Every week follows this unless you change a day.</small>
            {!editWeek && [0, 1, 2, 3, 4, 5, 6].map((d) => (
              <div className="bk-wk" key={d}>
                <b>{DOW_SHORT[d].charAt(0) + DOW_SHORT[d].slice(1).toLowerCase()}</b>
                <span className={`h ${weekly[d].s}`}>{weekHours(weekly[d])}</span>
              </div>
            ))}
            {editWeek && (
              <>
                {[0, 1, 2, 3, 4, 5, 6].map((d) => {
                  const w = editWeek[d];
                  const set = (patch) => setEditWeek((e) => ({ ...e, [d]: { ...e[d], ...patch } }));
                  return (
                    <div className="bk-wk-edit" key={d}>
                      <b>{DOW_SHORT[d].charAt(0) + DOW_SHORT[d].slice(1).toLowerCase()}</b>
                      <select aria-label={`${DOW_SHORT[d]}: open or off`} value={w.s} onChange={(e) => set(e.target.value === 'off' ? { s: 'off' } : { s: e.target.value, from: w.from || '09:00', to: w.to || '17:00' })}>
                        <option value="open">Open</option>
                        <option value="some">Some hours</option>
                        <option value="off">Day off</option>
                      </select>
                      {w.s !== 'off' && (
                        <>
                          <HourSelect label={`${DOW_SHORT[d]} from`} value={w.from} onChange={(v) => set({ from: v })} list={HOURS.slice(0, -1)} />
                          <HourSelect label={`${DOW_SHORT[d]} to`} value={w.to} onChange={(v) => set({ to: v })} list={HOURS.slice(1)} />
                        </>
                      )}
                    </div>
                  );
                })}
                <div className="bk-actions">
                  <button type="button" className="bk-btn gold small" disabled={busy} onClick={saveWeek}>Save weekly hours</button>
                  <button type="button" className="bk-btn small" onClick={() => setEditWeek(null)}>Cancel</button>
                </div>
              </>
            )}
          </section>

          <section className="bk-aside-box" aria-labelledby="bk-away-h">
            <h2 id="bk-away-h">Time away</h2>
            {!srv.away.length && !awayForm && <small>None planned.</small>}
            {srv.away.map((a) => (
              <div className="bk-away" key={a.id}>
                <span>
                  <b>{a.reason || 'Away'} · {a.start === a.end ? dayLabel(a.start, { year: false, weekday: false }) : `${dayLabel(a.start, { year: false, weekday: false })} – ${dayLabel(a.end, { year: false, weekday: false })}`}</b>
                  <span>Only you and the church office see the reason</span>
                </span>
                <button type="button" disabled={busy} onClick={() => removeAway(a.id)} aria-label={`Remove time away from ${a.start}`}>Remove</button>
              </div>
            ))}
            {awayForm ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <label className="bk-f" htmlFor="bk-away-from">First day
                  <input id="bk-away-from" type="date" className="bk-in" min={today} value={awayForm.start} onChange={(e) => setAwayForm((f) => ({ ...f, start: e.target.value, end: f.end && f.end >= e.target.value ? f.end : e.target.value }))} />
                </label>
                <label className="bk-f" htmlFor="bk-away-to">Last day
                  <input id="bk-away-to" type="date" className="bk-in" min={awayForm.start || today} value={awayForm.end} onChange={(e) => setAwayForm((f) => ({ ...f, end: e.target.value }))} />
                </label>
                <label className="bk-f" htmlFor="bk-away-why">Reason <small>Only you and the church office see it</small>
                  <input id="bk-away-why" className="bk-in" maxLength={120} placeholder="Mission trip" value={awayForm.reason} onChange={(e) => setAwayForm((f) => ({ ...f, reason: e.target.value }))} />
                </label>
                <div className="bk-actions">
                  <button type="button" className="bk-btn gold small" disabled={busy || !awayForm.start} onClick={addAway}>Save time away</button>
                  <button type="button" className="bk-btn small" onClick={() => setAwayForm(null)}>Cancel</button>
                </div>
              </div>
            ) : (
              <button type="button" className="bk-btn dashed" onClick={() => setAwayForm({ start: addDays(today, 7), end: addDays(today, 7), reason: '' })}>+ Add time away</button>
            )}
          </section>

          <section className="bk-aside-box" aria-labelledby="bk-rules-h">
            <h2 id="bk-rules-h">Booking rules</h2>
            {Object.keys(RULE_CHOICES).map((k) => (
              <label className="bk-rule" key={k} htmlFor={`bk-rule-${k}`}>
                <span>{RULE_LABELS[k]}</span>
                <select id={`bk-rule-${k}`} value={rules[k] ?? ''} onChange={(e) => saveRule(k, e.target.value)} disabled={!srv.rules}>
                  {RULE_CHOICES[k].map(([v, label]) => <option key={v} value={v}>{label}</option>)}
                </select>
              </label>
            ))}
            <div className="tip">People booking see only your open times, never your reasons. Church services and meetings on My Calendar also block those hours.</div>
          </section>
        </aside>
      </div>
    </div>
  );
}
