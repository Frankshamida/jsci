// Joy AI: what the browser and the server both need.
//
//   settings     what the Super Admin sets in Dashboard > Joy AI (kept in
//                system_settings under JOY_SETTINGS_KEY) and their defaults
//   audiences    who Joy may use a document for, and which an account reads
//   starters     the "Try asking" cards under Joy's greeting, by page and role
//   pages        the dashboard pages Joy can send someone to
//
// Joy herself: components/joy/JoyGuide (the dashboard), app/page.js (the
// homepage), app/api/ai/chat + lib/joyAiServer (the server side).

import { getUserRoles } from '@/lib/permissions';

export const JOY_SETTINGS_KEY = 'joy_settings';

export const TONES = [
  { key: 'warm', label: 'Warm and brief', prompt: 'Be warm, plain and brief.' },
  { key: 'detail', label: 'Friendly and detailed', prompt: 'Be friendly, and give a little more detail and the steps when they help.' },
  { key: 'formal', label: 'Formal', prompt: 'Be courteous and formal, and brief.' },
];
export const LANGUAGES = ['English', 'Tagalog', 'Cebuano'];
export const KEEP_DAYS = [30, 90, 365];

export const DEFAULT_JOY_SETTINGS = {
  home: true, // Joy on the homepage
  dash: true, // Joy in the dashboard
  tone: 'warm',
  len: 4, // the longest answer, in sentences (the dashboard)
  langs: [...LANGUAGES],
  perDay: 40, // questions per person a day
  memPages: true, // the conversation follows the person between pages
  memAccount: true, // Joy is told who is asking
  memNotes: false, // people may ask Joy to remember things
  keepDays: 90,
  starters: {}, // page -> [question], when the Super Admin changed them
};

const clampInt = (v, lo, hi, d) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};
const cleanQuestion = (q) => String(q || '').replace(/\s+/g, ' ').trim().slice(0, 80);

export function normalizeJoySettings(raw) {
  let v = raw;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { v = null; } }
  const s = { ...DEFAULT_JOY_SETTINGS, ...(v && typeof v === 'object' ? v : {}) };
  const starters = {};
  Object.entries(s.starters && typeof s.starters === 'object' ? s.starters : {}).forEach(([page, list]) => {
    if (!/^[a-z-]{2,40}$/.test(page) || !Array.isArray(list)) return;
    const qs = [...new Set(list.map(cleanQuestion).filter(Boolean))].slice(0, 4);
    if (qs.length) starters[page] = qs;
  });
  return {
    home: s.home !== false,
    dash: s.dash !== false,
    tone: TONES.some((t) => t.key === s.tone) ? s.tone : 'warm',
    len: clampInt(s.len, 2, 6, 4),
    // English always: it is what she falls back to.
    langs: Array.isArray(s.langs) ? LANGUAGES.filter((l) => l === 'English' || s.langs.includes(l)) : [...LANGUAGES],
    perDay: clampInt(s.perDay, 5, 300, 40),
    memPages: s.memPages !== false,
    memAccount: s.memAccount !== false,
    memNotes: s.memNotes === true,
    keepDays: KEEP_DAYS.includes(Number(s.keepDays)) ? Number(s.keepDays) : 90,
    starters,
  };
}

// What a browser may know of the settings (all of it is harmless; this is
// the shape the dashboard and the homepage read).
export const publicJoySettings = (s) => ({
  home: s.home, dash: s.dash, memPages: s.memPages, memAccount: s.memAccount, memNotes: s.memNotes, starters: s.starters,
});

// ---- Who Joy may use a document for ----
export const AUDIENCES = [
  { key: 'everyone', label: 'Everyone', hint: 'Visitors on the homepage too' },
  { key: 'members', label: 'Members', hint: 'Anyone signed in to the church' },
  { key: 'leaders', label: 'Leaders', hint: 'Ministry Members, Pastors and Admins' },
];
export const isAudience = (a) => AUDIENCES.some((x) => x.key === a);

const LEADER_ROLES = ['Ministry Member', 'Song Leader', 'Leader', 'Pastor', 'Admin', 'Super Admin'];
const MEMBER_ROLES = ['Church Member', 'Member', ...LEADER_ROLES];

// The audiences an account reads: a visitor (no account) and a Guest read
// what is for everyone; a member also what is for members; a leader all.
export function audiencesFor(user) {
  if (!user) return ['everyone'];
  const roles = getUserRoles(user);
  if (roles.some((r) => LEADER_ROLES.includes(r))) return ['everyone', 'members', 'leaders'];
  if (roles.some((r) => MEMBER_ROLES.includes(r))) return ['everyone', 'members'];
  return ['everyone'];
}

// ---- The dashboard pages Joy names, and can send someone to ----
export const JOY_PAGES = {
  home: 'Home', live: 'Live', messages: 'Chat', 'community-hub': 'Community Hub', events: 'Events',
  'community-events': 'Community Events', announcements: 'Announcements', 'praise-worship': 'Praise & Worship',
  'create-lineup': 'Assign Lineup', 'song-playlist': 'Song Playlist', 'ministry-meetings': 'Ministry Meetings',
  'weekly-schedule': 'Weekly Schedule', recordings: 'Recordings', sermons: 'Sermons', 'joyful-cares': 'Joyful Cares', 'my-bookings': 'My bookings', 'book-a-service': 'Book a service', 'pastor-bookings': 'Bookings', 'my-calendar': 'My Calendar', 'my-availability': 'My availability',
  give: 'Give', 'giving-management': 'Giving', 'bible-reader': 'Bible Reader', 'my-profile': 'My Profile',
  'user-management': 'User Management', 'visit-requests': 'First-time Visitors', 'social-media': 'Social Media',
  'joy-ai': 'Joy AI', 'system-config': 'System Configuration', reports: 'Reports',
};
// Names too common to mean the page ("at home").
const NOT_MATCHED = new Set(['home']);

// The pages an answer names, in the order it names them: [section].
export function pagesNamedIn(text) {
  const t = String(text || '');
  return Object.entries(JOY_PAGES)
    .filter(([key]) => !NOT_MATCHED.has(key))
    .map(([key, label]) => ({ key, at: t.search(new RegExp(`(^|[^A-Za-z])${label.replace(/[.*+?^${}()|[\]\\&]/g, '\\$&')}(?![A-Za-z])`)) }))
    .filter((p) => p.at >= 0)
    .sort((a, b) => a.at - b.at)
    .map((p) => p.key);
}

// ---- "Try asking": the starters under Joy's greeting ----
// [question, hint, Font Awesome icon]
const S = (q, hint, icon) => ({ q, hint, icon });
const PROFILE = S('How do I update my profile?', 'Photo, birthday, verse', 'fa-user-pen');
const VERSE = S('Show me today’s verse', 'A word for today', 'fa-book-bible');
const TITHES = S('How do I give my tithes?', 'Tithes & Offering', 'fa-hand-holding-heart');
const WEEK = S('What’s happening at church this week?', 'Services and events', 'fa-calendar-days');
const SERVE = S('When do I serve next?', 'Your lineups', 'fa-music');

// Which set of Home starters a person gets.
export function starterRole(user) {
  const roles = getUserRoles(user || {});
  if (roles.includes('Pastor')) return 'pastor';
  if (roles.includes('Admin') || roles.includes('Super Admin')) return 'admin';
  if (roles.some((r) => ['Ministry Member', 'Song Leader', 'Leader'].includes(r))) return 'ministry';
  return 'member';
}

const DEFAULT_STARTERS = {
  home: {
    member: [WEEK, VERSE, TITHES, PROFILE],
    ministry: [WEEK, SERVE, VERSE, PROFILE],
    pastor: [WEEK, S('How do I follow up a prayer request?', 'Joyful Cares', 'fa-hands-praying'), SERVE, PROFILE],
    admin: [WEEK, S('How do I confirm a gift?', 'Giving', 'fa-receipt'), S('How do I add a new member?', 'User Management', 'fa-user-plus'), PROFILE],
  },
  live: [S('When is the next live service?', 'Sundays', 'fa-tower-broadcast'), S('How do I send hearts and chat?', 'During the service', 'fa-heart'), S('Where can I watch past services?', 'Past Sundays and Midweek', 'fa-clock-rotate-left'), TITHES],
  messages: [S('How do I report something?', 'Only the Super Admin sees it', 'fa-flag'), S('Where are my ministry groups?', 'The Groups tab', 'fa-users'), S('What do you check before I send?', 'Kind words', 'fa-shield-heart'), S('Show me around Chat', 'A 4-step tour', 'fa-route')],
  events: [S('What events can I register for?', 'Coming up', 'fa-calendar-check'), S('How do I pay for an event?', 'GCash, Maya, bank', 'fa-money-bill-wave'), S('Where is my ticket?', 'Your QR', 'fa-qrcode'), WEEK],
  'community-events': [S('What events can I register for?', 'Coming up', 'fa-calendar-check'), S('How do I create my own event?', 'My Events', 'fa-calendar-plus'), WEEK],
  'praise-worship': [SERVE, S('How do I ask for a substitute?', 'Can’t make it', 'fa-right-left'), S('Where are the practice recordings?', 'Recordings', 'fa-microphone-lines'), S('What songs are in my next lineup?', 'Songs', 'fa-list-ol')],
  'create-lineup': [S('How do I plot this month’s lineups?', 'Monthly Planner', 'fa-table-cells'), S('How do I add songs to a lineup?', 'Songs', 'fa-music'), SERVE],
  'joyful-cares': [S('How do I take a care note?', 'Follow up', 'fa-hand-holding-heart'), S('How do I follow up a prayer request?', 'Joyful Cares', 'fa-hands-praying'), S('Give me a verse to encourage someone', 'Bible', 'fa-book-bible'), S('How do I message someone privately?', 'Chat', 'fa-comment')],
  give: [S('How do I give by GCash?', 'Step by step', 'fa-mobile-screen'), S('Where is my receipt?', 'My giving', 'fa-receipt'), S('Is my giving private?', 'Who sees it', 'fa-lock'), S('What’s the difference between tithes and offering?', 'Tithes or offering', 'fa-scale-balanced')],
  'bible-reader': [S('Explain John 3:16 simply', 'In plain words', 'fa-lightbulb'), S('Find verses about peace', 'Topics', 'fa-dove'), S('Make me a 7-day reading plan', 'Day by day', 'fa-list-check'), VERSE],
  sermons: [S('Where is last Sunday’s sermon?', 'Sermons', 'fa-book-open'), S('How do I take notes on a sermon?', 'Notes', 'fa-pen'), VERSE],
  'my-profile': [S('Who can see my profile?', 'Privacy', 'fa-eye'), S('How do I change my password?', 'Security', 'fa-key'), S('How do I change my ministry?', 'Ministries', 'fa-people-group')],
  'joy-ai': [S('What documents should I give you?', 'Joy’s Knowledge', 'fa-file-lines'), S('How do I answer an unanswered question?', 'Unanswered', 'fa-circle-question')],
};
const FALLBACK = [S('What can I do on this page?', 'This page', 'fa-circle-question'), WEEK, PROFILE];
const GENERIC_ICON = 'fa-comment-dots';

// The starters for a page: the Super Admin's own, else the suggested ones.
export function startersFor(section, user, settings) {
  const set = DEFAULT_STARTERS[section];
  const defaults = !set ? FALLBACK : Array.isArray(set) ? set : (set[starterRole(user)] || set.member);
  const own = settings?.starters?.[section];
  if (!own?.length) return defaults.slice(0, 4);
  const known = new Map(Object.values(DEFAULT_STARTERS).flatMap((v) => (Array.isArray(v) ? v : Object.values(v).flat())).concat(FALLBACK).map((x) => [x.q, x]));
  return own.slice(0, 4).map((q) => known.get(q) || S(q, '', GENERIC_ICON));
}

// The suggested starters of every page, for Dashboard > Joy AI > Starters.
export const STARTER_PAGES = Object.keys(DEFAULT_STARTERS);
export const suggestedStarters = (section) => {
  const set = DEFAULT_STARTERS[section];
  if (!set) return FALLBACK.map((x) => x.q);
  return (Array.isArray(set) ? set : set.ministry).map((x) => x.q);
};

// ---- The documents worth giving Joy (Dashboard > Joy AI > Knowledge) ----
export const SUGGESTED_DOCS = [
  { title: 'How to use SanctuaryHub · Members', words: ['member'], audience: 'members' },
  { title: 'How to use SanctuaryHub · Ministry', words: ['ministry', 'song leader', 'lineup'], audience: 'leaders' },
  { title: 'How to use SanctuaryHub · Pastors', words: ['pastor'], audience: 'leaders' },
  { title: 'How to use SanctuaryHub · Admins', words: ['admin'], audience: 'leaders' },
  { title: 'Church FAQ', words: ['faq', 'frequently'], audience: 'everyone' },
  { title: 'What we believe', words: ['believe', 'statement of faith', 'doctrine'], audience: 'everyone' },
  { title: 'Ministries and how to join', words: ['ministries', 'join'], audience: 'everyone' },
  { title: 'Giving FAQ', words: ['giving', 'tithe'], audience: 'everyone' },
  { title: 'Events FAQ', words: ['event'], audience: 'everyone' },
  { title: 'Policies', words: ['policy', 'policies', 'privacy', 'child'], audience: 'everyone' },
];
// Is one of them there? A title that carries any of its words counts.
export const hasSuggested = (s, docs) => docs.some((d) => s.words.some((w) => String(d.title || '').toLowerCase().includes(w)));

// ---- Questions Joy could not answer ----
// The same question asked two ways counts once: "Is there parking?" and
// "is there parking??" are one row.
export const questionKey = (q) => String(q || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
export const UNSURE_MARK = '[[unsure]]';
export const stripUnsure = (text) => {
  const t = String(text || '');
  const unsure = /\[\[\s*unsure\s*\]\]/i.test(t);
  return { text: t.replace(/\s*\[\[\s*unsure\s*\]\]\s*/gi, ' ').trim(), unsure };
};

// ---- "Remember ..." ----
// What a person says when they want Joy to keep something: English, Tagalog
// ("tandaan mo") and Cebuano ("hinumdumi").
export function rememberRequest(text) {
  const m = String(text || '').trim().match(/^(?:please\s+|pls\s+)?(?:remember|tandaan(?:\s+mo)?|hinumdumi)\b[\s:,-]*(?:that\s+|na\s+|nga\s+)?([\s\S]+)$/i);
  return m ? m[1].trim().replace(/[.!]+$/, '') : null;
}
// Kept out of notes: passwords and codes, long numbers (accounts, cards,
// phones), money amounts.
export function noteProblem(note) {
  const n = String(note || '').trim();
  if (n.length < 3) return 'Tell me a little more of what to remember.';
  if (n.length > 200) return 'That’s a lot to remember. Keep it to one short sentence.';
  if (/\b(password|passcode|pin|otp|code)\b/i.test(n)) return 'I don’t keep passwords or codes. Keep those safe yourself.';
  if (/\d[\d\s-]{5,}\d/.test(n)) return 'I don’t keep long numbers, like account or phone numbers.';
  if (/(₱|php|peso|\$)\s*\d/i.test(n)) return 'I don’t keep money details.';
  return null;
}
