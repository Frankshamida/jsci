import Link from 'next/link';
import { notFound } from 'next/navigation';
import '../../home.css';
import '../news.css';
import { NEWS_CATEGORIES, articlePath } from '@/lib/news';
import { categoryCounts, publishedArticle, publishedList, safely } from '@/lib/newsServer';
import { brandFor } from '@/lib/branding';
import { readBranding } from '@/lib/brandingServer';
import { DEFAULT_CARD_IMAGE, OG_HEIGHT, OG_WIDTH, absoluteUrl, newsCardImage, siteOrigin } from '@/lib/socialCard';
import { linkedEvents, storyProps, suggestionsFor } from '@/lib/newsStory';
import { SiteFooter, SiteNavbar } from '@/components/SiteChrome';
import { MoreNews, ReadingProgress, ViewPing } from '@/components/news/NewsClient';
import Story from '@/components/news/Story';
import GivingCard from '@/components/giving/GivingCard';
import StayInside from '@/components/StayInside';
import { featuredCampaigns } from '@/lib/givingServer';

// /news/<slug> - one article, laid out to be read (see components/news/Story
// for the article itself, in English, Tagalog or Bisaya).
//
// Drawn on the server, so a link shared on Facebook, Messenger or Viber shows
// the article's picture, headline and summary: the picture fills the whole
// 1200x630 card those apps expect, cropped around its subject
// (lib/socialCard newsCardImage). Cached for a minute and refreshed at once
// when the article is saved.

export const revalidate = 60;

export async function generateMetadata({ params }) {
  const [article, branding] = await Promise.all([
    safely(() => publishedArticle(params.slug), null),
    readBranding(),
  ]);
  const brand = brandFor(branding);
  if (!article) return { title: `News · ${brand.name}` };

  const origin = siteOrigin();
  const url = `${origin}${articlePath(article.slug)}`;
  const card = article.featured_image_url ? newsCardImage(article.featured_image_url, origin) : '';
  const image = card || absoluteUrl(DEFAULT_CARD_IMAGE, origin);
  // Only promise 1200x630 when the image really is that shape: a Cloudinary
  // upload filled to the card by newsCardImage, or the default card.
  const sized = !card || card !== absoluteUrl(article.featured_image_url, origin);
  const description = article.summary || `News from ${brand.church}.`;

  return {
    title: `${article.title} · ${brand.name}`,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: 'article',
      siteName: brand.name,
      url,
      title: article.title,
      description,
      locale: 'en_PH',
      publishedTime: article.published_at || undefined,
      modifiedTime: article.updated_at || undefined,
      section: article.category,
      tags: article.tags || undefined,
      images: [{ url: image, ...(sized ? { width: OG_WIDTH, height: OG_HEIGHT, type: 'image/jpeg' } : {}), alt: article.title }],
    },
    twitter: { card: 'summary_large_image', title: article.title, description, images: [image] },
  };
}

export default async function ArticlePage({ params }) {
  const article = await safely(() => publishedArticle(params.slug), null);
  if (!article) notFound();

  const [{ articles: latestAll }, { articles: sameTopic }, counts, events, appeals] = await Promise.all([
    safely(() => publishedList({ limit: 13 }), { articles: [] }),
    safely(() => publishedList({ limit: 8, category: article.category }), { articles: [] }),
    safely(() => categoryCounts(), {}),
    safely(() => linkedEvents(article.content), {}),
    // A featured giving appeal, shown beside the story like a quiet advertisement.
    safely(() => featuredCampaigns(), []),
  ]);
  const appeal = appeals[0] || null;
  const others = (list) => list.filter((a) => a.id !== article.id);
  const suggested = suggestionsFor(article, [...sameTopic, ...latestAll]);
  const latest = others(latestAll).slice(0, 6);
  // Stories in each topic apart from this one.
  const otherCounts = { ...counts };
  if (otherCounts[article.category]) otherCounts[article.category] -= 1;

  const story = storyProps(article, events);

  return (
    <div className="nw-page nw-story">
      <StayInside />
      <SiteNavbar current="news" />
      <ReadingProgress />
      <ViewPing id={article.id} />

      <Story
        {...story}
        aside={appeal ? <GivingCard campaign={appeal} variant="rail" /> : null}
        asideInline={appeal ? <GivingCard campaign={appeal} variant="inline" /> : null}
      />

      {/* ---- More news: suggestions, the latest, or any topic ---- */}
      <MoreNews
        currentId={article.id}
        suggested={suggested}
        latest={latest}
        counts={otherCounts}
        categories={NEWS_CATEGORIES}
      />

      {/* ---- An invitation, as the landing page ends ---- */}
      <section className="nw-invite">
        <div className="nw-wrap nw-invite-inner">
          <div>
            <span className="nw-eyebrow">Visit us</span>
            <h2>Worship with us this Sunday</h2>
            <p>Sunday Worship at 9:00 AM in Cebu City. Come as you are; everyone is welcome.</p>
          </div>
          <div className="nw-invite-actions">
            <Link href="/#plan-visit" className="nw-btn">Plan your visit</Link>
            <Link href="/sunday-service" className="nw-btn-ghost">Watch live</Link>
          </div>
        </div>
      </section>

      <SiteFooter />
    </div>
  );
}
