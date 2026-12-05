import '../home.css';
import '@/components/bookings/bookings.css';
import { SiteFooter, SiteNavbar } from '@/components/SiteChrome';
import StayInside from '@/components/StayInside';
import ServicesPublic from '@/components/bookings/ServicesPublic';
import { brandFor } from '@/lib/branding';
import { readBranding } from '@/lib/brandingServer';
import { DEFAULT_CARD_IMAGE, OG_HEIGHT, OG_WIDTH, absoluteUrl, siteOrigin } from '@/lib/socialCard';
import { CATEGORIES } from '@/lib/bookings';

// /church-services - Book a Pastor: every church service, open to anyone.
// Booking one needs an account (components/bookings/BookService).
// ?group=<key> opens on that group's tab (the breadcrumb on a service page).

export const revalidate = 3600;

export async function generateMetadata() {
  const brand = brandFor(await readBranding());
  const title = `Church services · Book a pastor · ${brand.name}`;
  const description = `Weddings, baby dedications, house blessings, water baptism, counseling, funeral services and more at ${brand.church}. See the suggested prices and book a pastor.`;
  const origin = siteOrigin();
  const image = absoluteUrl(DEFAULT_CARD_IMAGE, origin);
  return {
    title,
    description,
    alternates: { canonical: `${origin}/church-services` },
    openGraph: { type: 'website', siteName: brand.name, url: `${origin}/church-services`, title, description, images: [{ url: image, width: OG_WIDTH, height: OG_HEIGHT, type: 'image/jpeg', alt: title }] },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  };
}

export default function ChurchServicesPage({ searchParams }) {
  const group = CATEGORIES.some((c) => c.key === searchParams?.group) ? searchParams.group : null;
  return (
    <div className="bk-pub">
      {/* Signed in: Book a service inside the dashboard (lib/insidePaths). */}
      <StayInside />
      <SiteNavbar current="services" />
      <main><ServicesPublic startGroup={group} /></main>
      <SiteFooter />
    </div>
  );
}
