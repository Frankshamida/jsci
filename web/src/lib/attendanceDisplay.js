// The name screen of the Attendance desk (/event-attendance-display): a TV
// or monitor facing the people coming in. Every card tapped (or member QR
// scanned) at Dashboard > Attendance turns the big ID over to that person's
// name, in the gathering's own ID template (lib/idTemplate.js). Same two
// roads as the event door's screen (lib/screenLink.js): another window in
// this browser, or another device.
//
// The message:
//   { at, from, service: { key, name, time, date },
//     tap: null | { seq, name, first, last, status, time } }
//   status  'reading' | 'in' | 'already' | 'unknown' | 'error'
//   time    when they arrived, "8:42 AM" (for 'in' and 'already')
//
// Deliberately no Late on the screen: it faces the room, and who came late
// is the desk's business. The desk still records it.

import { createScreenLink } from '@/lib/screenLink';
import { fmtMin, manilaMinutes } from '@/lib/attendanceDesk';
import { starterTemplate, cleanTemplate } from '@/lib/idTemplate';

const link = createScreenLink({
  channel: 'jsci-attendance-display',
  storageKey: 'jsci.attendanceDisplay.v1',
  topic: 'attendance-display',
});

export const publishAttendanceDisplay = (content) => link.publish(content);
export const subscribeAttendanceDisplay = link.subscribe;

/**
 * One tap as the screen shows it, from what the desk has: nothing yet (the
 * card is being read), the server's answer, or its failure.
 *   person  { name, first?, last? }   record  { status, at }   already  bool
 */
export function attendanceTap(seq, { person = null, record = null, already = false, failed = false, unknown = false } = {}) {
  const base = { seq, name: person?.name || '', first: person?.first || '', last: person?.last || '' };
  if (failed) return { ...base, status: unknown ? 'unknown' : 'error' };
  if (!person || !record) return { ...base, status: 'reading' };
  return {
    ...base,
    status: already ? 'already' : 'in',
    time: record.at ? fmtMin(manilaMinutes(record.at)) : '',
  };
}

// ---- The ID template of each gathering, kept on the screen's device ----
const TEMPLATES_KEY = 'jsci.attendanceIdTemplates.v1';

function readAll() {
  try { return JSON.parse(localStorage.getItem(TEMPLATES_KEY) || '{}') || {}; } catch { return {}; }
}

/** The ID template for a gathering ("Worship Service"): saved, or its starter. */
export function readTemplate(serviceName) {
  const starter = starterTemplate(serviceName);
  const saved = readAll()[serviceName || ''];
  return saved ? cleanTemplate(saved, starter) : starter;
}

/** Saves (or with null, resets) a gathering's ID template on this device. */
export function saveTemplate(serviceName, template) {
  const all = readAll();
  if (template) all[serviceName || ''] = cleanTemplate(template, starterTemplate(serviceName));
  else delete all[serviceName || ''];
  try { localStorage.setItem(TEMPLATES_KEY, JSON.stringify(all)); } catch { /* private window: kept for this visit only */ }
}

// Who is signed in on this device (the main site's session), for a reader
// plugged into the screen's own computer. The server checks the role.
export function signedInId() {
  for (const store of [() => window.sessionStorage, () => window.localStorage]) {
    try {
      const u = JSON.parse(store().getItem('userData') || 'null');
      if (u?.id) return String(u.id);
    } catch { /* blocked storage */ }
  }
  return '';
}
