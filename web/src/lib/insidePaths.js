// Signed in, you stay inside the dashboard.
//
// The church pages a visitor reads on the public site - the Sunday Service,
// Tithes & Offering, Donate, My giving, Events, News, Church Services - each have a page inside
// the dashboard too. Somebody signed in is sent there (with the sidebar), by
// the links on the public pages (SiteChrome, the home page) and, if they open
// a public address from a bookmark or a shared link, by <StayInside />.
//
// What stays public on purpose: share links (the person who gets one may have
// no account), the event pages under /events/<slug>/..., and a staff member's
// "View the page" preview, which adds ?as=visitor (VISITOR_VIEW) to see what
// visitors see.

export const VISITOR_VIEW = 'as=visitor';

// A preview link: the public page as a visitor sees it, even when signed in.
export const visitorView = (href) => `${href}${href.includes('?') ? '&' : '?'}${VISITOR_VIEW}`;

export const INSIDE = {
  live: '/live-services',
  midweek: '/live-services?view=midweek',
  // Tithes & Offering is under the Sunday Service, signed in or not.
  tithes: '/live-services#give',
  donations: '/give?tab=donations',
  myGiving: '/give?tab=my',
  events: '/events',
  news: '/church-news',
  // Church Services: Book a service (components/bookings/BookAService).
  services: '/book-a-service',
};

export const insideStory = (slug) => `/church-news/${encodeURIComponent(slug)}`;
export const insideDrive = (slug) => `/give?tab=donations&drive=${encodeURIComponent(slug)}`;
export const insideService = (slug) => `${INSIDE.services}/${encodeURIComponent(slug)}`;

/**
 * The dashboard address for a public one, or null when it has none.
 * @param {string} href  a path on this site, with any ?query and #hash
 */
export function insideHref(href) {
  let url;
  try { url = new URL(String(href || ''), 'https://inside.local'); } catch { return null; }
  if (url.origin !== 'https://inside.local') return null;
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const q = url.searchParams;
  if (q.toString().includes(VISITOR_VIEW)) return null;

  if (path === '/sunday-service' || path === '/live') return url.hash === '#give' ? INSIDE.tithes : INSIDE.live;
  if (path === '/midweek') return INSIDE.midweek;
  if (path === '/donation') return INSIDE.donations;
  if (path === '/giving/my') return INSIDE.myGiving;
  if (path === '/news') {
    const keep = new URLSearchParams();
    ['category', 'q', 'sort'].forEach((k) => { if (q.get(k)) keep.set(k, q.get(k)); });
    return `${INSIDE.news}${keep.toString() ? `?${keep}` : ''}`;
  }
  if (path === '/' && url.hash === '#news') return INSIDE.events;
  // Church Services: the list (?group= opens on that kind) and one service's form.
  if (path === '/church-services') {
    const group = q.get('group');
    return `${INSIDE.services}${group && /^[a-z-]+$/.test(group) ? `?group=${group}` : ''}`;
  }
  const service = path.match(/^\/church-services\/([^/]+)$/);
  if (service) return insideService(decodeURIComponent(service[1]));

  // A gift being confirmed (?gift=) stays on its jar: the hearts drop there.
  const drive = path.match(/^\/donation\/([^/]+)$/);
  if (drive) return q.get('gift') ? null : insideDrive(decodeURIComponent(drive[1]));
  const story = path.match(/^\/news\/([^/]+)$/);
  if (story) return insideStory(decodeURIComponent(story[1]));
  return null;
}

// The link to draw for this viewer: the dashboard page when signed in.
export const linkFor = (href, viewer) => (viewer ? insideHref(href) || href : href);
