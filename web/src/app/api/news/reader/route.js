import { NextResponse } from 'next/server';
import { NEWS_CATEGORIES } from '@/lib/news';
import { NEWS_SORTS, categoryCounts, featuredList, newsTableMissing, publishedArticle, publishedList, safely } from '@/lib/newsServer';
import { linkedEvents, storyProps, suggestionsFor } from '@/lib/newsStory';
import { featuredCampaigns } from '@/lib/givingServer';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const FIRST_PAGE = 12;

// Dashboard > Church News (components/news/DashboardNews): what the public
// /news and /news/<slug> pages draw on the server, as JSON. Published
// stories only - the same as anyone can read on the website.
//
// GET /api/news/reader?category=&q=&sort=   the landing: featured row, topics, first page
// GET /api/news/reader?slug=<slug>          one story, ready for components/news/Story
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const slug = String(searchParams.get('slug') || '').slice(0, 200);

    if (slug) {
      const article = await publishedArticle(slug);
      if (!article) return NextResponse.json({ success: false, message: 'This story is not published any more.' }, { status: 404 });
      const [{ articles: latestAll }, { articles: sameTopic }, counts, events, appeals] = await Promise.all([
        safely(() => publishedList({ limit: 13 }), { articles: [] }),
        safely(() => publishedList({ limit: 8, category: article.category }), { articles: [] }),
        safely(() => categoryCounts(), {}),
        safely(() => linkedEvents(article.content), {}),
        safely(() => featuredCampaigns(), []),
      ]);
      const otherCounts = { ...counts };
      if (otherCounts[article.category]) otherCounts[article.category] -= 1;
      return NextResponse.json({
        success: true,
        slug: article.slug,
        story: storyProps(article, events),
        appeal: appeals[0] || null,
        suggested: suggestionsFor(article, [...sameTopic, ...latestAll]),
        latest: latestAll.filter((a) => a.id !== article.id).slice(0, 6),
        counts: otherCounts,
      });
    }

    const category = NEWS_CATEGORIES.includes(searchParams.get('category')) ? searchParams.get('category') : null;
    const q = String(searchParams.get('q') || '').slice(0, 80).trim();
    const sort = NEWS_SORTS.includes(searchParams.get('sort')) ? searchParams.get('sort') : 'newest';
    const filtered = Boolean(category || q);
    const [list, featured, counts] = await Promise.all([
      publishedList({ limit: FIRST_PAGE, category, q, sort }),
      filtered ? Promise.resolve([]) : safely(() => featuredList({ limit: 8 }), []),
      safely(() => categoryCounts(), {}),
    ]);
    const allCount = Object.values(counts).reduce((a, b) => a + b, 0);
    // Nothing featured yet: the newest three make the row (as on /news).
    let row = featured;
    let latestRow = false;
    if (!filtered && !row.length && allCount > 4) {
      row = (await safely(() => publishedList({ limit: 3 }), { articles: [] })).articles;
      latestRow = true;
    }
    return NextResponse.json({
      success: true,
      articles: list.articles,
      total: list.total,
      featured: row,
      latestRow,
      counts,
      start: { category, q, sort },
    });
  } catch (error) {
    if (newsTableMissing(error)) return NextResponse.json({ success: true, articles: [], total: 0, featured: [], latestRow: false, counts: {}, start: {} });
    return NextResponse.json({ success: false, message: error.message || 'Could not load the news.' }, { status: 500 });
  }
}
