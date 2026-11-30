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

// ---- What each field accepts ----
// Each check returns null when the value is fine, or { msg, say }: msg is shown
// under the field, say is what the church-office helper says out loud in the
// Ask a question scene. The homepage and the server use the same checks.

// Mobile: a Philippine mobile number, 11 digits starting with 09 (spaces, dashes
// and +63 are fine). Email: name@provider.ending, with common Gmail/Yahoo typos caught.
const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;
const DOMAIN_TYPOS = {
  'gmial.com': 'gmail.com', 'gamil.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gmail.co': 'gmail.com', 'gmail.con': 'gmail.com', 'gmail.cm': 'gmail.com', 'gmal.com': 'gmail.com', 'gmaill.com': 'gmail.com', 'gnail.com': 'gmail.com',
  'yaho.com': 'yahoo.com', 'yahooo.com': 'yahoo.com', 'yahoo.co': 'yahoo.com', 'yahoo.con': 'yahoo.com', 'yhoo.com': 'yahoo.com', 'yahho.com': 'yahoo.com',
  'hotmial.com': 'hotmail.com', 'hotmail.co': 'hotmail.com', 'outlok.com': 'outlook.com', 'icloud.co': 'icloud.com',
};
export function checkContact(raw) {
  const c = String(raw || '').trim();
  if (!c) return { msg: 'Enter your mobile number or email so we can reply.', say: 'I’ll need your mobile number or email to reply.' };
  if (/@/.test(c) || /[A-Za-z]/.test(c)) {
    const say = 'Please check your email, like name@gmail.com.';
    if (!c.includes('@')) return { msg: 'That isn’t a mobile number or an email. Use 11 digits (09XX XXX XXXX) or an email like juan@gmail.com.', say: 'Your mobile number must be 11 digits, or use your email.' };
    if (/\s/.test(c)) return { msg: 'An email can’t have spaces.', say };
    if ((c.match(/@/g) || []).length > 1) return { msg: 'An email has only one @.', say };
    const [user, domain] = c.split('@');
    if (!user) return { msg: 'Add your name before the @, like juan@gmail.com.', say };
    if (!domain) return { msg: 'Add the provider after the @, like @gmail.com or @yahoo.com.', say };
    const fix = DOMAIN_TYPOS[domain.toLowerCase()];
    if (fix) return { msg: `Did you mean ${user}@${fix}?`, say: `Did you mean @${fix}?` };
    if (!domain.includes('.')) return { msg: `Your email is missing its ending. Try ${user}@${domain}.com.`, say };
    if (/\.\.|^\.|\.$/.test(domain) || /^\.|\.$|\.\./.test(user)) return { msg: 'That email has a dot in the wrong place.', say };
    if (!EMAIL_RE.test(c)) return { msg: 'That email doesn’t look right. Use the form name@gmail.com.', say };
    return null;
  }
  const say = 'Your mobile number must be 11 digits.';
  if (/[^\d\s()+-]/.test(c)) return { msg: 'Use numbers only for a mobile number.', say };
  let d = c.replace(/\D/g, '');
  if (c.startsWith('+63') || (d.length === 12 && d.startsWith('639'))) d = `0${d.slice(2)}`;
  if (d.length < 11) return { msg: `A mobile number has 11 digits. You’ve typed ${d.length}.`, say };
  if (d.length > 11) return { msg: `That’s ${d.length} digits. A mobile number has exactly 11.`, say };
  if (!d.startsWith('09')) return { msg: 'Mobile numbers start with 09, like 0917 123 4567.', say: 'Mobile numbers start with 09.' };
  return null;
}
// A question in real words: vowels, no keyboard mashing, not one long run of letters.
export function checkQuestion(raw) {
  const q = String(raw || '').trim().replace(/\s+/g, ' ');
  const ask = 'Could you write your question in words?';
  const notWords = { msg: 'That doesn’t look like words. Please write your question, like “What time does the service start?”', say: ask };
  if (!q) return { msg: 'What would you like to ask?', say: 'What would you like to ask?' };
  if (q.length > 500) return { msg: `Please keep it under 500 characters (now ${q.length}).`, say: 'Could you make it a little shorter?' };
  const chars = q.replace(/\s/g, '');
  const letters = (chars.match(/\p{L}/gu) || []).length;
  if (letters / chars.length < 0.6) return { msg: 'That’s mostly numbers or symbols. Please write your question in words.', say: ask };
  if (letters < 4 || q.length < 6) return { msg: 'Please write a little more, like “Is there parking?”', say: 'Tell me a bit more so I can help.' };
  const words = q.toLowerCase().match(/[\p{L}']+/gu) || [];
  if (words.length === 1 && words[0].length > 14) return notWords;
  const MASH = /(asdf|sdfg|dfgh|fghj|ghjk|hjkl|qwer|wert|erty|rtyu|tyui|yuio|uiop|zxcv|xcvb|cvbn|vbnm)/;
  const odd = (w) => w.length >= 4 && (!/[aeiouy]/.test(w) || /[^aeiouy']{5,}/.test(w) || /(.)\1{3,}/.test(w) || MASH.test(w));
  const long = words.filter((w) => w.length >= 4);
  const bad = long.filter(odd).length;
  if (long.length && (bad / long.length > 0.4 || (long.length <= 2 && bad >= 1))) return notWords;
  return null;
}
export function checkName(raw) {
  const n = String(raw || '').trim();
  if (!n) return { msg: 'Please tell us your name.', say: 'May I have your name?' };
  if (!/\p{L}{2,}/u.test(n) || /\d/.test(n)) return { msg: 'Use letters for your name, like Juan Dela Cruz.', say: 'Could you type your name in letters?' };
  return null;
}
/** The contact check's message only (null when fine). */
export const contactProblem = (value) => checkContact(value)?.msg || null;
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
