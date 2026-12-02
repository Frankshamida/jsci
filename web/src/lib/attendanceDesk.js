// ============================================================
// The Attendance desk (Dashboard > Attendance): the words, times and rules
// shared by the page (components/attendance), the server
// (lib/attendanceDeskServer.js) and its routes (/api/attendance/desk,
// /api/attendance/joy). Pure functions only - safe in the browser.
//
// One row per person per day in `attendance`, the same rows the Ministry app's
// GPS check-in, the RFID desk and Lineup attendance write, so Reports, the
// Pastor's Home and Joyful Cares all read one record.
// ============================================================

import { SERVICE_TIMES } from '@/lib/serviceTimes';

export const CHURCH_TZ = 'Asia/Manila';

export const STATUSES = ['Present', 'Late', 'Absent', 'Excused'];
export const HERE = ['Present', 'Late'];
// Status -> the short key the page colours by.
export const STATUS_KEY = { Present: 'p', Late: 'l', Absent: 'a', Excused: 'e' };

// Minutes after the start that still count as on time.
export const GRACE_MIN = 5;
// A lineup saved without a call time is called this long before the service.
export const CALL_BEFORE_MIN = 90;

// How a mark was made, as `attendance.source` stores it.
export const SOURCES = {
  rfid: { label: 'Card', icon: 'fa-id-card' },
  qr: { label: 'QR', icon: 'fa-qrcode' },
  manual: { label: 'By hand', icon: 'fa-hand-pointer' },
  gps: { label: 'App GPS', icon: 'fa-location-dot' },
};
export const sourceOf = (s) => (SOURCES[s] ? s : 'manual');

// Notes other flows write on their own ("Recorded by ...", "Checked in by
// RFID card"): shown as the how, never as a person's note.
export const isSystemNote = (n) => /^(Recorded by|Checked in by)/i.test(String(n || '').trim());

export const SPECIAL = { key: 'special', name: 'Special gathering', session: 'Special Gathering', startMin: null, time: '', sunday: false };

const pad = (n) => String(n).padStart(2, '0');

/** "HH:MM" (or "HH:MM:SS") -> minutes after midnight, or null. */
export const toMin = (hhmm) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(hhmm || ''));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
/** Minutes after midnight -> "9:05 AM". */
export const fmtMin = (min) => {
  if (min == null || Number.isNaN(min)) return '';
  const h = Math.floor(min / 60) % 24, m = min % 60;
  return `${((h + 11) % 12) + 1}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`;
};
/** Minutes -> "35 min" / "2 h 5 min". */
export const fmtSpan = (min) => (min >= 60 ? `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}` : `${Math.max(0, min)} min`);

/** Today's date in Manila, YYYY-MM-DD. */
export const manilaDate = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: CHURCH_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(d));
/** Minutes after midnight in Manila for a moment (default now). */
export const manilaMinutes = (d = new Date()) => {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: CHURCH_TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(d));
  const get = (t) => Number(parts.find((p) => p.type === t)?.value || 0);
  return (get('hour') % 24) * 60 + get('minute');
};
export const isYmd = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
export const addDays = (ymd, n) => {
  const t = new Date(`${ymd}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};
export const weekdayOf = (ymd) => new Date(`${ymd}T00:00:00Z`).getUTCDay();
export const longDate = (ymd) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' });
export const shortDate = (ymd) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });

/** The regular service on a date (serviceTimes.js), or null. */
export function serviceFor(ymd) {
  if (!isYmd(ymd)) return null;
  const dow = weekdayOf(ymd);
  const s = SERVICE_TIMES.find((x) => x.dow === dow);
  if (!s) return null;
  return {
    key: 'regular',
    name: s.name,
    day: s.day,
    time: s.time,
    startMin: s.hour * 60 + s.minute,
    // The Ministry app labels a Sunday check-in 'Sunday Service'; the others by name.
    session: dow === 0 ? 'Sunday Service' : s.name,
    sunday: dow === 0,
  };
}

/** Whether a check-in at `atMin` is late for something starting at `startMin`. */
export const isLateAt = (atMin, startMin) => startMin != null && atMin > startMin + GRACE_MIN;

/** "Ana, Ben and Carla". */
export const listNames = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);
