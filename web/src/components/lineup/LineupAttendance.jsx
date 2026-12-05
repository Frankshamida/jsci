'use client';

// Assign Lineup > My Lineups > Attendance (List of Modules, Song Leader
// Functions 4: "Record and manage attendance"). The Song Leader of a lineup -
// or an Admin - marks who of its team came to the service or the practice.
// Saved through /api/lineup/attendance into the same attendance records the
// Admin's Attendance page, Reports and the Ministry app use.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import './lineupAttendance.css';

const STATUSES = [
  { key: 'Present', icon: 'fa-check' },
  { key: 'Late', icon: 'fa-clock' },
  { key: 'Absent', icon: 'fa-times' },
  { key: 'Excused', icon: 'fa-user-clock' },
];

const longDate = (ymd) => (ymd
  ? new Date(`${ymd}T00:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
  : '');
const addDays = (ymd, n) => {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export default function LineupAttendance({ lineup, actorId, onClose, onSaved }) {
  const [session, setSession] = useState('Service');
  // A lineup without a practice day: the leader picks it here (the day before
  // the Sunday to start), and saving the marks saves it on the lineup too.
  const [practiceDay, setPracticeDay] = useState(lineup.practiceDate || '');
  const [pickedDay, setPickedDay] = useState(() => (lineup.scheduleDate ? addDays(lineup.scheduleDate, -1) : ''));
  const picking = !practiceDay;
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [marks, setMarks] = useState({}); // userId -> status
  const [saving, setSaving] = useState(false);
  // Drawn on <body>: the lineup list sits inside a container that would
  // otherwise hold this "fixed" window inside itself (off-screen on phones).
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);

  const date = session === 'Practice' ? practiceDay || pickedDay : lineup.scheduleDate;

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const q = new URLSearchParams({ scheduleId: lineup.scheduleId, date, session, actorId: actorId || '' });
      const res = await fetch(`/api/lineup/attendance?${q}`);
      const json = await res.json();
      if (!json.success) throw new Error(json.message || 'Could not load the attendance.');
      setData(json.data);
      const start = {};
      json.data.roster.flatMap((g) => g.people).forEach((p) => {
        if (!p.userId) return;
        if (p.status) start[p.userId] = p.status;
        else if (p.approvedExcuse) start[p.userId] = 'Excused';
      });
      setMarks(start);
    } catch (e) {
      setError(e.message);
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [lineup.scheduleId, date, session, actorId]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const people = useMemo(() => (data ? data.roster.flatMap((g) => g.people) : []), [data]);
  const linked = people.filter((p) => p.userId);
  const counts = STATUSES.map((s) => ({ ...s, n: linked.filter((p) => marks[p.userId] === s.key).length }));
  const unmarked = linked.filter((p) => !marks[p.userId]).length;

  const markAllPresent = () => {
    setMarks((m) => {
      const next = { ...m };
      linked.forEach((p) => { if (!next[p.userId]) next[p.userId] = 'Present'; });
      return next;
    });
  };

  const save = async () => {
    const records = Object.entries(marks).map(([userId, status]) => ({ userId, status }));
    if (!records.length) { setError('Mark at least one person first.'); return; }
    setSaving(true);
    setError('');
    try {
      const res = await fetch('/api/lineup/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actorId, scheduleId: lineup.scheduleId, date, session, records }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.message || 'Could not save the attendance.');
      onSaved?.(json.message);
      // The picked practice day is the lineup's own now.
      if (session === 'Practice' && picking && json.data?.practiceDate) setPracticeDay(json.data.practiceDate);
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  if (!mounted) return null;
  return createPortal(
    <div className="um-modal-overlay la-overlay" onClick={onClose}>
      <div className="la-modal" role="dialog" aria-modal="true" aria-labelledby="la-title" onClick={(e) => e.stopPropagation()}>
        <div className="la-head">
          <div className="la-head-text">
            <h3 id="la-title"><i className="fas fa-clipboard-check"></i> Lineup Attendance</h3>
            <p>{session === 'Practice' ? 'Practice · ' : 'Sunday service · '}{longDate(date)}{session === 'Practice' && lineup.practiceTime ? ` · ${lineup.practiceTime}` : ''}</p>
          </div>
          <button className="btn-close-modal" onClick={onClose} aria-label="Close"><i className="fas fa-times"></i></button>
        </div>

        <div className="la-session" role="tablist">
          <button role="tab" aria-selected={session === 'Service'} className={session === 'Service' ? 'active' : ''} onClick={() => setSession('Service')}>
            <i className="fas fa-church"></i> Sunday Service
          </button>
          <button role="tab" aria-selected={session === 'Practice'} className={session === 'Practice' ? 'active' : ''} onClick={() => setSession('Practice')}>
            <i className="fas fa-music"></i> Practice
          </button>
        </div>

        {session === 'Practice' && picking && lineup.scheduleDate && (
          <div className="la-pickday">
            <label htmlFor="la-practice-day"><i className="fas fa-calendar-day"></i> No practice day was set for this lineup. When was the practice?</label>
            <input id="la-practice-day" type="date" value={pickedDay}
              min={addDays(lineup.scheduleDate, -6)} max={addDays(lineup.scheduleDate, -1)}
              onChange={(e) => { if (e.target.value) setPickedDay(e.target.value); }} />
            <span>It is saved to the lineup when you save the attendance.</span>
          </div>
        )}

        <div className="la-body">
          {loading && <div className="la-state"><i className="fas fa-spinner fa-spin"></i> Loading the team…</div>}

          {!loading && data && !data.canSave && (
            <div className="la-notice"><i className="fas fa-info-circle"></i> You can record attendance for this {session.toLowerCase()} on the day itself or after.</div>
          )}

          {!loading && data && data.roster.map((g) => (
            <div key={g.key} className="la-group">
              <div className="la-group-title">{g.title}</div>
              {g.people.map((p, i) => (
                <div key={`${g.key}-${i}`} className={`la-row${p.userId ? '' : ' unlinked'}`}>
                  <div className="la-person">
                    {p.picture
                      ? <img className="la-avatar" src={p.picture} alt="" />
                      : <span className="la-avatar la-initial">{(p.name || '?').charAt(0)}</span>}
                    <div className="la-name">
                      <strong>{p.name}</strong>
                      <span>{p.part}{p.approvedExcuse ? ' · approved excuse' : ''}{p.note ? ` · ${p.note}` : ''}</span>
                    </div>
                  </div>
                  <div className="la-choices" role="radiogroup" aria-label={`Attendance of ${p.name}`}>
                    {STATUSES.map((s) => (
                      <button key={s.key} type="button" role="radio" aria-checked={marks[p.userId] === s.key} aria-label={s.key} title={s.key}
                        className={`la-choice la-${s.key.toLowerCase()}${marks[p.userId] === s.key ? ' on' : ''}`}
                        disabled={!p.userId || !data.canSave}
                        onClick={() => setMarks((m) => ({ ...m, [p.userId]: s.key }))}>
                        <i className={`fas ${s.icon}`}></i><span>{s.key}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ))}

          {!loading && data && people.length === 0 && (
            <div className="la-state">This lineup has no team yet.</div>
          )}
          {error && <div className="la-error"><i className="fas fa-exclamation-circle"></i> {error}</div>}
        </div>

        {!loading && data && (
          <div className="la-foot">
            <div className="la-counts">
              {counts.map((c) => <span key={c.key} className={`la-count la-${c.key.toLowerCase()}`}>{c.n} {c.key}</span>)}
              {unmarked > 0 && <span className="la-count">{unmarked} not marked</span>}
            </div>
            <div className="la-actions">
              <button className="btn-secondary" onClick={markAllPresent} disabled={!data.canSave || unmarked === 0}>Mark the rest present</button>
              <button className="btn-primary" onClick={save} disabled={!data.canSave || saving || Object.keys(marks).length === 0}>
                {saving ? <><i className="fas fa-spinner fa-spin"></i> Saving…</> : <><i className="fas fa-save"></i> Save attendance</>}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
