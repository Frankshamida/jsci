// After signing in or signing up: where to go, and how to say it.
//
// A locked button (Log in to watch, Log in to give, the Hub's Log in...) sends
// its own address along as ?next=, and lib/viewer.js keeps it. Once the
// person is signed in, that address becomes its page INSIDE the dashboard
// (lib/insidePaths.js), so they land where they were going with the sidebar.
//
//   { href, chip, phrase, kind }
//     href    where to go
//     chip    "After you sign in: <chip>" on the login and sign-up pages
//     phrase  "Taking you to <phrase>…" on the welcome splash
//     kind    what the dashboard's welcome window offers a new account

import { insideHref } from '@/lib/insidePaths';

// Kept light on purpose: this loads with the login and sign-up pages, so it
// reads the roles itself instead of pulling in the whole permissions table.
// The Community Hub is for every role but Guest (SECTION_ACCESS: MEMBERS_AND_UP,
// legacy roles included).
const isMember = (user) => [user?.role, ...(user?.additional_roles || [])].some((r) => r && r !== 'Guest');

// A dashboard section's clean address (/messages, /bible-reader), said as words.
const sectionWords = (href) => {
  const slug = String(href).split(/[?#]/)[0].replace(/^\/+|\/+$/g, '');
  if (!slug || slug.includes('/') || !/^[a-z-]+$/.test(slug)) return '';
  const words = slug.replace(/-/g, ' ');
  return words[0].toUpperCase() + words.slice(1);
};

const PLACES = [
  [/^\/live-services#give/, { chip: 'Tithes & Offering', phrase: 'Tithes & Offering', kind: 'tithes' }],
  [/^\/live-services\?view=midweek/, { chip: 'Midweek Service', phrase: 'the Midweek Service', kind: 'midweek' }],
  [/^\/live-services/, { chip: 'Sunday Service · Live', phrase: 'the live service', kind: 'live' }],
  [/^\/give\?tab=my/, { chip: 'My giving', phrase: 'My giving', kind: 'giving' }],
  [/^\/give\?tab=donations/, { chip: 'Donations', phrase: 'the donation drives', kind: 'donations' }],
  [/^\/give(\?|#|$)/, { chip: 'Give', phrase: 'Give', kind: 'giving' }],
  [/^\/church-news/, { chip: 'Church News', phrase: 'Church News', kind: 'news' }],
  [/^\/events(\?|#|$)/, { chip: 'Events', phrase: 'Events', kind: 'events' }],
];

/**
 * @param {string|null} path  the kept address (peekReturn / takeReturn)
 * @param {object|null} user  the signed-in account, when known (for who may open what)
 */
export function returnPlan(path, user) {
  if (!path) return null;

  // The Community Hub is for Church Members and up. A new account is a Guest:
  // it goes home, and the welcome window says how the Hub opens.
  if (/^\/dashboard#community-hub$|^\/community-hub(\?|#|$)/.test(path)) {
    if (user && !isMember(user)) {
      return { href: '/dashboard', chip: 'Community Hub', phrase: 'your dashboard', kind: 'hub-guest' };
    }
    return { href: '/community-hub', chip: 'Community Hub', phrase: 'the Community Hub', kind: 'hub' };
  }

  // A particular service (/sunday-service/2026-11-29, /midweek/<slug>) - the
  // live gate sends its own address - opens on that tab of Live.
  const service = path.match(/^\/(sunday-service|midweek)\/[^/?#]+([?#].*)?$/);
  const general = service ? `/${service[1]}${service[2] || ''}` : path;
  const href = insideHref(general) || path;
  const place = PLACES.find(([re]) => re.test(href));
  if (place) return { href, ...place[1] };

  if (href === '/dashboard' || href === '/') return null;
  const words = sectionWords(href);
  if (words) return { href, chip: words, phrase: words, kind: 'section' };
  return { href, chip: 'The page you were on', phrase: 'where you were', kind: 'page' };
}

// The dashboard reads these once, then forgets them.
const ARRIVAL = 'arrivedWithReturn';
const WELCOME = 'welcomeContext';

/** Arriving somewhere on purpose: the dashboard skips "Choose your start dashboard". */
export function markArrival(plan) {
  try { sessionStorage.setItem(ARRIVAL, plan?.kind || '1'); } catch { /* not kept */ }
}

/** A brand-new account: what its welcome window is about. */
export function markWelcome(plan) {
  try { sessionStorage.setItem(WELCOME, JSON.stringify({ kind: plan?.kind || null })); } catch { /* not kept */ }
}

export function takeArrival() {
  try {
    const v = sessionStorage.getItem(ARRIVAL);
    sessionStorage.removeItem(ARRIVAL);
    return v;
  } catch {
    return null;
  }
}

export function takeWelcome() {
  try {
    const raw = sessionStorage.getItem(WELCOME);
    sessionStorage.removeItem(WELCOME);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

// What the dashboard's welcome window says to a brand-new account that
// arrived somewhere on purpose, and what its gold button is called. They are
// already on that page, so the button only closes the window - except for a
// Guest who wanted the Community Hub, whose button writes to the office.
const MESSENGER = 'https://m.me/CebuCityJoyfulSound';
export const WELCOME_COPY = {
  live: { dot: 'live', line: 'The Sunday Service is right behind this window. Tap the video to watch.', cta: 'Go to the live service' },
  tithes: { dot: 'gold', line: 'Tithes & Offering is open under the service, ready to give as you.', cta: 'Give my tithe & offering' },
  midweek: { dot: 'gold', line: 'The Midweek Services are ready to watch, newest first.', cta: 'Watch the Midweek Service' },
  giving: { dot: 'gold', line: 'My giving lists every gift you make, with a receipt for each.', cta: 'See my giving' },
  donations: { dot: 'gold', line: 'Every donation drive is here, ready when you are.', cta: 'See the donation drives' },
  news: { dot: 'gold', line: 'Church News is here, with every story from the church.', cta: 'Read Church News' },
  events: { dot: 'gold', line: 'Events is open, with your registration ready to finish.', cta: 'Go to Events' },
  hub: { dot: 'gold', line: 'The Community Hub is right behind this window.', cta: 'Open the Community Hub' },
  'hub-guest': { dot: 'gold', line: 'The Community Hub opens once the church office welcomes you as a member. Say hello to them meanwhile.', cta: 'Message the church office', href: MESSENGER },
  section: { dot: 'gold', line: 'The page you were opening is right behind this window.', cta: 'Take me there' },
  page: { dot: 'gold', line: 'The page you were on is right behind this window.', cta: 'Take me there' },
};
