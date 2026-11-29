// ============================================================
// First-time visitors - "Plan Your First Visit" on the homepage
// (components/home/PlanVisitInvite) and Dashboard > First-time Visitors
// (components/visitors/VisitRequests). A visitor saves a seat at a
// gathering, or asks the church office a question; the office and the Head
// Usher see each one, and mark it contacted or welcomed.
// What the form, the route and the dashboard page share. Safe on the server
// and in the browser.
// ============================================================

import { getUserRoles, splitSubRole, ROLES, LEGACY_ROLES } from '@/lib/permissions';
import { SERVICE_TIMES, PH_OFFSET_MS } from '@/lib/serviceTimes';

export const HEAD_USHER = 'Head Usher';
export const VISIT_LIMITS = { name: 80, contact: 120, question: 1000, people: 12 };
export const VISIT_STATUSES = [
  { key: 'new', label: 'New' },
  { key: 'contacted', label: 'Contacted' },
  { key: 'welcomed', label: 'Welcomed' },
  { key: 'closed', label: 'Closed' },
];
export const VISITS_MIGRATION_NOTE = 'The visit requests table is not in the database yet. Run supabase/migrations/visit_requests.sql in the Supabase SQL editor.';

/** May this account see and answer the requests? The office and the Head Usher. */
export function canHandleVisits(user) {
  const roles = getUserRoles(user);
  if (roles.includes(ROLES.SUPER_ADMIN) || roles.includes(ROLES.ADMIN)) return true;
  const ministry = roles.some((r) => [ROLES.MINISTRY_MEMBER, LEGACY_ROLES.SONG_LEADER, LEGACY_ROLES.LEADER].includes(r));
  return ministry && splitSubRole(user?.sub_role).includes(HEAD_USHER);
}

/** A mobile number (10+ digits) or an email address. */
export function contactProblem(value) {
  const c = String(value || '').trim();
  if (!c) return 'A mobile number or email, so we can reply.';
  if (c.includes('@')) return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(c) ? null : 'That email does not look right.';
  return c.replace(/\D/g, '').length >= 10 ? null : 'That number looks short. Try 09XX XXX XXXX, or an email.';
}
export const isEmail = (c) => String(c || '').includes('@');

/**
 * Every gathering from now until `days` days ahead, soonest first, in church
 * time: { key: 'YYYY-MM-DD|dow', ymd, dow, name, day, time, startMs }.
 */
export function upcomingGatherings(nowMs = Date.now(), days = 14) {
  const ph = new Date(nowMs + PH_OFFSET_MS);
  const out = [];
  for (let i = 0; i < days; i += 1) {
    const d = new Date(Date.UTC(ph.getUTCFullYear(), ph.getUTCMonth(), ph.getUTCDate() + i));
    SERVICE_TIMES.forEach((s) => {
      if (s.dow !== d.getUTCDay()) return;
      const wall = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), s.hour, s.minute);
      const startMs = wall - PH_OFFSET_MS;
      if (startMs <= nowMs) return;
      const ymd = d.toISOString().slice(0, 10);
      out.push({ key: `${ymd}|${s.dow}`, ymd, dow: s.dow, name: s.name, day: s.day, time: s.time, startMs });
    });
  }
  return out.sort((a, b) => a.startMs - b.startMs);
}

/** The next time each gathering meets, in the order of SERVICE_TIMES. */
export const nextOfEach = (nowMs = Date.now()) => {
  const all = upcomingGatherings(nowMs, 8);
  return SERVICE_TIMES.map((s) => all.find((g) => g.dow === s.dow)).filter(Boolean);
};

/** "Sun, Nov 29" / "Sunday, Nov 29" for a gathering's YYYY-MM-DD. */
export const gatheringDay = (ymd, long = false) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString('en-US', {
  timeZone: 'UTC', weekday: long ? 'long' : 'short', month: 'short', day: 'numeric',
});
