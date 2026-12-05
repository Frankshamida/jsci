// ============================================================
// Reports & Logs: the words and rules the three pages share
// (Reports, Audit Logs, Cloudinary Usage) - with their routes, so the
// page, the downloads and Joy all say the same thing.
//
// No database and no secrets here: the browser imports this too.
//
//   periodRange()        'month' | '3m' | 'year' | 'all' as Manila dates
//   formatAuditEntry()   one audit_logs row as a sentence a person can read
//   groupRepeats()       one line for "made and deleted the same thing 5 times"
//   auditFlags()         the entries that need a look, and why
//   auditFacts()         what Joy is told about a stretch of the log
//   numbersCheck()       every number in Joy's text must be in her facts
// ============================================================

export const CHURCH_TZ = 'Asia/Manila';

// ---- Dates, in the church's time zone ----

const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: CHURCH_TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
/** 'YYYY-MM-DD' in Manila for a Date or an ISO string. */
export const manilaDay = (d = new Date()) => dayFmt.format(typeof d === 'string' ? new Date(d) : d);
/** Midnight in Manila of 'YYYY-MM-DD', as an ISO instant. */
export const manilaStartIso = (day) => new Date(`${day}T00:00:00+08:00`).toISOString();

const pad = (n) => String(n).padStart(2, '0');
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m is 1-12
const ymd = (y, m, d) => `${y}-${pad(m)}-${pad(Math.min(d, lastDay(y, m)))}`;
/** 'YYYY-MM-DD' moved by a number of months, the day kept where it fits. */
export function addMonths(day, n) {
  const [y, m, d] = day.split('-').map(Number);
  const t = (y * 12 + (m - 1)) + n;
  return ymd(Math.floor(t / 12), (t % 12) + 1, d);
}
export const addDaysKey = (day, n) => {
  const t = new Date(`${day}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};
export const monthKey = (day) => String(day).slice(0, 7);
export const monthLabel = (key, opts = { month: 'short' }) => new Date(`${key}-01T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', ...opts });
export const shortDay = (day) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
export const longDay = (day) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
export const manilaTime = (iso) => new Date(iso).toLocaleTimeString('en-US', { timeZone: CHURCH_TZ, hour: 'numeric', minute: '2-digit' });

export const PERIODS = [
  { key: 'month', label: 'This month' },
  { key: '3m', label: '3 months' },
  { key: 'year', label: 'This year' },
  { key: 'all', label: 'All time' },
];
export const isPeriod = (k) => PERIODS.some((p) => p.key === k);

/**
 * The days a period covers, up to today, and the same stretch just before it
 * (for "+5 since last month"). Dates are Manila 'YYYY-MM-DD', end inclusive.
 * 'all' has no start and nothing to compare with.
 */
export function periodRange(key, now = new Date()) {
  const today = manilaDay(now);
  const [y, m] = today.split('-').map(Number);
  if (key === 'all') return { key, start: null, end: today, prevStart: null, prevEnd: null, label: 'All time', short: 'all time', months: 12 };
  if (key === 'year') {
    return {
      key, start: `${y}-01-01`, end: today, prevStart: `${y - 1}-01-01`, prevEnd: addMonths(today, -12),
      label: `${y} so far`, short: 'this year', prevShort: String(y - 1), months: 12,
    };
  }
  if (key === '3m') {
    const start = addMonths(`${y}-${pad(m)}-01`, -2);
    return {
      key, start, end: today, prevStart: addMonths(start, -3), prevEnd: addMonths(today, -3),
      label: `${monthLabel(monthKey(start))} to ${monthLabel(monthKey(today))} ${y}`, short: 'the last 3 months', prevShort: 'the 3 months before', months: 6,
    };
  }
  const start = `${y}-${pad(m)}-01`;
  return {
    key: 'month', start, end: today, prevStart: addMonths(start, -1), prevEnd: addMonths(today, -1),
    label: `${monthLabel(monthKey(today), { month: 'long', year: 'numeric' })} (to ${shortDay(today)})`,
    short: 'this month', prevShort: monthLabel(monthKey(addMonths(start, -1)), { month: 'long' }), months: 6,
  };
}

// ---- Sizes and credits ----

export function fmtBytes(bytes) {
  const b = Number(bytes) || 0;
  if (b >= 1e9) return `${(b / 1e9).toFixed(2)} GB`;
  if (b >= 1e6) return `${(b / 1e6).toFixed(1)} MB`;
  if (b >= 1e3) return `${Math.round(b / 1e3)} KB`;
  return `${b} B`;
}
export const fmtCredits = (c) => {
  const n = Number(c) || 0;
  return n >= 10 ? n.toFixed(1) : n.toFixed(2);
};
export const peso = (n) => `₱${Math.round(Number(n) || 0).toLocaleString('en-US')}`;
export const pct = (part, whole) => (whole ? Math.round((part / whole) * 100) : 0);

// ============================================================
// The audit log, in words
// ============================================================

// Where each kind of record lives: the area chip, and the page "Open" goes to.
export const AREAS = [
  { key: 'giving', label: 'Giving', section: 'giving-management' },
  { key: 'events', label: 'Events', section: 'events' },
  { key: 'people', label: 'People & roles', section: 'user-management' },
  { key: 'publishing', label: 'Publishing', section: 'news-management' },
  { key: 'joy', label: 'Joy’s Knowledge', section: 'joy-ai' },
  { key: 'settings', label: 'Settings', section: 'system-config' },
  { key: 'downloads', label: 'Downloads', section: null },
  { key: 'other', label: 'Other', section: null },
];
const AREA_OF = {
  giving: 'giving', payment_method: 'giving', giving_campaign: 'giving',
  event: 'events', event_registration: 'events', event_committee: 'events', committee_task: 'events',
  committee_assignment: 'events', committee_contribution: 'events', apparel_item: 'events', apparel_order: 'events', accommodation: 'events',
  user: 'people', care: 'people', isom_inquiry: 'people', visit_request: 'people',
  news_article: 'publishing', sermons: 'publishing', service_video: 'publishing', live_stream: 'publishing', developers: 'publishing', announcement: 'publishing',
  joy_knowledge: 'joy',
  system_setting: 'settings', rfid_card: 'settings', branding: 'settings', permissions: 'settings',
  report: 'downloads',
};
export const areaOf = (resource) => AREA_OF[String(resource || '').toLowerCase()] || 'other';
export const areaInfo = (key) => AREAS.find((a) => a.key === key) || AREAS[AREAS.length - 1];

// The kind of change, from the action's own words. First match wins, so the
// narrow words come before the wide ones ("unpublish" before "publish").
const VERBS = [
  [/export|download/, 'Downloaded', 'idle'],
  [/unpublish/, 'Unpublished', 'info'],
  [/soft_delete|delete|purge/, 'Deleted', 'bad'],
  [/remove|revoke/, 'Removed', 'bad'],
  [/deactivat/, 'Switched off', 'bad'],
  [/refund/, 'Refunded', 'bad'],
  [/cancel/, 'Cancelled', 'bad'],
  [/register/, 'Registered', 'ok'],
  [/role/, 'Role changed', 'info'],
  [/creat|^add|_add|added|insert|^new/, 'Created', 'ok'],
  [/publish/, 'Published', 'ok'],
  [/restore|activat|found/, 'Restored', 'ok'],
  [/confirm|approve|verif|accept|claim|(^|_)sign(ed)?($|_)/, 'Confirmed', 'soon'],
  [/update|edit|save|change|set|reorder|position|settings|mark|move|rename|toggle|write|exempt|lost/, 'Changed', 'info'],
];
export function verbOf(action) {
  const a = String(action || '').toLowerCase();
  const hit = VERBS.find(([re]) => re.test(a));
  if (hit) return { verb: hit[1], tone: hit[2] };
  const words = a.replace(/_/g, ' ').trim();
  return { verb: words ? words[0].toUpperCase() + words.slice(1) : 'Changed', tone: 'idle' };
}

const humanKey = (k) => {
  const w = String(k).replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().trim();
  return w ? w[0].toUpperCase() + w.slice(1) : '';
};
const plain = (v) => (v === null || v === undefined ? '' : (typeof v === 'object' ? '' : String(v)));

/** The record's own words: a details string as it is, an object as "Title: x · Amount: y". */
export function detailsText(details) {
  if (details === null || details === undefined) return '';
  if (typeof details === 'string') {
    // Some rows hold a JSON string of an object.
    const t = details.trim();
    if (/^[{[]/.test(t)) { try { return detailsText(JSON.parse(t)); } catch { /* plain text after all */ } }
    return t;
  }
  if (typeof details !== 'object') return String(details);
  for (const k of ['message', 'summary', 'text', 'description']) if (typeof details[k] === 'string' && details[k].trim()) return details[k].trim();
  return Object.entries(details)
    .filter(([k, v]) => plain(v) !== '' && !/^(id|.*_id|token|password)$/i.test(k))
    .slice(0, 4)
    .map(([k, v]) => `${humanKey(k)}: ${plain(v)}`)
    .join(' · ');
}

/** What changed, for the details panel: before -> after where the row says, else its fields. */
export function detailsChanges(details) {
  let d = details;
  if (typeof d === 'string' && /^\s*[{[]/.test(d)) { try { d = JSON.parse(d); } catch { return []; } }
  if (!d || typeof d !== 'object' || Array.isArray(d)) return [];
  const before = d.before || d.old || d.from;
  const after = d.after || d.new || d.to;
  if (before && after && typeof before === 'object' && typeof after === 'object') {
    return [...new Set([...Object.keys(before), ...Object.keys(after)])]
      .filter((k) => plain(before[k]) !== plain(after[k]))
      .slice(0, 12)
      .map((k) => ({ field: humanKey(k), from: plain(before[k]) || '—', to: plain(after[k]) || '—' }));
  }
  return Object.entries(d)
    .filter(([k, v]) => plain(v) !== '' && !/^(token|password)$/i.test(k))
    .slice(0, 12)
    .map(([k, v]) => ({ field: humanKey(k), from: '', to: plain(v) }));
}

// "Joy's Knowledge: added ..." - the area chip already says where.
const AREA_PREFIX = /^(joy['’]s knowledge|news|sermons?|live( stream)?|events?|giving|developers|service videos?)\s*:\s*/i;
const upperFirst = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const SYSTEM_NAMES = new Set(['', 'system', 'unknown', 'public']);

/**
 * One audit_logs row as the page shows it. The row may carry actor_name and
 * actor_role (looked up by /api/admin/audit-logs from user_id): many routes
 * save the id but not the name, and those used to show as "System".
 */
export function formatAuditEntry(row) {
  const at = row.created_at;
  const day = manilaDay(at);
  const raw = detailsText(row.details);
  const area = areaOf(row.resource);
  const { verb, tone } = verbOf(row.action);
  let who = String(row.user_name || '').trim();
  let role = row.actor_role || '';
  if (SYSTEM_NAMES.has(who.toLowerCase())) who = '';
  if (!who && row.actor_name) who = row.actor_name;
  // Someone signing themselves up on the website: no account did it, but the
  // sentence names them.
  if (!who && /register/i.test(row.action || '')) {
    const m = raw.match(/^(.{2,60}?)\s+registered\s+for\b/i);
    if (m) { who = m[1]; role = role || 'Signed up on the website'; }
  }
  if (!who) { who = 'System'; role = role || 'Automatic, with no one signed in'; }
  const text = upperFirst(raw.replace(AREA_PREFIX, '')) || `${verb} ${humanKey(row.resource || 'a record').toLowerCase()}`;
  const test = /\[test\]/i.test(raw) || /^(test|mock)\b/i.test(who);
  return {
    id: String(row.id),
    at,
    day,
    time: manilaTime(at),
    who,
    whoId: row.user_id || null,
    role,
    area,
    areaLabel: areaInfo(area).label,
    section: areaInfo(area).section,
    verb,
    tone,
    text,
    test,
    action: row.action || '',
    resource: row.resource || '',
    resourceId: row.resource_id || '',
    changes: detailsChanges(row.details),
    ip: row.ip_address || '',
  };
}

// The quoted title in a sentence: 'Created event "Youth Camp"' -> Youth Camp.
const quoted = (text) => (String(text).match(/["“]([^"”]{2,80})["”]/) || [])[1] || '';

/**
 * Runs of the same person changing the same kind of record within minutes of
 * each other become one line ("created and deleted ... 5 times"). Only
 * neighbours in the list join a run, so nothing in between is hidden.
 * Returns items: { kind: 'one', entry } | { kind: 'group', id, entries, ... }.
 */
export function groupRepeats(entries, { minRun = 4, gapMin = 15 } = {}) {
  const out = [];
  let run = [];
  const flush = () => {
    if (run.length >= minRun) {
      const counts = {};
      run.forEach((e) => { counts[e.verb] = (counts[e.verb] || 0) + 1; });
      const parts = Object.entries(counts).map(([v, n]) => `${v.toLowerCase()} ${n} ${n === 1 ? 'time' : 'times'}`);
      // The record's name only when the whole run is about the same one.
      const titles = [...new Set(run.map((e) => quoted(e.text)))];
      const title = titles.length === 1 ? titles[0] : '';
      const first = run[run.length - 1];
      const last = run[0];
      out.push({
        kind: 'group',
        id: `g-${last.id}`,
        entries: run,
        who: last.who,
        area: last.area,
        areaLabel: last.areaLabel,
        day: last.day,
        time: first.time,
        timeTo: last.time,
        test: run.every((e) => e.test),
        title,
        summary: `${upperFirst(parts.join(', '))}${title ? ` · ${title}` : ''}`,
      });
    } else {
      run.forEach((entry) => out.push({ kind: 'one', entry }));
    }
    run = [];
  };
  entries.forEach((e) => {
    const prev = run[run.length - 1];
    const joins = prev && prev.who === e.who && prev.resource === e.resource && prev.day === e.day
      && Math.abs(Date.parse(prev.at) - Date.parse(e.at)) <= gapMin * 60000;
    if (!joins) flush();
    run.push(e);
  });
  flush();
  return out;
}

/**
 * The entries that need a look, by rule (never by the AI): many deletes by
 * one person in a few minutes, and changes to who can do what - roles,
 * permissions, accounts switched off, security settings, Super Admin cards.
 * Test data is never flagged. Returns Map(id -> reason).
 */
export function auditFlags(entries) {
  const flags = new Map();
  const real = entries.filter((e) => !e.test);
  real.forEach((e) => {
    const a = `${e.action} ${e.resource}`.toLowerCase();
    if (e.area === 'people' && /role|permission|deactivat|delete|reset/.test(a)) flags.set(e.id, 'Changes who can do what');
    else if (/permission/.test(a)) flags.set(e.id, 'Changes who can do what');
    else if (/super_access/.test(a)) flags.set(e.id, 'A Super Admin access card changed');
    // Branding, texts and pictures are everyday settings; access and maintenance are not.
    else if (e.resource === 'system_setting' && /maintenance|access|password|permission|security|sign.?in|login|session/i.test(`${e.text} ${e.action}`)) flags.set(e.id, 'A security setting changed');
  });
  // Five or more deletes by one person inside 15 minutes.
  const byWho = new Map();
  real.filter((e) => e.tone === 'bad').forEach((e) => {
    const list = byWho.get(e.who) || [];
    list.push(e);
    byWho.set(e.who, list);
  });
  byWho.forEach((list) => {
    const sorted = [...list].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    for (let i = 0; i < sorted.length; i += 1) {
      let j = i;
      while (j + 1 < sorted.length && Date.parse(sorted[j + 1].at) - Date.parse(sorted[i].at) <= 15 * 60000) j += 1;
      if (j - i + 1 >= 5) {
        for (let k = i; k <= j; k += 1) flags.set(sorted[k].id, `${sorted[i].who} deleted ${j - i + 1} things within 15 minutes`);
      }
    }
  });
  return flags;
}

/** What Joy is told about a stretch of the log: counts, people, flags, and the real changes in words. */
export function auditFacts(entries, { days = 7, today = manilaDay() } = {}) {
  const flags = auditFlags(entries);
  const real = entries.filter((e) => !e.test);
  const count = (list, key) => {
    const m = {};
    list.forEach((e) => { const k = key(e); m[k] = (m[k] || 0) + 1; });
    return Object.entries(m).sort((a, b) => b[1] - a[1]).map(([name, n]) => ({ name, changes: n }));
  };
  const groups = groupRepeats(entries).filter((g) => g.kind === 'group');
  return {
    days,
    today,
    changes: entries.length,
    changesToday: entries.filter((e) => e.day === today).length,
    testChanges: entries.length - real.length,
    realChanges: real.length,
    deletes: entries.filter((e) => e.tone === 'bad').length,
    byArea: count(entries, (e) => e.areaLabel),
    byPerson: count(entries, (e) => e.who).slice(0, 8),
    needALook: [...new Set([...flags.values()])].map((why) => ({ why, entries: [...flags.values()].filter((w) => w === why).length })),
    repeatedRuns: groups.slice(0, 5).map((g) => ({ who: g.who, what: g.summary, entries: g.entries.length, day: g.day, from: g.time, to: g.timeTo, test: g.test })),
    realChangesInWords: real.slice(0, 25).map((e) => ({ when: `${shortDay(e.day)} ${e.time}`, who: e.who, area: e.areaLabel, what: e.text, kind: e.verb })),
  };
}

// ============================================================
// Joy's numbers
// ============================================================

/**
 * True when every number Joy wrote is one of the numbers she was given (or a
 * small one, which is usually a word like "one" written as a digit, a day of
 * the month or a count she can see at a glance). A summary goes to the
 * pastors, so a number she made up sends the page back to the plain-words
 * version instead.
 */
export function numbersCheck(text, facts) {
  const seen = new Set();
  const walk = (s) => (String(s).match(/\d[\d,]*(?:\.\d+)?/g) || []).forEach((n) => {
    const v = Number(n.replace(/,/g, ''));
    if (Number.isFinite(v)) { seen.add(v); seen.add(Math.round(v)); seen.add(Number(v.toFixed(1))); seen.add(Number(v.toFixed(2))); }
  });
  walk(JSON.stringify(facts));
  const used = (String(text).match(/\d[\d,]*(?:\.\d+)?/g) || []).map((n) => Number(n.replace(/,/g, '')));
  return used.every((v) => !Number.isFinite(v) || v <= 12 || seen.has(v) || seen.has(Math.round(v)));
}

/** A model's JSON answer, read leniently: the outermost {...} in its text. */
export function readJsonReply(text) {
  const raw = String(text || '');
  const a = raw.indexOf('{');
  const b = raw.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(raw.slice(a, b + 1)); } catch { return null; }
}

export const cleanReply = (s, max = 1500) => String(s || '').replace(/<[^>]*>/g, '').replace(/\*\*/g, '').trim().slice(0, max);
