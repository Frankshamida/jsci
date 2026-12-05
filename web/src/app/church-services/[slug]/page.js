import { notFound } from 'next/navigation';
import '../../home.css';
import '@/components/bookings/bookings.css';
import { SiteFooter, SiteNavbar } from '@/components/SiteChrome';
import StayInside from '@/components/StayInside';
import BookService from '@/components/bookings/BookService';
import { brandFor } from '@/lib/branding';
import { readBranding } from '@/lib/brandingServer';
import { DEFAULT_CARD_IMAGE, OG_HEIGHT, OG_WIDTH, absoluteUrl, siteOrigin } from '@/lib/socialCard';
import { ALL_SERVICES, serviceBySlug } from '@/lib/bookings';

// /church-services/<slug> - one church service and its booking form.

export const revalidate = 3600;
export const dynamicParams = false;
export const generateStaticParams = () => ALL_SERVICES.map((s) => ({ slug: s.slug }));

export async function generateMetadata({ params }) {
  const s = serviceBySlug(params?.slug);
  if (!s) return {};
  const brand = brandFor(await readBranding());
  const title = `${s.name} · Book a pastor · ${brand.name}`;
  const description = `${s.desc} Book a pastor at ${brand.church}.`;
  const origin = siteOrigin();
  const url = `${origin}/church-services/${s.slug}`;
  const image = absoluteUrl(DEFAULT_CARD_IMAGE, origin);
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { type: 'website', siteName: brand.name, url, title, description, images: [{ url: image, width: OG_WIDTH, height: OG_HEIGHT, type: 'image/jpeg', alt: title }] },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  };
}

export default function ChurchServicePage({ params }) {
  const s = serviceBySlug(params?.slug);
  if (!s) notFound();
  return (
    <div className="bk-pub">
      {/* Signed in: Book a service inside the dashboard (lib/insidePaths). */}
      <StayInside />
      <SiteNavbar current="services" />
      <main><BookService slug={s.slug} /></main>
      <SiteFooter />
    </div>
  );
}
