'use client';

// Dashboard > Live, for every role with a dashboard, in the "Sanctuary Stage"
// design (components/stage, shared with /sunday-service and /midweek):
//
//   Sunday Service    the service live now - or, between services, the latest
//                     one and when the next goes live - on a dark stage with
//                     its chat and hearts; Tithes & Offering under it; then
//                     rows of past Sundays and of Midweek Services
//   Midweek Service   the latest Midweek or Special Service, opening on
//                     Facebook (lib/serviceVideos says why), and a row for
//                     each kind of service
//
// Reads /api/services/library (every service, which one is live), the watch
// routes for the service on screen (components/stage/useServiceMedia) and its
// chat and hearts (components/stage/useLiveRoom). Nothing is asked while Live
// is not the page on screen.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { POLL_MS, useSmartPoll } from '@/lib/pollingConfig';
import { VIDEO_CATEGORIES, categoryLabel, midweekPath, serviceDate } from '@/lib/serviceVideos';
import { SUNDAY_LABEL, SUNDAY_TIME, sundayPath } from '@/lib/sundayService';
import { LiveChat, MidweekHero, NextLive, Shelf, StageMeta, StageScreen, TithesStrip } from '@/components/stage/StageParts';
import { useLiveRoom } from '@/components/stage/useLiveRoom';
import { useServiceMedia, useWatched } from '@/components/stage/useServiceMedia';
import { useNow } from '@/components/stage/stageTime';
import './live.css';

// ---- The services, in the stage's shape ----
const fromStream = (s) => ({
  key: `s:${s.id}`, id: s.id, kind: 'sunday', slug: s.slug, title: s.title || SUNDAY_LABEL, speaker: s.speaker || null,
  description: s.description || null, date: s.service_date, template: s.thumbnail_template, label: SUNDAY_LABEL,
  category: 'sunday', live: !!s.is_live, plays: true, path: sundayPath(s.slug), at: s.created_at || '',
});
const fromVideo = (v) => ({
  key: `v:${v.id}`, id: v.id, kind: 'video', slug: v.slug, title: v.title, speaker: v.speaker || null,
  description: v.description || null, date: v.service_date, template: v.thumbnail_template, label: categoryLabel(v.category),
  category: v.category, live: false, plays: false, path: midweekPath(v.slug), at: v.created_at || '',
});
const newestFirst = (a, b) => Number(b.live) - Number(a.live)
  || String(b.date || '').localeCompare(String(a.date || ''))
  || String(b.at).localeCompare(String(a.at));
const SHELF_NAMES = { midweek: 'Midweek Services', sunday: 'Sunday Service videos', special: 'Special Services' };

// Arriving from a public page (lib/insidePaths): /live-services?view=midweek
// opens on Midweek; /live-services#give on Tithes & Offering.
const arrivedWith = () => {
  if (typeof window === 'undefined' || window.location.pathname !== '/live-services') return {};
  return {
    midweek: new URLSearchParams(window.location.search).get('view') === 'midweek',
    give: window.location.hash === '#give',
  };
};

// giveFocus: counted up when somebody asks for Tithes & Offering (the
// sidebar's Give > Tithes & Offerings, a Home card) - the Sunday Service is
// shown and the page scrolls to the giving box under it.
export default function LivePage({ viewer, active, showToast, openChat, onManage, isAdmin = false, onLiveChange, onMyGiving, giveFocus = 0 }) {
  const uid = viewer?.id || null;
  const [lib, setLib] = useState({ items: [], loaded: false, failed: false });
  const [view, setView] = useState(() => (arrivedWith().midweek ? 'midweek' : 'sunday'));
  const [wantGive, setWantGive] = useState(() => !!arrivedWith().give);
  const giveRef = useRef(null);
  const [pick, setPick] = useState({ sunday: null, midweek: null }); // the key chosen in each
  const [shareNote, setShareNote] = useState('');
  const stageRef = useRef(null);
  const now = useNow(active);
  const [watched, markWatched] = useWatched(uid);

  // ---- The services ----
  const loadLibrary = useCallback(async () => {
    const res = await fetch('/api/services/library', { cache: 'no-store' });
    if (!res.ok) { setLib((l) => ({ ...l, loaded: true, failed: !l.items.length })); throw new Error('library'); }
    const data = await res.json();
    const items = [...(data.sunday || []).map(fromStream), ...(data.videos || []).map(fromVideo)].sort(newestFirst);
    setLib({ items, loaded: true, failed: false });
  }, []);
  useSmartPoll(loadLibrary, POLL_MS.liveLibrary, { enabled: active });

  const sundays = useMemo(() => lib.items.filter((i) => i.kind === 'sunday'), [lib.items]);
  const videos = useMemo(() => lib.items.filter((i) => i.kind === 'video'), [lib.items]);
  const liveItem = sundays.find((i) => i.live) || null;
  useEffect(() => { if (lib.loaded) onLiveChange?.(!!liveItem); }, [liveItem, lib.loaded, onLiveChange]);

  // On screen: what was chosen; else the one live now; else the latest.
  const sunday = sundays.find((i) => i.key === pick.sunday) || liveItem || sundays[0] || null;
  const video = videos.find((i) => i.key === pick.midweek) || videos.find((i) => i.category === 'midweek') || videos[0] || null;
  const current = view === 'sunday' ? sunday : video;

  const got = useServiceMedia(uid, current, active);
  const media = useMemo(() => (got?.blocked ? { note: got.blocked } : got), [got]);
  const roomOn = active && view === 'sunday' && !!sunday;
  const { room, hearts, toggleHeart, sendComment, likeComment, deleteComment } = useLiveRoom({
    viewer, streamId: roomOn ? sunday.id : null, live: !!sunday?.live, active, showToast,
  });
  useEffect(() => {
    if (active && current?.plays && media?.src) markWatched(current.key);
  }, [active, current, media, markWatched]);

  // ---- Tithes & Offering, asked for ----
  useEffect(() => {
    if (!giveFocus) return;
    setView('sunday');
    setWantGive(true);
  }, [giveFocus]);
  useEffect(() => {
    if (!wantGive || !active || !lib.loaded || view !== 'sunday') return undefined;
    const t = setTimeout(() => {
      const el = giveRef.current;
      if (!el) return;
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'center' });
      el.classList.remove('is-asked');
      void el.offsetWidth; // restart the glow
      el.classList.add('is-asked');
      setWantGive(false);
    }, 120);
    return () => clearTimeout(t);
  }, [wantGive, active, lib.loaded, view]);

  // ---- Choosing and sharing ----
  const open = (item) => {
    const to = item.kind === 'sunday' ? 'sunday' : 'midweek';
    setView(to);
    setPick((p) => ({ ...p, [to]: item.live ? null : item.key }));
    const el = stageRef.current;
    if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const goLive = () => { setView('sunday'); setPick((p) => ({ ...p, sunday: null })); };
  const share = async () => {
    if (!current) return;
    const url = `${window.location.origin}${current.path}`;
    const date = serviceDate(current.date)?.long || '';
    if (navigator.share) {
      try { await navigator.share({ title: current.title, text: `${current.title}${date ? ` - ${date}` : ''}`, url }); return; } catch { /* closed */ }
    }
    try { await navigator.clipboard.writeText(url); setShareNote('Link copied'); } catch { setShareNote('Copy failed'); }
    setTimeout(() => setShareNote(''), 2200);
  };

  const shareBtn = (
    <button type="button" className="sg-btn is-soft" onClick={share}><i className="fas fa-share-nodes" aria-hidden="true"></i> {shareNote || 'Share'}</button>
  );
  const manageBtn = isAdmin && onManage
    ? <button type="button" className="sg-btn is-soft" onClick={onManage}><i className="fas fa-sliders" aria-hidden="true"></i> Manage</button>
    : null;
  const shelvesOf = (list) => VIDEO_CATEGORIES
    .map((c) => ({ key: c.key, title: SHELF_NAMES[c.key] || c.label, items: list.filter((i) => i.category === c.key) }))
    .filter((s) => s.items.length);
  const none = (text) => (
    <div className="lv-none">
      <i className="fas fa-tower-broadcast" aria-hidden="true"></i>
      <p>{text}</p>
    </div>
  );

  return (
    <div className="lv-app sg">
      <header className="lv-head">
        <div>
          <h2>Live</h2>
          <p>{liveItem ? 'We are live now. Join us in worship from wherever you are.' : `Join the Sunday Service live at ${SUNDAY_TIME}, or watch one you missed.`}</p>
        </div>
        <div className="lv-switch" role="tablist" aria-label="Show">
          <button type="button" role="tab" aria-selected={view === 'sunday'} onClick={() => setView('sunday')}>
            {liveItem && <span className="sg-dot lv-switch-dot" aria-hidden="true"></span>} Sunday Service
          </button>
          <button type="button" role="tab" aria-selected={view === 'midweek'} onClick={() => setView('midweek')}>Midweek Service</button>
        </div>
      </header>

      {!lib.loaded ? (
        <section className="sg-band lv-band" aria-busy="true">
          <div className="sg-screen-wrap lv-loading"><span className="sg-spin" aria-label="Loading"></span></div>
        </section>
      ) : lib.failed ? (
        <section className="sg-empty">
          <span className="sg-empty-ic" aria-hidden="true"><i className="fas fa-tower-broadcast"></i></span>
          <h3>The services could not be loaded</h3>
          <p>Please check your connection and try again.</p>
          <div className="sg-empty-btns"><button type="button" className="sg-btn" onClick={() => loadLibrary().catch(() => {})}>Try again</button></div>
        </section>
      ) : (
        <>
          <section ref={stageRef} className="sg-band lv-band" aria-label="Now showing">
            {liveItem && (view !== 'sunday' || sunday?.key !== liveItem.key) && (
              <button type="button" className="sg-golive" onClick={goLive}>
                <span className="sg-dot" aria-hidden="true"></span>
                <span><b>{liveItem.title}</b> is live now</span>
                <span className="sg-golive-go">Watch live <i className="fas fa-arrow-right" aria-hidden="true"></i></span>
              </button>
            )}
            {view === 'sunday' && (sunday ? (
              <>
                <div className="sg-grid has-chat">
                  <StageScreen item={sunday} media={media} active={active} hearts={hearts} />
                  <LiveChat item={sunday} room={room} viewer={viewer} onSend={sendComment} onLike={likeComment} onDelete={deleteComment} openChat={openChat} />
                </div>
                <StageMeta
                  item={sunday}
                  watched={!!watched[sunday.key]}
                  aside={!sunday.live && !liveItem && sunday.key === sundays[0]?.key ? <NextLive now={now} /> : null}
                >
                  <button type="button" className={`sg-heart ${room?.mine ? 'on' : ''}`} onClick={toggleHeart} aria-pressed={!!room?.mine} disabled={!room?.loaded}>
                    <i className={`${room?.mine ? 'fas' : 'far'} fa-heart`} aria-hidden="true"></i>
                    <span>{room?.hearts || 0}</span>
                    <span className="sg-sr">{room?.mine ? 'Remove your heart' : 'Send a heart'}</span>
                  </button>
                  {media?.link && (
                    <a className="sg-btn is-soft" href={media.link} target="_blank" rel="noopener noreferrer">
                      <i className="fab fa-facebook" aria-hidden="true"></i> Open on Facebook
                    </a>
                  )}
                  {shareBtn}
                  {manageBtn}
                </StageMeta>
                <p className="sg-fine lv-under">Not playing? Open it on Facebook instead.</p>
              </>
            ) : none(`When we go live on Sunday at ${SUNDAY_TIME}, the service plays right here. Past services stay here to watch again.`))}
            {view === 'midweek' && (video ? (
              <MidweekHero item={video} media={media} signedIn next={video.path} watched={!!watched[video.key]} onFacebook={() => markWatched(video.key)}>
                {media?.link && (
                  <a className="sg-btn is-fb" href={media.link} target="_blank" rel="noopener noreferrer" onClick={() => markWatched(video.key)}>
                    <i className="fab fa-facebook" aria-hidden="true"></i> Watch on Facebook
                  </a>
                )}
                {shareBtn}
                {manageBtn}
              </MidweekHero>
            ) : none('Videos of our Online Midweek Service are posted here after each service, so you can watch whenever you are ready.'))}
          </section>

          <div className="lv-below">
            {view === 'sunday' && (
              <div ref={giveRef} className="lv-give">
                <TithesStrip signedIn giverName={[viewer?.firstname, viewer?.lastname].filter(Boolean).join(' ')} onMyGiving={onMyGiving} />
              </div>
            )}
            {view === 'sunday' && (
              <Shelf title="Past Sundays" items={sundays} currentKey={sunday?.key} watched={watched} onPick={open} />
            )}
            {view === 'sunday' && videos.length > 0 && (
              <Shelf
                title="Midweek and Special Services"
                more={<button type="button" className="lv-more" onClick={() => setView('midweek')}>See all <i className="fas fa-arrow-right" aria-hidden="true"></i></button>}
                items={videos.slice(0, 12)}
                currentKey={null}
                watched={watched}
                onPick={open}
              />
            )}
            {view === 'midweek' && shelvesOf(videos).map((s) => (
              <Shelf key={s.key} title={s.title} items={s.items} currentKey={video?.key} watched={watched} onPick={open} />
            ))}
            {view === 'midweek' && sundays.length > 0 && (
              <Shelf
                title="Past Sundays"
                more={<button type="button" className="lv-more" onClick={() => setView('sunday')}>Go to the Sunday Service <i className="fas fa-arrow-right" aria-hidden="true"></i></button>}
                items={sundays.slice(0, 12)}
                currentKey={null}
                watched={watched}
                onPick={open}
              />
            )}
          </div>
        </>
      )}
    </div>
  );
}
