import { Outfit } from 'next/font/google';
import './globals.css';
// Buttons and fields for every page (tokens, light and dark): the Button Kit.
import './brand-ui.css';
import { DEFAULT_CARD_IMAGE, OG_HEIGHT, OG_WIDTH, SITE_TAGLINE, siteOrigin } from '@/lib/socialCard';
import { brandFor } from '@/lib/branding';
import { readBranding } from '@/lib/brandingServer';
import BrandingProvider from '@/components/BrandingProvider';
import DeveloperWelcomeHost from '@/components/developers/DeveloperWelcomeHost';
import OfflineNotice from '@/components/errors/OfflineNotice';
import HomeSectionsProvider from '@/components/HomeSectionsProvider';
import { readHomeSections } from '@/lib/homeSectionsServer';

// Outfit is a variable font (100-900) — Next.js self-hosts it, so every
// existing font-weight in the app maps to a real weight with no extra requests.
const outfit = Outfit({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-outfit',
  fallback: ['Segoe UI', 'Tahoma', 'Geneva', 'Verdana', 'sans-serif'],
  adjustFontFallback: true,
});

// Every page inherits this, and any page that says more (an event link, see
// src/app/[eventSlug]/page.js) overrides only the parts it names.
//
// `metadataBase` is what makes the rest work: Open Graph images have to be
// absolute URLs, and without a base Next has no way to turn "/opengraph-image"
// into one a crawler can fetch. Set NEXT_PUBLIC_SITE_URL to the live domain.
//
// The name in the tab and on a shared link follows the branding a Super Admin
// chose under System Configuration (lib/branding.js), which is why this is a
// function rather than a constant.
export async function generateMetadata() {
  const SITE_NAME = brandFor(await readBranding()).siteTitle;
  return {
    metadataBase: new URL(siteOrigin()),
    title: SITE_NAME,
    description: SITE_TAGLINE,
    applicationName: SITE_NAME,
    icons: {
      icon: '/assets/LOGO.png',
      shortcut: '/assets/LOGO.png',
      apple: '/assets/LOGO.png',
    },
    openGraph: {
      type: 'website',
      siteName: SITE_NAME,
      url: '/',
      title: SITE_NAME,
      description: SITE_TAGLINE,
      locale: 'en_PH',
      images: [{
        url: DEFAULT_CARD_IMAGE,
        width: OG_WIDTH,
        height: OG_HEIGHT,
        alt: SITE_NAME,
        type: 'image/jpeg',
      }],
    },
    twitter: {
      card: 'summary_large_image',
      title: SITE_NAME,
      description: SITE_TAGLINE,
      images: [DEFAULT_CARD_IMAGE],
    },
  };
}

export default async function RootLayout({ children }) {
  // The name the site wears, and the homepage sections a Super Admin hid:
  // both read here so the first HTML is already right.
  const [branding, homeSections] = await Promise.all([readBranding(), readHomeSections()]);
  return (
    <html lang="en" className={outfit.variable}>
      <head>
        <meta name="google-site-verification" content="3FH6FYrBm5O341ms_WFVZZVyo5Ymve05DCUEzfeGM0A" />
        <meta name="google-site-verification" content="myEhbUdaSVVxNVCyKVKTXT9pNcDceMiRKw8h_0ssLR0" />
        <link
          rel="stylesheet"
          href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css"
          integrity="sha512-DTOQO9RWCH3ppGqcWaEA1BIZOC6xxalwEsw9c2QQeAIftl+Vegovlnee1c9QX4TctnWMn13TZye+giMm8e2LwA=="
          crossOrigin="anonymous"
          referrerPolicy="no-referrer"
        />
      </head>
      <body>
        {/* Dark mode, decided before the page paints.

            Every page reads `darkModeEnabled` out of localStorage and adds the
            class in a useEffect - and an effect runs AFTER the first paint. So
            each fresh document (Sign in -> Sign up is a plain <a>, and so is the
            home page -> Login) painted its light colours for a frame or two and
            then flipped to dark: the white flash inside the panel.

            The browser cannot be asked to hold the paint, so the class has to be
            on the element before there is anything to paint. This script is the
            first thing in <body>, which means the parser runs it before it has
            read the markup below - `document.body` exists, nothing has been
            painted, and the class is already there when it is.

            It stays in sync by reading the same key the toggles write, so the
            effects on each page now only mirror what is already on the DOM into
            React state. Wrapped because localStorage throws outright in a
            browser with site data blocked; the page is simply light then, which
            is what it was before this existed. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{if(localStorage.getItem('darkModeEnabled')==='true'){document.documentElement.classList.add('dark-mode');document.body.classList.add('dark-mode');}}catch(e){}})();`,
          }}
        />
        <BrandingProvider initial={branding}>
          <HomeSectionsProvider initial={homeSections}>
          {children}
          {/* "Meet the Developers": one window for every page, opened by the
              homepage once a session and by the footers' button. */}
          <DeveloperWelcomeHost />
          {/* "You're offline", over whatever page lost its connection. */}
          <OfflineNotice />
          </HomeSectionsProvider>
        </BrandingProvider>
      </body>
    </html>
  )
}
