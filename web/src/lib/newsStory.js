// One news article, ready for components/news/Story - shared by the public
// page (/news/<slug>) and the dashboard's Church News (/api/news/reader), so
// a story reads the same in both.

import { articlePath, newsDate, newsImage, readingMinutes, safeHref, timeAgo } from '@/lib/news';
import { supabaseAdmin } from '@/lib/supabase';
import { evtDate } from '@/lib/eventWhen';

// "For you": stories like this one first - the same topic, then shared tags -
// and the newest to fill the row. Six at most.
export function suggestionsFor(article, pool) {
  const tags = new Set((article.tags || []).map((t) => String(t).toLowerCase()));
  const seen = new Set([article.id]);
  return pool
    .filter((a) => (seen.has(a.id) ? false : seen.add(a.id)))
    .map((a) => ({
      a,
      score: (a.category === article.category ? 3 : 0)
        + (a.tags || []).filter((t) => tags.has(String(t).toLowerCase())).length,
      at: new Date(a.published_at || 0).getTime(),
    }))
    .sort((x, y) => y.score - x.score || y.at - x.at)
    .slice(0, 6)
    .map((x) => x.a);
}

export const initials = (name) => String(name || 'News Desk').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

// "Oct 2 – 3, 2026" for an event card.
const eventWhen = (start, end) => {
  const s = evtDate(start);
  if (!s) return '';
  const e = evtDate(end);
  const opt = { month: 'long', day: 'numeric', year: 'numeric' };
  if (!e || s.toDateString() === e.toDateString()) return s.toLocaleDateString('en-US', opt);
  if (s.getFullYear() === e.getFullYear() && s.getMonth() === e.getMonth()) {
    return `${s.toLocaleDateString('en-US', { month: 'long' })} ${s.getDate()}–${e.getDate()}, ${s.getFullYear()}`;
  }
  return `${s.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${e.toLocaleDateString('en-US', opt)}`;
};

// The events the article links to, as they stand now.
export async function linkedEvents(blocks) {
  const ids = [...new Set((blocks || []).filter((b) => b.type === 'event' && b.eventId).map((b) => b.eventId))];
  if (!ids.length) return {};
  const { data } = await supabaseAdmin
    .from('events')
    .select('id, title, event_date, end_date, location, loc_city, loc_province, image_url, is_published, is_active')
    .in('id', ids);
  const map = {};
  (data || []).forEach((e) => {
    if (e.is_active === false) return;
    map[e.id] = {
      title: e.title,
      when: eventWhen(e.event_date, e.end_date),
      place: [e.location, e.loc_city || e.loc_province].filter(Boolean).join(', '),
      image: e.image_url || null,
    };
  });
  return map;
}

// Story's props for a published article (all but the giving appeal beside it).
export function storyProps(article, events = {}) {
  const edited = article.updated_at && article.published_at
    && new Date(article.updated_at).getTime() - new Date(article.published_at).getTime() > 10 * 60000;
  const author = article.author_name || 'Church News Desk';
  const views = article.views || 0;
  const coverUrl = article.featured_image_url;
  return {
    article: {
      id: article.id,
      title: article.title,
      summary: article.summary,
      content: article.content || [],
      translations: article.translations || {},
      category: article.category,
      tags: article.tags || [],
      author,
      source: safeHref(article.source_url || '') || null,
    },
    events,
    path: articlePath(article.slug),
    minutes: readingMinutes(article.content_text),
    cover: coverUrl ? {
      blur: newsImage(coverUrl, 480),
      src: newsImage(coverUrl, 1200),
      srcSet: [760, 1200, 1600].map((w) => `${newsImage(coverUrl, w)} ${w}w`).join(', '),
    } : null,
    labels: {
      initials: initials(author),
      // Worked out here, once, so the page and the browser agree on them.
      dateLine: `${newsDate(article.published_at, { month: 'long' })}${edited ? ` · Updated ${timeAgo(article.updated_at)}` : ''} · ${views.toLocaleString()} ${views === 1 ? 'view' : 'views'}`,
    },
  };
}
