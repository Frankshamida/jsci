// An error screen as a page of its own, inside the site's own navbar and
// footer - so somebody who took a wrong turn is still plainly on the church's
// site, with every way back in reach.

import '@/app/home.css';
import './errorPages.css';
import { SiteFooter, SiteNavbar } from '@/components/SiteChrome';
import ThemeSync from './ThemeSync';

export default function SitePage({ children, loginHref }) {
  return (
    <div className="ep-page">
      <ThemeSync />
      <SiteNavbar loginHref={loginHref} />
      <main className="ep-main">
        <div className="ep-wrap">{children}</div>
      </main>
      <SiteFooter />
    </div>
  );
}
