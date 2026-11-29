// Chat: the rules the browser and the server share.
//
// The word check here decides what Joy says while someone types, and the
// server runs the same check before saving, so an unkind message cannot be
// sent by skipping the page. It is a short, deliberate list: insults and
// swearing (blocked until reworded) and words about wanting to die (Joy cares
// for the person and tells the pastors). Ordinary words like "hang out" or
// "His death and resurrection" are left alone on purpose.

export const CHAT_LIMITS = { text: 2000, details: 1000, note: 1000, pollQuestion: 200, pollOption: 80, pollOptions: 4 };

export const REACTIONS = ['💛', '🙏', '🔥', '😂', '👍'];

const ABUSIVE = [
  'fuck', 'f\\*ck', 'f\\*\\*k', 'fck', 'fuk', 'fucking', 'shit', 'sh\\*t', 'bitch', 'b\\*tch', 'asshole', 'a\\*\\*hole', 'a-hole',
  'bastard', 'dumbass', 'dumb ass', 'stupid', 'idiot', 'moron', 'shut up', 'hate you', 'damn you', 'kys',
  'putangina', 'putang ina', 'tangina', 'puta', 'gago', 'gaga', 'bobo', 'tanga', 'tarantado', 'ulol', 'leche', 'bwisit',
  'yawa', 'buang', 'piste', 'pisti', 'bugok', 'imbisil', 'hayop ka', 'animal ka',
];
const HARMFUL = [
  'kill myself', 'killing myself', 'want to die', 'wanna die', 'deserve to die', 'end my life', 'end it all', 'suicide', 'suicidal',
  'self harm', 'self-harm', 'hurt myself', 'cut myself', 'no reason to live', 'no point living', 'why am i alive', 'kms', 'ctb',
  'better off dead', 'gusto ko nang mamatay', 'gusto ko na mamatay', 'magpakamatay', 'mamatay na lang',
];
const pattern = (list) => new RegExp(`(^|[^a-z0-9])(${list.join('|')})(?=$|[^a-z0-9])`, 'i');
const RX_ABUSIVE = pattern(ABUSIVE);
const RX_HARMFUL = pattern(HARMFUL);

/** 'harmful' (words about wanting to die), 'abusive' (insults, swearing) or null. */
export function checkWords(text) {
  const t = String(text || '');
  if (!t.trim()) return null;
  if (RX_HARMFUL.test(t)) return 'harmful';
  if (RX_ABUSIVE.test(t)) return 'abusive';
  return null;
}

/** Where the first unkind word is, to highlight it: { start, end } or null. */
export function unkindSpan(text) {
  const m = String(text || '').match(RX_ABUSIVE);
  if (!m) return null;
  const start = m.index + m[1].length;
  return { start, end: start + m[2].length };
}

// Joy's kinder ways to say it.
export const KIND_WORDS = [
  'I’m upset right now. Can we talk about it later?',
  'Sorry, that came out wrong. What I mean is…',
  'I need a moment. Let’s talk calmly tomorrow.',
];

export const REPORT_KINDS = [
  { key: 'hurt', icon: 'fa-heart-crack', label: 'Someone sent me something hurtful' },
  { key: 'member', icon: 'fa-flag', label: 'A member is acting wrongly' },
  { key: 'broken', icon: 'fa-screwdriver-wrench', label: 'Something isn’t working' },
  { key: 'help', icon: 'fa-hands-praying', label: 'I need help or prayer' },
];
export const reportKind = (key) => REPORT_KINDS.find((k) => k.key === key) || REPORT_KINDS[0];

// What Joy offers when someone writes about wanting to die.
export const CRISIS_LINE = 'NCMH Crisis Hotline: 1553, free, any time.';
export const CARE_VERSE = { ref: 'Psalm 34:18', text: 'The LORD is close to the brokenhearted and saves those who are crushed in spirit.' };
export const careOpener = (first) => `Hi ${first}, I’ve been thinking about you today. How are you holding up? I’m here, no pressure. 💛`;

// Verses to share from the chat (NIV), with the dashboard's verse of the day added in front.
export const CHAT_VERSES = [
  { ref: 'Psalm 100:2', text: 'Worship the LORD with gladness; come before him with joyful songs.' },
  { ref: 'Philippians 4:6', text: 'Do not be anxious about anything, but in every situation, by prayer and petition, with thanksgiving, present your requests to God.' },
  { ref: 'Joshua 1:9', text: 'Be strong and courageous. Do not be afraid; do not be discouraged, for the LORD your God will be with you wherever you go.' },
  { ref: 'Lamentations 3:22–23', text: 'Because of the LORD’s great love we are not consumed, for his compassions never fail. They are new every morning; great is your faithfulness.' },
  { ref: 'Psalm 34:18', text: 'The LORD is close to the brokenhearted and saves those who are crushed in spirit.' },
  { ref: 'Numbers 6:24–26', text: 'The LORD bless you and keep you; the LORD make his face shine on you and be gracious to you; the LORD turn his face toward you and give you peace.' },
];

// ---- Ministry groups ----
// A group per ministry (its key is the ministry's name, as saved on accounts)
// and one for the pastors.
export const PASTORS_GROUP = 'pastors';
const GROUP_LOOK = {
  'praise and worship': { icon: 'fa-music', hue: 42, label: 'Praise & Worship' },
  media: { icon: 'fa-camera', hue: 268, label: 'Media Team' },
  ashers: { icon: 'fa-door-open', hue: 330, label: 'Ushering' },
  ushers: { icon: 'fa-door-open', hue: 330, label: 'Ushering' },
  youth: { icon: 'fa-bolt', hue: 150 },
  'youth ministry': { icon: 'fa-bolt', hue: 150 },
  'kids church': { icon: 'fa-children', hue: 18 },
  'prayer team': { icon: 'fa-hands-praying', hue: 95 },
  [PASTORS_GROUP]: { icon: 'fa-hand-holding-heart', hue: 335, label: 'Pastors' },
};
export function groupLook(key) {
  const look = GROUP_LOOK[String(key || '').toLowerCase()] || {};
  let hue = look.hue;
  if (hue == null) { hue = 0; for (const ch of String(key)) hue = (hue * 31 + ch.charCodeAt(0)) % 360; }
  return { icon: look.icon || 'fa-people-group', hue, label: look.label || String(key) };
}

/** A ministry's name as people say it (the list spells Ushering "Ashers"). */
export const ministryLabel = (name) => (name ? groupLook(name).label : '');

// ---- Small helpers ----
export const firstName = (name) => String(name || '').replace(/^(Pastor|Ptr\.?|Rev\.?)\s+/i, '').trim().split(/\s+/)[0] || '';
export const initials = (name) => String(name || '').replace(/^(Pastor|Ptr\.?|Rev\.?)\s+/i, '').trim().split(/\s+/).map((w) => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase() || '?';
export function nameHue(id) {
  let h = 0;
  for (const ch of String(id || '')) h = (h * 33 + ch.charCodeAt(0)) % 360;
  return h;
}

const TZ = 'Asia/Manila';
const ymd = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d);
/** "Today", "Yesterday", "Mon", or "Nov 12" for a message's day divider. */
export function dayLabel(iso, now = Date.now()) {
  const d = new Date(iso);
  const day = ymd(d);
  if (day === ymd(new Date(now))) return 'Today';
  if (day === ymd(new Date(now - 864e5))) return 'Yesterday';
  if (now - d.getTime() < 6 * 864e5) return d.toLocaleDateString('en-US', { timeZone: TZ, weekday: 'long' });
  return d.toLocaleDateString('en-US', { timeZone: TZ, month: 'short', day: 'numeric' });
}
export const timeLabel = (iso) => new Date(iso).toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
/** For the list: the time today, else "Yesterday", the weekday or the date. */
export function shortWhen(iso, now = Date.now()) {
  if (!iso) return '';
  const label = dayLabel(iso, now);
  if (label === 'Today') return timeLabel(iso);
  return label.length > 9 ? label.slice(0, 3) : label;
}
export function lastSeenLabel(iso, now = Date.now()) {
  if (!iso) return 'a while ago';
  const mins = Math.round((now - Date.parse(iso)) / 60000);
  if (mins < 60) return `${Math.max(1, mins)} min ago`;
  if (mins < 24 * 60) return `${Math.round(mins / 60)} hours ago`;
  return dayLabel(iso, now).toLowerCase();
}
