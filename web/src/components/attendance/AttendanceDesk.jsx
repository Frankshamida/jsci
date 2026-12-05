'use client';

// ============================================================
// Dashboard > Attendance: the Sunday service desk for Pastors and Admins.
//
//   hero          the service, a ring of who is here, the latest arrivals
//   check-in dock tap a card (a USB reader types it, or the Arduino + RC522 at
//                 the door sends it over the USB serial port, e.g. COM3), scan the QR on a member
//                 ID with the camera, or mark by hand
//   Joy           what needs attention (lineup gaps and covers, people one
//                 Sunday from a Joyful Cares follow-up, the pace) and a chat
//   Serving team  on Sundays: the lineup by part against its call time
//   Congregation  everyone, with a status switch on each row
//
// Data: /api/attendance/desk (lib/attendanceDeskServer.js). Joy:
// /api/attendance/joy. Rules and words: lib/attendanceDesk.js.
// ============================================================

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSmartPoll, POLL_MS } from '@/lib/pollingConfig';
import { wedgeCapture, WEDGE_IDLE_RESET_MS } from '@/lib/rfid';
import {
  HERE, STATUSES, STATUS_KEY, SOURCES, sourceOf, isSystemNote, fmtMin, fmtSpan, manilaDate, manilaMinutes, addDays, longDate, shortDate, listNames, toMin,
} from '@/lib/attendanceDesk';
import { attendanceTap, publishAttendanceDisplay } from '@/lib/attendanceDisplay';
import useRfidReader from '@/components/eventDesk/useRfidReader';
import ReaderStatusStrip from '@/components/eventDesk/ReaderStatusStrip';
import JoyPanel from './JoyPanel';
import QrScanner from './QrScanner';
import './attendanceDesk.css';

const JOY_IMG = '/assets/Joy_Mascot_still.webp';
// This desk, as one publisher to the name screen (/event-attendance-display).
const DESK_ID = `desk-${Math.random().toString(36).slice(2, 10)}`;
const RING_C = 2 * Math.PI * 66;
const IDX = { Present: 0, Late: 1, Absent: 2, Excused: 3 };
const initials = (p) => (`${p.first?.[0] || ''}${p.last?.[0] || ''}`.toUpperCase() || (p.name || '?')[0]);
const ring = (r) => `r-${r ? STATUS_KEY[r.status] : 'n'}`;
const atMin = (r) => (r?.at ? manilaMinutes(r.at) : null);

// A number that counts up to its new value.
function useTween(value, ms = 520) {
  const [shown, setShown] = useState(value);
  const cur = useRef(value);
  useEffect(() => {
    const from = cur.current;
    if (from === value) return undefined;
    if (typeof window === 'undefined' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { cur.current = value; setShown(value); return undefined; }
    let raf;
    const t0 = performance.now();
    const step = (t) => {
      const k = Math.min(1, (t - t0) / ms);
      const v = Math.round(from + (value - from) * (1 - (1 - k) ** 3));
      cur.current = v;
      setShown(v);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return shown;
}

function Tween({ value }) { return useTween(value); }

// The four-way status switch; its thumb slides to the chosen status.
function StatusSwitch({ record, onPick, disabled, name }) {
  const s = record?.status;
  return (
    <div className="ad-seg" data-on={s ? STATUS_KEY[s] : undefined} style={{ '--i': s ? IDX[s] : 0 }} role="group" aria-label={`Status of ${name}`}>
      <span className="ad-th" />
      {STATUSES.map((x) => (
        <button type="button" key={x} aria-pressed={s === x} disabled={disabled} onClick={(e) => { e.stopPropagation(); onPick(x); }}>{x}</button>
      ))}
    </div>
  );
}

function Avatar({ person, record, size }) {
  return (
    <span className={`ad-av ${ring(record)}`} style={size ? { width: size, height: size, fontSize: Math.round(size / 3) } : undefined}>
      {person.picture ? <img src={person.picture} alt="" loading="lazy" /> : initials(person)}
    </span>
  );
}

const howText = (r) => {
  if (!r) return '';
  const src = SOURCES[sourceOf(r.source)];
  const t = atMin(r);
  return `${src.label}${t != null && HERE.includes(r.status) ? `, ${fmtMin(t)}` : ''}`;
};

export default function AttendanceDesk({ actorId, active = true, canMark = true }) {
  const [date, setDate] = useState(() => manilaDate());
  const [service, setService] = useState('regular');
  const [data, setData] = useState(null);
  const [records, setRecords] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('team');
  const [mode, setMode] = useState('card');
  const [filter, setFilter] = useState('all');
  const [ministry, setMinistry] = useState('all');
  const [q, setQ] = useState('');
  const [confirmRest, setConfirmRest] = useState(false);
  const [openNote, setOpenNote] = useState(null);
  const [toast, setToast] = useState(null);
  const [match, setMatch] = useState(null);
  const [flashId, setFlashId] = useState(null);
  const [joyOpen, setJoyOpen] = useState(false);
  const [joyAsk, setJoyAsk] = useState(null);
  const [nowMin, setNowMin] = useState(() => manilaMinutes());
  const [mounted, setMounted] = useState(false);
  const [cardUid, setCardUid] = useState('');
  const [busyCheck, setBusyCheck] = useState(false);

  const recordsRef = useRef(records);
  recordsRef.current = records;
  const writeSeq = useRef(0);
  const pending = useRef(0);
  const toastTimer = useRef(null);
  const matchTimer = useRef(null);
  const tabsRef = useRef(null);
  const inkRef = useRef(null);
  const searchRef = useRef(null);
  const listRef = useRef(null);

  useEffect(() => { setMounted(true); }, []);
  useEffect(() => {
    const t = setInterval(() => setNowMin(manilaMinutes()), 30000);
    return () => clearInterval(t);
  }, []);

  const today = manilaDate();
  const svc = data?.service || null;
  const live = !!data?.live && !!svc;
  const lineup = data?.lineup || null;
  const people = useMemo(() => data?.people || [], [data]);
  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const effTab = lineup ? tab : 'all';
  const canWrite = canMark && !!svc && !data?.future;

  // ---- Loading ----
  const load = useCallback(async () => {
    if (!actorId) return;
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({ actorId, date, service });
      const res = await fetch(`/api/attendance/desk?${qs}`, { cache: 'no-store' });
      const json = await res.json();
      if (!json.success) throw new Error(json.message || 'Could not load attendance.');
      setData(json.data);
      setRecords(json.data.records || {});
      setNowMin(json.data.nowMin ?? manilaMinutes());
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [actorId, date, service]);

  useEffect(() => { if (active) load(); }, [load, active]);

  // While today's service is open: the marks only, so taps at another door
  // and the Ministry app's GPS check-ins show up.
  useSmartPoll(async () => {
    const seq = writeSeq.current;
    const res = await fetch(`/api/attendance/desk?${new URLSearchParams({ actorId, date, only: 'marks' })}`, { cache: 'no-store' });
    const json = await res.json();
    if (!json.success) throw new Error(json.message);
    if (seq !== writeSeq.current || pending.current > 0) return;
    const fresh = json.data.records || {};
    const prev = recordsRef.current;
    const arrivals = Object.entries(fresh).filter(([id, r]) => HERE.includes(r.status) && !HERE.includes(prev[id]?.status)).sort((a, b) => String(b[1].at).localeCompare(String(a[1].at)));
    setRecords(fresh);
    if (arrivals.length) setFlashId(arrivals[0][0]);
  }, POLL_MS.attendanceDesk, { enabled: !!active && live && !!actorId, immediate: false });

  // ---- Toast with Undo ----
  const showToast = useCallback((text, undo, tone) => {
    clearTimeout(toastTimer.current);
    setToast({ text, undo: undo || null, tone: tone || 'ok', key: Date.now() });
    toastTimer.current = setTimeout(() => setToast(null), undo ? 6500 : 4000);
  }, []);
  useEffect(() => () => { clearTimeout(toastTimer.current); clearTimeout(matchTimer.current); }, []);

  // ---- Saving ----
  const save = useCallback(async (list, { text, undoable = true } = {}) => {
    if (!list.length) return false;
    const before = Object.fromEntries(list.map((r) => [r.userId, recordsRef.current[r.userId] || null]));
    const nowIso = new Date().toISOString();
    setRecords((prev) => {
      const next = { ...prev };
      list.forEach((r) => {
        if (r.status === 'Clear') { delete next[r.userId]; return; }
        const old = prev[r.userId];
        next[r.userId] = {
          ...(old || {}),
          status: r.status,
          note: r.note !== undefined ? r.note : old?.note || '',
          source: old?.source || 'manual',
          at: old?.at || (date === today && HERE.includes(r.status) ? nowIso : null),
        };
      });
      return next;
    });
    writeSeq.current += 1;
    pending.current += 1;
    try {
      const res = await fetch('/api/attendance/desk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actorId, date, service: svc?.key === 'special' ? 'special' : 'regular', action: 'mark', records: list }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.message || 'Could not save.');
      const fresh = json.data.records || {};
      setRecords((prev) => {
        const next = { ...prev };
        list.forEach((r) => { if (fresh[r.userId]) next[r.userId] = fresh[r.userId]; else delete next[r.userId]; });
        return next;
      });
      if (text) {
        const undo = undoable ? () => {
          const back = Object.entries(before).map(([userId, r]) => (r ? { userId, status: r.status, note: r.note } : { userId, status: 'Clear' }));
          save(back, { text: 'Undone', undoable: false });
        } : null;
        showToast(text, undo);
      }
      return true;
    } catch (e) {
      setRecords((prev) => {
        const next = { ...prev };
        Object.entries(before).forEach(([id, r]) => { if (r) next[id] = r; else delete next[id]; });
        return next;
      });
      showToast(e.message, null, 'bad');
      return false;
    } finally {
      pending.current -= 1;
    }
  }, [actorId, date, today, svc, showToast]);

  const mark = useCallback((userId, status) => {
    if (!canWrite) return;
    const prev = recordsRef.current[userId];
    if (prev?.status === status) return;
    const p = byId.get(userId);
    save([{ userId, status }], { text: `${p?.name || 'Member'}: ${prev ? `${prev.status} → ${status}` : status}` });
  }, [canWrite, byId, save]);

  // ---- The name screen (/event-attendance-display) ----
  // Today's gathering, and the card just tapped (null: nobody). Through a ref,
  // so checkIn need not be re-created when the service changes.
  const screenRef = useRef(() => {});
  screenRef.current = (tap = null) => {
    if (!svc || !data?.live) return;
    publishAttendanceDisplay({ from: DESK_ID, service: { key: svc.key, name: svc.name, time: svc.time || '', date }, tap });
  };
  useEffect(() => { screenRef.current(); }, [live, svc?.key, svc?.name]); // eslint-disable-line react-hooks/exhaustive-deps
  const openNameScreen = () => {
    screenRef.current();
    window.open('/event-attendance-display', 'jsci-attendance-display');
  };

  // ---- Card and QR at the door ----
  // Returns what happened ({ ok, person, already } or { ok: false, message }),
  // which the Arduino's screen at the door is told.
  const checkIn = useCallback(async (action, payload) => {
    if (!live || !canMark) return null;
    setBusyCheck(true);
    writeSeq.current += 1;
    pending.current += 1;
    // The screen's id for this tap: the clock (a reload starts nothing again at 1).
    const seq = Date.now();
    screenRef.current(attendanceTap(seq));
    try {
      const res = await fetch('/api/attendance/desk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actorId, date, service: svc?.key === 'special' ? 'special' : 'regular', action, ...payload }),
      });
      const json = await res.json().catch(() => ({}));
      clearTimeout(matchTimer.current);
      let out;
      if (!json.success) {
        setMatch({ error: json.message || 'That did not work.', key: Date.now() });
        screenRef.current(attendanceTap(seq, { failed: true, unknown: !!json.data?.unknown }));
        out = { ok: false, message: json.message || 'Not read', unknown: !!json.data?.unknown };
      } else {
        const { person, record, already } = json.data;
        setRecords((prev) => ({ ...prev, [person.id]: record }));
        setMatch({ person, record, already, key: Date.now() });
        if (!already) setFlashId(person.id);
        showToast(already ? `${person.name} is already marked ${record.status}.` : `${action === 'qr' ? 'QR' : 'Card'}: ${person.name} marked ${record.status}`);
        const who = byId.get(person.id);
        screenRef.current(attendanceTap(seq, { person: { name: person.name, first: who?.first, last: who?.last }, record, already }));
        out = { ok: true, person, record, already };
      }
      matchTimer.current = setTimeout(() => setMatch(null), 5000);
      return out;
    } catch {
      setMatch({ error: 'No answer from the server. Check the connection.', key: Date.now() });
      screenRef.current(attendanceTap(seq, { failed: true }));
      return { ok: false, message: 'No connection' };
    } finally {
      pending.current -= 1;
      setBusyCheck(false);
    }
  }, [live, canMark, actorId, date, svc, showToast, byId]);

  // A USB card reader types the number and presses Enter, far faster than a
  // person (lib/rfid.js wedgeCapture tells them apart).
  useEffect(() => {
    if (!active || mode !== 'card' || !live || joyOpen || !canMark) return undefined;
    const b = { text: '', gaps: [], last: 0 };
    const onKey = (e) => {
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      const now = performance.now();
      if (now - b.last > WEDGE_IDLE_RESET_MS) { b.text = ''; b.gaps = []; }
      if (e.key === 'Enter') {
        const uid = wedgeCapture(b.text, b.text ? [...b.gaps, now - b.last] : []);
        b.text = ''; b.gaps = [];
        if (uid) { e.preventDefault(); checkIn('card', { uid, how: 'keyboard' }); }
        return;
      }
      if (e.key.length === 1) {
        if (b.text) b.gaps.push(now - b.last);
        b.text += e.key;
        b.last = now;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, mode, live, joyOpen, canMark, checkIn]);

  // ---- The Arduino + RC522 at the door (and a phone's own NFC) ----
  // The same reader as the Events desk (eventDesk/useRfidReader). The board
  // this browser was shown before (COM3 on the church computer) opens by
  // itself as soon as this page is open; the first time, "Allow" in the
  // reader strip picks it. A tap checks the person in whichever tab the dock
  // is on, and the board's screen is told who it was: OK / DUP / NO.
  // The USB reader that types is heard by the listener above, not by the hook.
  const boardRef = useRef(() => {});
  const onReaderTap = useCallback(async (uid, how) => {
    if (!canMark) { boardRef.current('NO', 'Cannot mark here'); return; }
    if (!live) {
      // Today, but no gathering to check in to (a weekday): say so, not "today only".
      const noService = !!data?.live && !svc;
      boardRef.current('NO', noService ? 'No service today' : data?.future ? 'Not today yet' : 'Today only');
      showToast(noService ? 'There is no service today. Start a special gathering to check people in.'
        : data?.future ? 'This day has not come yet.' : 'Card check-in is for today. Pick today to use the reader.', null, 'bad');
      return;
    }
    const r = await checkIn('card', { uid, how });
    if (!r) return;
    if (r.ok) boardRef.current(r.already ? 'DUP' : 'OK', r.person.name);
    else boardRef.current('NO', r.unknown ? 'Card not issued' : r.message);
  }, [canMark, live, data?.live, data?.future, svc, checkIn, showToast]);
  const reader = useRfidReader({ active: active && canMark, onTap: onReaderTap, keyboard: false });
  useEffect(() => { boardRef.current = reader.sendToReader; }, [reader.sendToReader]);
  // Coming here straight from the RFID Reader page: that page lets go of the
  // board as this one opens, so the first try can find it still held. One
  // more quiet try a moment later picks it up.
  const { autoConnect: readerAutoConnect, serialStatus: readerSerial, paired: readerPaired } = reader;
  const retriedRef = useRef(false);
  useEffect(() => {
    if (!active || !canMark) { retriedRef.current = false; return undefined; }
    if (retriedRef.current || readerSerial === 'open' || readerSerial === 'opening' || !readerPaired) return undefined;
    const t = setTimeout(() => { retriedRef.current = true; readerAutoConnect(); }, 1500);
    return () => clearTimeout(t);
  }, [active, canMark, readerSerial, readerPaired, readerAutoConnect]);

  useEffect(() => {
    if (!flashId) return undefined;
    const t = setTimeout(() => setFlashId(null), 1800);
    return () => clearTimeout(t);
  }, [flashId]);

  // ---- Numbers ----
  const counts = useMemo(() => {
    const c = { Present: 0, Late: 0, Absent: 0, Excused: 0, none: 0 };
    people.forEach((p) => { const s = records[p.id]?.status; if (s && c[s] != null) c[s] += 1; else c.none += 1; });
    return c;
  }, [people, records]);
  const here = counts.Present + counts.Late;
  const total = people.length;
  const team = useMemo(() => (lineup ? lineup.groups.flatMap((g) => g.people) : []), [lineup]);
  const teamLinked = useMemo(() => team.filter((p) => p.userId), [team]);
  const teamHere = teamLinked.filter((p) => HERE.includes(records[p.userId]?.status)).length;
  const gaps = useMemo(() => teamLinked.filter((p) => !records[p.userId] && !lineup.excused.includes(p.userId)), [teamLinked, records, lineup]);
  const covers = useMemo(() => gaps.map((g) => {
    const c = (data?.insights?.coverPool?.[g.part] || []).find((x) => HERE.includes(records[x.userId]?.status));
    return { gap: g, cover: c ? { ...byId.get(c.userId), lastDate: c.lastDate } : null };
  }), [gaps, data, records, byId]);
  const atRisk = useMemo(() => (data?.insights?.atRisk || []).filter((r) => byId.has(r.id) && !HERE.includes(records[r.id]?.status) && records[r.id]?.status !== 'Excused'), [data, records, byId]);
  const feed = useMemo(() => Object.entries(records)
    .filter(([id, r]) => byId.has(id) && HERE.includes(r.status) && r.at)
    .sort((a, b) => String(b[1].at).localeCompare(String(a[1].at)))
    .slice(0, 4), [records, byId]);
  const ringNum = useTween(here);

  const askJoy = useCallback((question) => { setJoyAsk(question); setJoyOpen(true); }, []);
  useEffect(() => {
    if (!joyOpen) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setJoyOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [joyOpen]);

  // ---- Joy's insights ----
  const insights = useMemo(() => {
    if (!svc || !data) return [];
    const out = [];
    if (lineup) {
      const callMin = lineup.callMin;
      if (gaps.length && live && nowMin > callMin) {
        const missedPractice = gaps.filter((g) => lineup.practice?.missed?.includes(g.userId));
        const ready = covers.filter((c) => c.cover);
        out.push({
          tone: 'warn', icon: 'fa-music',
          title: `${gaps.length} from the lineup ${gaps.length === 1 ? 'is' : 'are'} not here`,
          text: `${gaps.map((g) => `${g.name} (${g.part})`).join(', ')}, ${fmtSpan(nowMin - callMin)} past the ${fmtMin(callMin)} call time.${missedPractice.length ? ` ${missedPractice.length === gaps.length && gaps.length > 1 ? 'Both' : listNames(missedPractice.map((g) => g.name))} also missed practice.` : ''}${ready.length ? ` ${ready.length === 1 ? 'A cover is' : 'Covers are'} already here.` : ''}`,
          acts: [['See who can cover', () => askJoy('Who can cover for the missing team members?')], ['Show the team', () => setTab('team')]],
        });
      } else if (gaps.length) {
        out.push({ tone: 'warn', icon: 'fa-music', title: `${gaps.length} from the lineup ${live ? 'not here yet' : 'not marked'}`, text: live ? `Call time is ${fmtMin(callMin)}. ${listNames(gaps.map((g) => g.name))}.` : `${listNames(gaps.map((g) => g.name))}.`, acts: [['Show the team', () => setTab('team')]] });
      } else {
        out.push({ tone: 'good', icon: 'fa-circle-check', title: 'The serving team is all marked', text: `${teamHere} of ${teamLinked.length} here${lineup.excused.length ? `, ${lineup.excused.length} excused` : ''}.`, acts: [['Show the team', () => setTab('team')]] });
      }
    }
    if (live && svc.sunday) {
      if (atRisk.length) {
        const names = atRisk.map((r) => byId.get(r.id).name);
        out.push({
          tone: 'care', icon: 'fa-hand-holding-heart',
          title: `${atRisk.length} ${atRisk.length === 1 ? 'member is' : 'members are'} one Sunday from a follow-up`,
          text: `${names.length > 4 ? `${names.slice(0, 4).join(', ')} and ${names.length - 4} more` : listNames(names)} missed the last ${(data.insights.followStreak || 3) - 1} Sundays. One more in a row and Joyful Cares lists them.`,
          acts: [['Show them', () => { setTab('all'); setFilter('risk'); }], ['Ask Joy', () => askJoy('Who needs a follow-up?')]],
        });
      } else if (data.insights.atRisk.length) {
        out.push({ tone: 'good', icon: 'fa-heart', title: 'Everyone at risk came today', text: 'The members who missed the last Sundays are here or excused.', acts: [] });
      }
    }
    const avg = data.insights.avg;
    if (live) {
      out.push({
        tone: 'pace', icon: 'fa-chart-simple',
        title: `${here} here by ${fmtMin(nowMin)}`,
        text: `${avg != null ? `The last ${data.insights.avgOf} ${svc.sunday ? 'Sundays' : 'services'} ended with ${avg} on average. ` : ''}${counts.none} not marked yet.`,
        acts: [['Write a summary', () => askJoy('Write a summary for the Pastor')]],
      });
    } else {
      out.push({ tone: 'pace', icon: 'fa-chart-simple', title: `Final count: ${here} of ${total}`, text: `${counts.Late} late, ${counts.Absent} absent, ${counts.Excused} excused${counts.none ? `, ${counts.none} never marked` : ''}.${avg != null ? ` Average before this: ${avg}.` : ''}`, acts: [['Write a summary', () => askJoy('Write a summary for the Pastor')]] });
    }
    return out;
  }, [svc, data, lineup, gaps, covers, live, nowMin, teamHere, teamLinked, atRisk, byId, here, counts, total, askJoy]);

  // ---- The Congregation list ----
  const ministries = useMemo(() => {
    const n = new Map();
    people.forEach((p) => { if (p.ministry) n.set(p.ministry, (n.get(p.ministry) || 0) + 1); });
    return [...n.entries()].sort((a, b) => b[1] - a[1]).map(([m]) => m);
  }, [people]);
  const riskIds = useMemo(() => new Set(atRisk.map((r) => r.id)), [atRisk]);
  const partOf = useMemo(() => new Map(teamLinked.map((p) => [p.userId, p.part])), [teamLinked]);
  const visible = useMemo(() => {
    const qq = q.trim().toLowerCase();
    return people.filter((p) => {
      const r = records[p.id];
      if (ministry !== 'all' && p.ministry !== ministry) return false;
      if (filter === 'none' && r) return false;
      if (filter === 'risk' && !riskIds.has(p.id)) return false;
      if (STATUSES.includes(filter) && r?.status !== filter) return false;
      if (qq && !p.name.toLowerCase().includes(qq)) return false;
      return true;
    });
  }, [people, records, ministry, filter, q, riskIds]);

  const markRest = async () => {
    setConfirmRest(false);
    const ids = people.filter((p) => !recordsRef.current[p.id]).map((p) => p.id);
    if (ids.length) await save(ids.map((userId) => ({ userId, status: 'Absent' })), { text: `${ids.length} marked Absent` });
  };

  // ---- Tabs: the gold line under the chosen one ----
  useEffect(() => {
    const move = () => {
      const b = tabsRef.current?.querySelector(`[data-tab="${effTab}"]`);
      if (b && inkRef.current) { inkRef.current.style.left = `${b.offsetLeft}px`; inkRef.current.style.width = `${b.offsetWidth}px`; }
    };
    move();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(move) : null;
    if (ro && tabsRef.current) ro.observe(tabsRef.current);
    return () => ro?.disconnect();
  }, [effTab, lineup, loading]);

  // "/" finds a name.
  useEffect(() => {
    if (!active) return undefined;
    const onKey = (e) => {
      if (e.key !== '/' || joyOpen) return;
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      e.preventDefault();
      setTab('all');
      setTimeout(() => searchRef.current?.focus(), 30);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, joyOpen]);

  const rowKeys = (e, id) => {
    if (e.target !== e.currentTarget) return;
    const map = { p: 'Present', l: 'Late', a: 'Absent', e: 'Excused', 1: 'Present', 2: 'Late', 3: 'Absent', 4: 'Excused' };
    const k = e.key.toLowerCase();
    if (map[k]) { e.preventDefault(); mark(id, map[k]); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const sib = e.key === 'ArrowDown' ? e.currentTarget.nextElementSibling : e.currentTarget.previousElementSibling;
      if (sib?.classList.contains('ad-row')) sib.focus();
    }
    if (e.key === 'Enter') { e.preventDefault(); setOpenNote((o) => (o === id ? null : id)); }
  };

  const goDate = (d) => {
    setDate(d); setService('regular'); setFilter('all'); setOpenNote(null); setConfirmRest(false); setMatch(null);
  };

  // ---- Pieces ----
  const heroTitle = data?.future ? 'Not yet' : svc ? svc.name : 'No service today';
  const heroSub = !data ? '' : data.future ? `${longDate(date)} has not come yet.` : !svc ? `There is no regular service on ${longDate(date).split(',')[0]}s.`
    : live && svc.startMin != null ? `${longDate(date)} · ${nowMin > svc.startMin ? `started ${fmtSpan(nowMin - svc.startMin)} ago` : `starts at ${svc.time}`}` : `${longDate(date)}${svc.time ? ` · ${svc.time}` : ''}${live ? '' : ' · final count'}`;
  const greeting = svc ? `Hi! ${svc.name}, ${shortDate(date)}: ${here} of ${total} here so far. Ask me who is missing, or tell me who to mark.` : 'Hi! There is no service on this day. Pick a day with a service, or start a special gathering.';
  const graceText = svc?.startMin != null ? `Before ${fmtMin(svc.startMin + (data?.graceMin || 5))} is Present, after is Late.${lineup ? ` For the serving team, after ${fmtMin(lineup.callMin + (data?.graceMin || 5))}.` : ''}` : 'Everyone who checks in is marked Present.';
  const notTodayText = data?.future ? 'This day has not come yet.' : 'Card and QR check-in is for today. Mark past days by hand.';

  const personLine = (p) => {
    const r = records[p.id];
    const note = r?.note && !isSystemNote(r.note) ? r.note : '';
    return (
      <>
        <b>{p.name}{partOf.has(p.id) && <em className="ad-tag">{partOf.get(p.id)}</em>}{riskIds.has(p.id) && <em className="ad-tag care">Follow-up soon</em>}</b>
        <span>
          {p.ministry || 'No ministry'} · {r ? <><i className={`fas ${SOURCES[sourceOf(r.source)].icon}`}></i> {howText(r)}</> : live ? 'Not here yet' : 'Not marked'}
          {note ? ` · ${note}` : ''}
        </span>
      </>
    );
  };

  const teamCard = (p) => {
    const r = p.userId ? records[p.userId] : null;
    const person = p.userId ? byId.get(p.userId) : { name: p.name, first: p.name.split(' ')[0], last: p.name.split(' ').slice(-1)[0] };
    const excusedOk = p.userId && lineup.excused.includes(p.userId);
    let line;
    if (!p.userId) line = p.note;
    else if (r) {
      if (r.status === 'Excused') line = `Excused${r.note && !isSystemNote(r.note) ? ` · ${r.note}` : ''}`;
      else if (r.status === 'Absent') line = 'Absent';
      else {
        const t = atMin(r);
        const d = t != null ? t - lineup.callMin : null;
        line = `${r.status === 'Late' ? 'Late' : 'Here'}${t != null ? ` · ${fmtMin(t)}` : ''}${d != null ? ` · ${d <= 0 ? `${-d} min before call` : `${d} min after call`}` : ''}`;
      }
    } else if (excusedOk) line = 'Approved excuse · not marked yet';
    else line = live ? (nowMin > lineup.callMin ? `Not here yet · ${fmtSpan(nowMin - lineup.callMin)} past call` : `Expected by ${fmtMin(lineup.callMin)}`) : 'Not marked';
    const miss = p.userId && !r && !excusedOk && live && nowMin > lineup.callMin;
    const cover = miss ? covers.find((c) => c.gap.userId === p.userId)?.cover : null;
    return (
      <div key={`${p.part}-${p.name}`} className={`ad-pc${p.part === 'Song Leader' ? ' lead' : ''}${miss ? ' miss' : ''}${!p.userId ? ' unlinked' : ''}${flashId && flashId === p.userId ? ' flash' : ''}`}>
        <div className="ad-pc-top">
          <Avatar person={person} record={r} />
          <div className="ad-pc-name"><b>{p.name}</b><span>{p.part}</span></div>
          {r && <span className="ad-mth" title={SOURCES[sourceOf(r.source)].label}><i className={`fas ${SOURCES[sourceOf(r.source)].icon}`}></i></span>}
        </div>
        <p className="ad-pc-line">{line}</p>
        {cover && (
          <div className="ad-pc-sub">
            <img src={JOY_IMG} alt="" />
            <span><b>{cover.name}</b> is here and served as {p.part} on {shortDate(cover.lastDate)}.</span>
          </div>
        )}
        {p.userId && <StatusSwitch record={r} name={p.name} disabled={!canWrite} onPick={(s) => mark(p.userId, s)} />}
      </div>
    );
  };

  if (!actorId) return <div className="ad"><div className="ad-card ad-empty"><b>Please sign in again.</b></div></div>;

  const portal = mounted ? createPortal(
    <div className="ad-portal">
      <JoyPanel
        open={joyOpen}
        onClose={() => setJoyOpen(false)}
        actorId={actorId}
        date={date}
        service={svc?.key === 'special' ? 'special' : 'regular'}
        greeting={greeting}
        ask={joyAsk}
        onAsked={() => setJoyAsk(null)}
        onApply={(action) => {
          if (!canWrite) { showToast('You cannot mark attendance on this day.', null, 'bad'); return Promise.resolve(false); }
          const n = action.people.length;
          return save(action.people.map((p) => ({ userId: p.id, status: action.status })), { text: action.status === 'Clear' ? `${n} cleared` : `${n} marked ${action.status}` });
        }}
      />
      {toast && (
        <div className={`ad-toast ${toast.tone}`} key={toast.key} role="status">
          <span>{toast.text}</span>
          {toast.undo && <button type="button" onClick={() => { const u = toast.undo; setToast(null); u(); }}>Undo</button>}
        </div>
      )}
    </div>,
    document.body,
  ) : null;

  return (
    <div className="ad">
      {/* ===== The service ===== */}
      <header className="ad-hero">
        <div className="ad-h-a">
          <div className="ad-tagrow">
            <span className={`ad-live ${live ? '' : 'off'}`}><i></i>{live ? 'Live' : data?.future ? 'Coming up' : svc ? 'Ended' : 'No service'}</span>
            <span>Attendance{live ? ` · ${fmtMin(nowMin)}` : ''}</span>
          </div>
          <h2>{loading && !data ? 'Loading…' : heroTitle}</h2>
          <p className="ad-hsub">{heroSub}</p>
          <div className="ad-hctl">
            <div className="ad-gl ad-dnav">
              <button type="button" onClick={() => goDate(addDays(date, -1))} aria-label="Previous day"><i className="fas fa-chevron-left"></i></button>
              <label className="ad-dpick">
                <span>{shortDate(date)}</span>
                <input type="date" value={date} max={addDays(today, 60)} onClick={(e) => { try { e.currentTarget.showPicker?.(); } catch { /* the field still takes typing */ } }} onChange={(e) => e.target.value && goDate(e.target.value)} aria-label="Pick a date" />
              </label>
              <button type="button" onClick={() => goDate(addDays(date, 1))} aria-label="Next day"><i className="fas fa-chevron-right"></i></button>
            </div>
            <button type="button" className="ad-gl ad-gbtn" onClick={() => goDate(today)} disabled={date === today}>Today</button>
            <select className="ad-gl" value={svc?.key === 'special' ? 'special' : 'regular'} onChange={(e) => { setService(e.target.value); setFilter('all'); }} aria-label="Service">
              <option value="regular">{data?.regular ? `${data.regular.name} · ${data.regular.time}` : 'No regular service'}</option>
              <option value="special">Special gathering</option>
            </select>
            {/* The ID screen facing the door: a second window here, or
                /event-attendance-display on a TV or tablet. */}
            <button type="button" className="ad-gl ad-gbtn" onClick={openNameScreen} title="Open the screen that shows each person's ID as they tap">
              <i className="fas fa-display"></i> Name screen
            </button>
          </div>
        </div>
        <div className="ad-h-b">
          <div className="ad-ring">
            <svg viewBox="0 0 160 160" aria-hidden="true">
              <defs><linearGradient id="adGold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ffe169" /><stop offset=".55" stopColor="#ffc300" /><stop offset="1" stopColor="#c9980b" /></linearGradient></defs>
              <circle className="tr" cx="80" cy="80" r="66" />
              <circle className="fg" cx="80" cy="80" r="66" style={{ strokeDasharray: RING_C, strokeDashoffset: RING_C * (1 - (total ? here / total : 0)) }} />
            </svg>
            <div className="ad-ctr"><b>{svc ? ringNum : 0}</b><span>of {total} here</span></div>
          </div>
        </div>
        <div className="ad-h-c">
          <div className="ad-hstats">
            {[['Present', 'p', counts.Present], ['Late', 'l', counts.Late], ['Absent', 'a', counts.Absent], ['Excused', 'e', counts.Excused], ['Not yet', 'n', counts.none]].map(([t, k, n]) => (
              <button type="button" className="ad-hs" key={k} onClick={() => { setTab('all'); setFilter(k === 'n' ? 'none' : t); }} disabled={!svc}>
                <b>{svc ? <Tween value={n} /> : '–'}</b><span><i className={`d-${k}`}></i>{t}</span>
              </button>
            ))}
          </div>
          <div className="ad-feed">
            <h6>Just arrived</h6>
            <ul>
              {feed.length ? feed.map(([id, r]) => (
                <li key={id} className={id === flashId ? 'in' : ''}>
                  <span className="ad-fav">{initials(byId.get(id))}</span>
                  <span className="ad-fname">{byId.get(id).name}</span>
                  <span className="ad-fmeta"><i className={`fas ${SOURCES[sourceOf(r.source)].icon}`}></i>{fmtMin(atMin(r))}</span>
                </li>
              )) : <li className="ad-fempty">No arrivals yet</li>}
            </ul>
          </div>
        </div>
      </header>

      {error && <div className="ad-card ad-error"><i className="fas fa-triangle-exclamation"></i> {error} <button type="button" className="ad-btn ad-sm" onClick={load}>Try again</button></div>}

      {data && !svc && (
        <div className="ad-card ad-empty">
          <i className="fas fa-calendar-day"></i>
          <b>{data.future ? 'Marking opens on the day' : 'Nothing to mark on this day'}</b>
          <span>{data.future ? 'Come back on the day of the service.' : 'If the church met anyway, like a prayer night or an outreach, start a special gathering.'}</span>
          {!data.future && canMark && <button type="button" className="ad-btn gold" onClick={() => setService('special')}><i className="fas fa-wand-magic-sparkles"></i> Start a special gathering</button>}
        </div>
      )}

      {data && svc && (
        <>
          {/* ===== Check-in ===== */}
          <section className="ad-card ad-dock" aria-label="Check in">
            <div className="ad-modes" role="tablist" aria-label="Check-in method">
              {[['card', 'fa-id-card', 'Tap card', 'RFID reader at the door'], ['qr', 'fa-qrcode', 'Scan QR', 'The QR on every member ID'], ['hand', 'fa-hand-pointer', 'By hand', 'Search a name and tap']].map(([k, ic, t, s]) => (
                <button type="button" key={k} role="tab" className="ad-mode" aria-selected={mode === k} onClick={() => setMode(k)}>
                  <span className="ad-mico"><i className={`fas ${ic}`}></i></span><span><b>{t}</b><small>{s}</small></span>
                </button>
              ))}
            </div>
            <div className="ad-stage">
              {mode === 'card' && (
                <>
                  <div className={`ad-art ad-reader ${live && canMark ? 'on' : ''}`}><i className="fas fa-id-card"></i></div>
                  <div className="ad-stage-text">
                    <h4>{live && canMark ? 'Waiting for a card' : 'Card check-in'}</h4>
                    <p>{live ? `${reader.serialStatus === 'open' ? 'The card reader at the door is connected. Members tap their card on it.' : 'Members tap their card on the reader plugged into this computer.'} ${graceText}` : notTodayText}</p>
                    {live && canMark && (
                      <form className="ad-uid" onSubmit={(e) => { e.preventDefault(); const v = cardUid.trim(); if (v) { setCardUid(''); checkIn('card', { uid: v, how: 'manual' }); } }}>
                        <input value={cardUid} onChange={(e) => setCardUid(e.target.value)} placeholder="Or type a card number" aria-label="Card number" inputMode="text" autoComplete="off" />
                        <button type="submit" className="ad-btn" disabled={!cardUid.trim() || busyCheck}>Check in</button>
                      </form>
                    )}
                    {canMark && (
                      <div className="ad-readerstrip">
                        <ReaderStatusStrip reader={reader} />
                        {reader.error && <p className="ad-reader-err" role="alert"><i className="fas fa-triangle-exclamation"></i> {reader.error}</p>}
                      </div>
                    )}
                  </div>
                </>
              )}
              {mode === 'qr' && (
                <QrScanner disabled={!live || !canMark} disabledText={!canMark ? 'Your role can look at attendance but not mark it.' : notTodayText} onScan={(text) => checkIn('qr', { code: text })} />
              )}
              {mode === 'hand' && (
                <>
                  <div className="ad-art ad-handart"><i className="fas fa-hand-pointer"></i></div>
                  <div className="ad-stage-text">
                    <h4>Mark by hand</h4>
                    <p>Search a name in Congregation and tap a status, or ask Joy: &quot;mark the Media team present&quot;.</p>
                    <div className="ad-stage-actions">
                      <button type="button" className="ad-btn gold" onClick={() => { setTab('all'); setTimeout(() => searchRef.current?.focus(), 30); }}><i className="fas fa-magnifying-glass"></i> Open the list</button>
                    </div>
                  </div>
                </>
              )}
              {match && (
                <div className={`ad-match ${match.error ? 'bad' : ''}`} key={match.key} aria-live="polite">
                  {match.error ? (
                    <><span className="ad-av r-a"><i className="fas fa-xmark"></i></span><div><b>Not checked in</b><span>{match.error}</span></div></>
                  ) : (
                    <>
                      <Avatar person={match.person} record={match.record} size={52} />
                      <div>
                        <b>{match.person.name}</b>
                        <span>{partOf.has(match.person.id) ? `${partOf.get(match.person.id)} · serving today` : match.person.ministry || 'Member'}</span>
                        <span className={`ad-ok ${STATUS_KEY[match.record.status]}`}>
                          <svg className="ad-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l4 4 10-10" /></svg>
                          {match.already ? `Already ${match.record.status}` : `${match.record.status}${atMin(match.record) != null ? ` · ${fmtMin(atMin(match.record))}` : ''}`}
                        </span>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* ===== Joy ===== */}
          <section className="ad-card ad-joystrip" aria-label="Joy noticed">
            <div className="ad-js-head">
              <img src={JOY_IMG} alt="" />
              <div><b>Joy noticed</b><span>{live ? 'Updated as people arrive' : 'For this service'}</span></div>
              <button type="button" className="ad-btn gold" onClick={() => setJoyOpen(true)}><i className="fas fa-wand-magic-sparkles"></i> Ask Joy</button>
            </div>
            <div className="ad-insights">
              {insights.map((x) => (
                <div className={`ad-ins ${x.tone}`} key={x.title}>
                  <h5><span className="ad-ico"><i className={`fas ${x.icon}`}></i></span>{x.title}</h5>
                  <p>{x.text}</p>
                  {x.acts.length > 0 && <div className="ad-acts">{x.acts.map(([label, fn], i) => <button type="button" key={label} className={`ad-btn ad-sm${i === 0 ? ' gold' : ''}`} onClick={fn}>{label}</button>)}</div>}
                </div>
              ))}
            </div>
          </section>

          {/* ===== Lists ===== */}
          <section className="ad-card ad-panel">
            <div className="ad-tabs" role="tablist" ref={tabsRef}>
              {lineup && <button type="button" role="tab" data-tab="team" className="ad-tab" aria-selected={effTab === 'team'} onClick={() => setTab('team')}>Serving team <em>{teamHere}/{teamLinked.length}</em></button>}
              <button type="button" role="tab" data-tab="all" className="ad-tab" aria-selected={effTab === 'all'} onClick={() => setTab('all')}>Congregation <em>{here}/{total}</em></button>
              <span className="ad-ink" ref={inkRef} />
              <button type="button" className="ad-btn ad-sm ad-tabjoy" onClick={() => setJoyOpen(true)}><img src={JOY_IMG} alt="" /> Ask Joy</button>
            </div>

            {effTab === 'team' && lineup && (
              <div className="ad-team">
                <div className="ad-tm-head">
                  <div>
                    <b>Sunday lineup</b>
                    <span>Call time {fmtMin(lineup.callMin)}{lineup.callSet ? '' : ' (90 min before the service; set it on the lineup form)'} · the Song Leader can mark this team too</span>
                  </div>
                  <div className="ad-meter"><span className="ad-mb"><i style={{ width: `${teamLinked.length ? (teamHere / teamLinked.length) * 100 : 0}%` }}></i></span><span><b>{teamHere}</b> of {teamLinked.length} here</span></div>
                </div>
                {lineup.groups.map((g, gi) => (
                  <div className="ad-grp" key={g.key}>
                    <h4>{g.title} · {g.people.length}</h4>
                    <div className="ad-pcs">
                      {g.people.map(teamCard)}
                      {gi === 0 && (lineup.songs.fast.length > 0 || lineup.songs.slow.length > 0) && (
                        <div className="ad-pc xinfo">
                          <div className="ad-xh"><i className="fas fa-music"></i><b>Today&apos;s set</b></div>
                          <div className="ad-songs">
                            {[['Fast', lineup.songs.fast], ['Slow', lineup.songs.slow]].filter(([, l]) => l.length).map(([t, l]) => (
                              <div key={t}><span>{t}</span><ol>{l.map((s, i) => <li key={i}>{s}</li>)}</ol></div>
                            ))}
                          </div>
                        </div>
                      )}
                      {gi === 0 && lineup.practice && (
                        <div className="ad-pc xinfo">
                          <div className="ad-xh"><i className="fas fa-calendar-check"></i><b>Practice · {shortDate(lineup.practice.date)}{toMin(lineup.practice.time) != null ? `, ${fmtMin(toMin(lineup.practice.time))}` : ''}</b></div>
                          {lineup.practice.recorded ? (
                            <>
                              <div className="ad-dots">{teamLinked.map((p) => <i key={p.userId} className={lineup.practice.came.includes(p.userId) ? 'on' : ''} title={p.name}></i>)}</div>
                              <p className="ad-pc-line"><b>{lineup.practice.came.length} of {teamLinked.length}</b> came{lineup.practice.missed.length ? `. Missed: ${listNames(lineup.practice.missed.map((id) => byId.get(id)?.name).filter(Boolean))}.` : '.'}</p>
                            </>
                          ) : <p className="ad-pc-line">{lineup.practice.date > today ? 'Not yet.' : 'Nobody recorded the practice. The Song Leader can, from My Lineups.'}</p>}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {effTab === 'all' && (
              <div className="ad-all">
                <div className="ad-tools">
                  <label className="ad-search"><i className="fas fa-magnifying-glass"></i><input ref={searchRef} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a name  ( / )" aria-label="Search a name" autoComplete="off" /></label>
                  {ministries.length > 1 && (
                    <div className="ad-chips" role="group" aria-label="Ministry">
                      {['all', ...ministries].map((m) => <button type="button" key={m} className="ad-chip" aria-pressed={ministry === m} onClick={() => setMinistry(m)}>{m === 'all' ? 'All' : m}</button>)}
                    </div>
                  )}
                </div>
                <div className="ad-pills" role="group" aria-label="Status">
                  {[['all', 'All', total, ''], ['none', 'Not yet', counts.none, 'n'], ['Present', 'Present', counts.Present, 'p'], ['Late', 'Late', counts.Late, 'l'], ['Absent', 'Absent', counts.Absent, 'a'], ['Excused', 'Excused', counts.Excused, 'e']].map(([f, t, n, k]) => (
                    <button type="button" key={f} className="ad-pill" aria-pressed={filter === f} onClick={() => setFilter(filter === f && f !== 'all' ? 'all' : f)}>{k && <i className={`d-${k}`}></i>}{t} <b>{n}</b></button>
                  ))}
                  {filter === 'risk' && <button type="button" className="ad-pill" aria-pressed="true" onClick={() => setFilter('all')}><i className="fas fa-hand-holding-heart"></i> Follow-up soon <b>{atRisk.length}</b> <i className="fas fa-xmark"></i></button>}
                </div>
                <div className="ad-list" role="list" ref={listRef}>
                  {visible.length ? visible.map((p) => {
                    const r = records[p.id];
                    return (
                      <div key={p.id} className={`ad-row${flashId === p.id ? ' flash' : ''}`} role="listitem" tabIndex={0} onKeyDown={(e) => rowKeys(e, p.id)}>
                        <Avatar person={p} record={r} />
                        <div className="ad-who">{personLine(p)}</div>
                        <StatusSwitch record={r} name={p.name} disabled={!canWrite} onPick={(s) => mark(p.id, s)} />
                        <button type="button" className={`ad-more${r?.note && !isSystemNote(r.note) ? ' has' : ''}`} aria-label={`Note for ${p.name}`} aria-expanded={openNote === p.id} onClick={() => setOpenNote((o) => (o === p.id ? null : p.id))}><i className="fas fa-note-sticky"></i></button>
                        {openNote === p.id && (
                          <NoteEditor
                            record={r}
                            disabled={!canWrite}
                            onSave={(note) => save([{ userId: p.id, status: r.status, note }], { text: 'Note saved', undoable: false })}
                            onClear={() => { setOpenNote(null); save([{ userId: p.id, status: 'Clear' }], { text: `${p.name}: mark cleared` }); }}
                            onClose={() => setOpenNote(null)}
                          />
                        )}
                      </div>
                    );
                  }) : (
                    <div className="ad-empty in-list">
                      <i className="fas fa-magnifying-glass"></i>
                      <b>No one matches</b>
                      <span>{filter === 'none' ? 'Everyone in this view is marked.' : 'Try another name, ministry or status.'}</span>
                      <button type="button" className="ad-btn" onClick={() => { setFilter('all'); setMinistry('all'); setQ(''); }}>Show everyone</button>
                    </div>
                  )}
                </div>
                <div className="ad-foot">
                  <span>Showing {visible.length} of {total}</span>
                  {canWrite && (
                    <div className="ad-acts">
                      {counts.none === 0 ? <span>Everyone is marked.</span>
                        : confirmRest ? (
                          <>
                            <span>Mark {counts.none} {counts.none === 1 ? 'person' : 'people'} as Absent?</span>
                            <button type="button" className="ad-btn ad-sm red" onClick={markRest}>Yes, mark Absent</button>
                            <button type="button" className="ad-btn ad-sm" onClick={() => setConfirmRest(false)}>Cancel</button>
                          </>
                        ) : <button type="button" className="ad-btn ad-sm" onClick={() => setConfirmRest(true)}>Mark the {counts.none} left as Absent</button>}
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>
        </>
      )}

      {portal}
    </div>
  );
}

// The note under a row: typed, then saved on Enter or when it loses focus.
function NoteEditor({ record, disabled, onSave, onClear, onClose }) {
  const start = record?.note && !isSystemNote(record.note) ? record.note : '';
  const [v, setV] = useState(start);
  const ref = useRef(null);
  useEffect(() => { ref.current?.focus(); }, []);
  const commit = () => { if (record && v.trim() !== start) onSave(v.trim()); };
  return (
    <div className="ad-detail" onClick={(e) => e.stopPropagation()}>
      <input
        ref={ref}
        value={v}
        maxLength={300}
        disabled={disabled || !record}
        placeholder={record ? 'Add a note, like Sick or Out of town' : 'Mark a status first, then add a note'}
        onChange={(e) => setV(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); onClose(); } if (e.key === 'Escape') onClose(); }}
        aria-label="Note"
      />
      <button type="button" className="ad-btn ad-sm" disabled={disabled || !record} onClick={onClear}>Clear mark</button>
    </div>
  );
}
