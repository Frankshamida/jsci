/** @type {import('next').NextConfig} */

// Dashboard section slugs that should be reachable as clean top-level URLs
// (e.g. /bible-reader). They all render the single dashboard page, which reads
// the pathname to open the matching section. Keep in sync with dashboard sections.
const DASHBOARD_SECTIONS = [
  // The Accommodation section. /accommodation itself is the attendees' Find
  // your room page (src/app/accommodation) - see SECTION_PATHS in the dashboard.
  'accommodation-desk',
  'announcements',
  'announcements-management',
  'attendance-management',
  'audit-logs',
  'bible-reader',
  'cloudinary-usage',
  'community-events',
  'community-hub',
  'create-lineup',
  'daily-quote',
  // The website's "Meet the Developers" window (Admin, Super Admin).
  'developers',
  'events',
  'events-management',
  // Dashboard > Giving. /giving itself is the public giving page.
  'giving-management',
  'isom-management',
  'messages',
  'ministry-management',
  'ministry-meetings',
  'ministry-oversight',
  'my-created-events',
  'my-profile',
  'news-management',
  'payment-methods',
  'permissions-control',
  'praise-worship',
  'recordings',
  'reports',
  'roles-permissions',
  'social-media',
  'spiritual-assistant',
  'system-config',
  'terms-conditions',
  'user-events-oversight',
  'user-management',
  // First-time visitors from "Plan Your First Visit" (Admins, the Head Usher).
  'visit-requests',
  'weekly-schedule',
  // Dashboard > Sermons, Joyful Cares (Pastors) and Give: tithes and
  // offerings, donations and My giving, inside the dashboard.
  'sermons',
  'joyful-cares',
  'give',
  // Book a Pastor: what this account booked; a pastor's requests, calendar
  // and open days (components/bookings). /church-services is the public page;
  // signed in, it is Book a service (/book-a-service, /book-a-service/<slug>).
  'my-bookings',
  'book-a-service',
  'pastor-bookings',
  'my-calendar',
  'my-availability',
  // Dashboard > Live: the Sunday Service live and every past service. /live
  // itself is the old address of /sunday-service (src/app/live).
  'live-services',
  // Dashboard > Joy AI (Admins, the Super Admin).
  'joy-ai',
  // Dashboard > Church News: the website's news inside the dashboard. A story
  // is /church-news/<slug> (rewritten below).
  'church-news',
  // Dashboard > Events RFID (Admins, the Super Admin).
  'rfid-reader',
  // Dashboard > Song Playlist and Dashboard > ISOM inquiries: buttons in the
  // dashboard open them, so a reload of their address has to come back here.
  'song-playlist',
  'isom-inquiries',
];

// Maintenance: with MAINTENANCE_MODE=1 in the environment, every page shows
// /maintenance ("We're fixing something") until it is taken out again. The
// API, Next's own files and /assets are left alone, so the status checks on
// that page still run. Rewrites are fixed at build time: on Vercel, change the
// variable and redeploy to switch it on or off.
const MAINTENANCE = ['1', 'on', 'true', 'yes'].includes(String(process.env.MAINTENANCE_MODE || '').trim().toLowerCase());

const nextConfig = {
  reactStrictMode: true,
  experimental: {
    // Read PDFs on the server (Accommodation > Import). pdf.js loads its own
    // worker file at run time, which only works when it is required from
    // node_modules as it is, not bundled.
    serverComponentsExternalPackages: ['pdfjs-dist'],
  },
  images: {
    domains: ['img.youtube.com', 'i.ytimg.com', 'res.cloudinary.com'],
  },
  // Sent with every response.
  //
  // Permissions-Policy: serial=(self) - Web Serial, which the Arduino + RC522
  // reader on the Events and RFID screens uses, is allowed for this site's own
  // pages and for nothing they embed (YouTube, Google sign-in). Browsers
  // already allow it for a top-level page when no policy is sent, so this
  // changes nothing today. It is written down so that a policy added later
  // cannot switch the reader off by leaving serial out - never send serial=().
  async headers() {
    return [
      { source: '/:path*', headers: [{ key: 'Permissions-Policy', value: 'serial=(self)' }] },
    ];
  },
  // Addresses that moved. Old links - shared, bookmarked - keep working.
  async redirects() {
    return [
      // Dashboard > Live & Videos is Dashboard > Social Media.
      { source: '/live-stream-management', destination: '/social-media', permanent: true },
      // The door's name screen lives at /rfid-chekin-display (its install
      // settings and every link point there). The correct spelling, typed at a
      // TV with a remote, goes to it - with its ?query - instead of rendering a
      // second copy without those settings. Not permanent, so the two can
      // still be swapped round later without browsers holding on to this.
      { source: '/rfid-checkin-display', destination: '/rfid-chekin-display', permanent: false },
    ];
  },
  async rewrites() {
    return {
      beforeFiles: MAINTENANCE
        ? [
          { source: '/', destination: '/maintenance' },
          { source: '/:path((?!maintenance|api/|_next/|assets/|favicon\\.ico|robots\\.txt).+)', destination: '/maintenance' },
        ]
        : [],
      // afterFiles: only apply when no real page/file matches the path,
      // so /login, /signup, /sunday-service, /dashboard, etc. keep working.
      afterFiles: [
        ...DASHBOARD_SECTIONS.map((section) => ({
          source: `/${section}`,
          destination: '/dashboard',
        })),
        { source: '/church-news/:slug', destination: '/dashboard' },
        // Church Services > Book a service > one service's form.
        { source: '/book-a-service/:slug', destination: '/dashboard' },
        // JSCI Ministry, the web app (built by ministry-app/scripts/build-web.mjs
        // into public/ministrysystem). Its files are served as they are; every
        // other /ministrysystem address (/ministrysystem/lineup/..., a reload,
        // the Home Screen icon) opens the app, which shows the right screen.
        { source: '/ministrysystem', destination: '/ministrysystem/index.html' },
        { source: '/ministrysystem/:path*', destination: '/ministrysystem/index.html' },
        // Event "magic links" (/miracle-working-god-cebu-event) used to be
        // rewritten to "/" here as well. They are a real route now -
        // src/app/[eventSlug]/page.js - because a rewrite cannot give a link
        // its own <title> and preview image, and so every event shared into a
        // group chat came back looking like the home page. That route renders
        // exactly this same home page, so the behaviour for a person opening
        // the link is unchanged.
        //
        // The dashboard sections above still win over it: Next checks
        // `afterFiles` rewrites BEFORE dynamic routes.
      ],
    };
  },
};

export default nextConfig;
