'use client';

// Dashboard > Church News (/church-news, /church-news/<slug>): the church's
// news for somebody signed in, with the sidebar - the same stories, list and
// article as the public /news pages, drawn by the same components, which are
// told to link here instead (lib/newsPaths). The Community Hub's "Read the
// story" opens a story here too.
//
// The address bar is the state: this reads it when the page is shown, when
// the dashboard sends a reader here (`nav`), and on back / forward. Links to
// /church-news inside open in place; topic chips are the list's own.

import { useCallback, useEffect, useRef, useState } from 'react';
import { NEWS_CATEGORIES } from '@/lib/news';
import { NewsPathsContext } from '@/lib/newsPaths';
import { INSIDE, insideStory } from '@/lib/insidePaths';
import { FeaturedRow, NewsBrowser } from '@/components/news/NewsBrowser';
import Story from '@/components/news/Story';
import { MoreNews, ViewPing } from '@/components/news/NewsClient';
import GivingCard from '@/components/giving/GivingCard';
import '@/app/news/news.css';
import './dashboardNews.css';

const PATHS = { home: '/dashboard', list: INSIDE.news, story: insideStory, events: INSIDE.events };

// A story, or the list with its filters, from the address bar.
function routeFromUrl() {
  const m = window.location.pathname.match(/^\/church-news\/([^/]+)\/?$/);
  if (m) return { slug: decodeURIComponent(m[1]) };
  const q = new URLSearchParams(window.location.search);
  return { list: { category: q.get('category') || '', q: q.get('q') || '', sort: q.get('sort') || '' } };
}
const keyOf = (r) => (r.slug ? `story:${r.slug}` : `list:${r.list.category}|${r.list.q}|${r.list.sort}`);

export default function DashboardNews({ active, nav = 0, go }) {
  const [route, setRoute] = useState(null);
  const [load, setLoad] = useState({ key: null }); // { key, json } | { key, error }
  const [retry, setRetry] = useState(0);
  const box = useRef(null);
  const openedFromList = useRef(false);

  useEffect(() => { if (active) setRoute(routeFromUrl()); }, [active, nav]);
  useEffect(() => {
    if (!active) return undefined;
    const onPop = () => {
      if (!window.location.pathname.startsWith(INSIDE.news)) return;
      openedFromList.current = false;
      setRoute(routeFromUrl());
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [active]);

  const key = route ? keyOf(route) : null;
  useEffect(() => {
    if (!route) return undefined;
    let live = true;
    const qs = new URLSearchParams();
    if (route.slug) qs.set('slug', route.slug);
    else Object.entries(route.list).forEach(([k, v]) => { if (v) qs.set(k, v); });
    fetch(`/api/news/reader?${qs}`, { cache: 'no-store' })
      .then((res) => res.json())
      .then((json) => {
        if (!live) return;
        if (!json.success) throw new Error(json.message || 'Could not load the news.');
        setLoad({ key: keyOf(route), json });
      })
      .catch((err) => { if (live) setLoad({ key: keyOf(route), error: err.message || 'Could not load the news.' }); });
    return () => { live = false; };
    // The route's key says everything about it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, retry]);

  const toTop = useCallback((hash) => {
    requestAnimationFrame(() => {
      const target = (hash && box.current?.querySelector(hash)) || box.current;
      if (!target) return;
      const r = target.getBoundingClientRect();
      if (r.top < 0 || hash) target.scrollIntoView({ block: 'start' });
    });
  }, []);

  const goTo = useCallback((href) => {
    window.history.pushState(null, '', href);
    const next = routeFromUrl();
    openedFromList.current = Boolean(next.slug && route && !route.slug);
    setRoute(next);
    toTop(new URL(href, window.location.href).hash);
  }, [route, toTop]);

  // Links to /church-news open in place; Home and Events go to their sections.
  const onClickCapture = (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest?.('a[href]');
    if (!a || (a.target && a.target !== '_self') || a.closest('.nb-chips')) return;
    const url = new URL(a.href, window.location.href);
    if (url.origin !== window.location.origin) return;
    if (url.pathname === INSIDE.events) { e.preventDefault(); go?.('events'); return; }
    if (url.pathname === '/dashboard') { e.preventDefault(); go?.('home'); return; }
    if (url.pathname !== INSIDE.news && !url.pathname.startsWith(`${INSIDE.news}/`)) return;
    e.preventDefault();
    goTo(`${url.pathname}${url.search}${url.hash}`);
  };

  const back = () => {
    if (openedFromList.current) { window.history.back(); return; }
    goTo(INSIDE.news);
  };

  const shown = load.key === key ? load : null;
  const json = shown?.json;

  let body;
  if (!route || !shown) {
    body = <div className="dn-loading"><span className="dn-spin" aria-label="Loading the news"></span></div>;
  } else if (shown.error) {
    body = (
      <div className="dn-error" role="alert">
        <i className="fas fa-newspaper" aria-hidden="true"></i>
        <strong>{route.slug ? 'This story could not be opened' : 'The news could not be loaded'}</strong>
        <p>{shown.error}</p>
        <div className="dn-error-btns">
          {route.slug && <button type="button" className="nw-btn" onClick={() => goTo(INSIDE.news)}>See all news</button>}
          <button type="button" className="nw-btn-soft" onClick={() => setRetry((n) => n + 1)}>Try again</button>
        </div>
      </div>
    );
  } else if (route.slug) {
    const appeal = json.appeal;
    body = (
      <>
        <button type="button" className="dn-back" onClick={back}>
          <i className="fas fa-arrow-left" aria-hidden="true"></i> Back to News
        </button>
        <div className="nw-story">
          <ViewPing id={json.story.article.id} />
          <Story
            {...json.story}
            aside={appeal ? <GivingCard campaign={appeal} variant="rail" inside /> : null}
            asideInline={appeal ? <GivingCard campaign={appeal} variant="inline" inside /> : null}
          />
        </div>
        <MoreNews
          key={json.slug}
          currentId={json.story.article.id}
          suggested={json.suggested || []}
          latest={json.latest || []}
          counts={json.counts || {}}
          categories={NEWS_CATEGORIES}
        />
      </>
    );
  } else {
    const all = Object.values(json.counts || {}).reduce((a, b) => a + b, 0);
    const filtered = Boolean(json.start?.category || json.start?.q);
    body = all === 0 && !filtered ? (
      <div className="dn-error">
        <i className="fas fa-newspaper" aria-hidden="true"></i>
        <strong>No news yet</strong>
        <p>Stories from the church will appear here soon.</p>
      </div>
    ) : (
      <>
        <FeaturedRow articles={json.featured || []} latest={json.latestRow} />
        <div className="nw-wrap">
          <NewsBrowser
            key={key}
            initial={json.articles || []}
            total={json.total || 0}
            counts={json.counts || {}}
            categories={NEWS_CATEGORIES}
            start={{ category: json.start?.category || null, q: json.start?.q || '', sort: json.start?.sort || 'newest' }}
          />
        </div>
      </>
    );
  }

  return (
    <NewsPathsContext.Provider value={PATHS}>
      <div ref={box} className={`nw-page dn ${route?.slug ? 'is-story' : 'is-list'}`} onClickCapture={onClickCapture}>
        {body}
      </div>
    </NewsPathsContext.Provider>
  );
}
