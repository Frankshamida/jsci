// The site's public pages, and a guess at which one somebody meant.
//
// The 404 page (components/errors/NotFoundView) reads the address that
// matched nothing - /children-minitsry - and offers the closest real pages:
// "minitsry" is one letter swap from "ministry", so it points at Ministries,
// ISOM and the Ministry app. Joy's box on the same page uses the same guess
// for a question typed in words.
//
// Pure: no React, no fetch. `keys` are the words a page answers to - its
// name, what people call it, and the typos worth catching by meaning rather
// than spelling (a "kids" page is the Ministries section).

export const SITE_PAGES = [
  { path: '/', name: 'Home', short: 'Home', keys: ['home', 'main', 'index', 'church', 'jsci', 'joyful', 'sound'] },
  { path: '/#ministries', name: 'Ministries', short: 'Ministries', keys: ['ministries', 'ministry', 'children', 'kids', 'youth', 'choir', 'music', 'dance', 'dancers', 'ushers', 'usher', 'media', 'serve', 'volunteer', 'worship'] },
  { path: '/sunday-service', name: 'Sunday service', short: 'Sunday', keys: ['sunday', 'service', 'services', 'watch', 'live', 'stream', 'sermon', 'tithes', 'offering'] },
  { path: '/midweek', name: 'Midweek service', short: 'Midweek', keys: ['midweek', 'friday', 'bible', 'study', 'wednesday'] },
  { path: '/#news', name: 'Events', short: 'Events', keys: ['events', 'event', 'calendar', 'upcoming', 'activities', 'register', 'registration'] },
  { path: '/news', name: 'News', short: 'News', keys: ['news', 'announcement', 'announcements', 'article', 'articles', 'updates', 'blog'] },
  { path: '/#plan-visit', name: 'Plan a visit', short: 'Visit us', keys: ['visit', 'plan', 'first', 'newcomer', 'guest', 'schedule', 'time', 'times'] },
  { path: '/#location', name: 'Location', short: 'Location', keys: ['location', 'address', 'map', 'directions', 'where', 'cebu'] },
  { path: '/#pastors', name: 'Our pastors', short: 'Pastors', keys: ['pastor', 'pastors', 'leaders', 'shepherd'] },
  { path: '/#about', name: 'Who we are', short: 'About us', keys: ['about', 'beliefs', 'believe', 'story', 'history', 'who', 'mission', 'vision'] },
  { path: '/church-services', name: 'Church services (book a pastor)', short: 'Services', keys: ['services', 'book', 'booking', 'bookings', 'wedding', 'weddings', 'dedication', 'baptism', 'counseling', 'funeral', 'blessing', 'pastor', 'appointment'] },
  { path: '/giving', name: 'Giving', short: 'Giving', keys: ['giving', 'give', 'gift', 'gifts', 'tithe'] },
  { path: '/donation', name: 'Donate', short: 'Donate', keys: ['donation', 'donations', 'donate', 'fund', 'support', 'cause'] },
  { path: '/isom', name: 'ISOM School of Ministries', short: 'ISOM', keys: ['isom', 'school', 'ministry', 'training', 'course', 'enroll', 'seminary'] },
  { path: '/conference', name: 'Conference', short: 'Conference', keys: ['conference', 'leadership', 'summit', 'convention'] },
  { path: '/accommodation', name: 'Find your room', short: 'My room', keys: ['accommodation', 'hotel', 'stay', 'room', 'rooms', 'lodging'] },
  { path: '/ministrymobileapp', name: 'Ministry app', short: 'Ministry app', keys: ['ministry', 'app', 'mobile', 'apk', 'download', 'android', 'phone'] },
  { path: '/login', name: 'Sign in', short: 'Sign in', keys: ['login', 'signin', 'sign', 'log', 'account', 'password'] },
  { path: '/signup', name: 'Create an account', short: 'Sign up', keys: ['signup', 'join', 'member', 'membership', 'create'] },
  { path: '/dashboard', name: 'My dashboard', short: 'Dashboard', keys: ['dashboard', 'profile', 'messages', 'attendance', 'my'] },
  { path: '/privacy-policy', name: 'Privacy policy', short: 'Privacy', keys: ['privacy', 'policy', 'data'] },
  { path: '/terms', name: 'Terms of use', short: 'Terms', keys: ['terms', 'conditions', 'rules'] },
];

// The three a lost visitor most likely wants, when nothing else fits.
export const POPULAR_PATHS = ['/', '/sunday-service', '/#news'];

const STOP = new Set(['the', 'and', 'of', 'to', 'an', 'page', 'www', 'http', 'https', 'html', 'php', 'where', 'is', 'for', 'want', 'what', 'how', 'can', 'see', 'find', 'go', 'please', 'po', 'ang', 'sa', 'ng']);

// Edit distance that counts a swapped pair of letters as one edit
// ("minitsry" -> "ministry" is one, not two).
function distance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 0; j <= b.length; j += 1) d[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

const likeness = (word, key) => {
  if (word === key) return 1;
  if (word.length >= 3 && (key.startsWith(word) || word.startsWith(key))) return 0.9;
  return 1 - distance(word, key) / Math.max(word.length, key.length);
};

export const wordsOf = (text) => String(text || '')
  .toLowerCase()
  .replace(/^https?:\/\/[^/]+/, '')
  .split(/[^a-z0-9]+/)
  .filter((w) => w.length > 1 && !STOP.has(w));

/**
 * The real pages closest to an address or a question, best first.
 * @param {string} text - "/children-minitsry", or "where do the kids go"
 * @param {(path: string) => boolean} [shown] - false for a page switched off
 *   (a homepage section a Super Admin hid)
 * @returns {typeof SITE_PAGES}
 */
export function closestPages(text, shown = () => true) {
  const words = wordsOf(text);
  if (!words.length) return [];
  return SITE_PAGES
    .filter((p) => shown(p.path))
    .map((p) => ({ p, score: Math.max(...words.flatMap((w) => p.keys.map((k) => likeness(w, k)))) }))
    .filter((x) => x.score >= 0.72)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.p);
}

/** The guesses topped up with popular pages, so there are always `n`. */
export function withPopular(list, n = 3, shown = () => true) {
  const out = list.slice(0, n);
  for (const path of POPULAR_PATHS) {
    if (out.length >= n) break;
    const page = SITE_PAGES.find((p) => p.path === path);
    if (page && shown(path) && !out.some((p) => p.path === path)) out.push(page);
  }
  return out;
}

/** The page an exact address belongs to, if it is one of ours. */
export const pageAt = (path) => SITE_PAGES.find((p) => p.path === String(path || '').split('?')[0].replace(/(.)\/+$/, '$1'));

/** An address someone may follow back into the site: ours, and only a path. */
export const safeNext = (value) => {
  const v = String(value || '');
  return v.startsWith('/') && !v.startsWith('//') && !v.startsWith('/\\') ? v.slice(0, 300) : '';
};
