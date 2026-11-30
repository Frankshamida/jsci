'use client';

// /sunday-service and /midweek (and each service's own page under them) - one
// page for both, in the "Sanctuary Stage" design (components/stage, shared
// with Dashboard > Live):
//
//   the dark band with the page's name, then the service on a dark stage -
//   with its live chat beside it on a Sunday - its title row, and below:
//   Tithes & Offering (Sunday) and rows of the other services.
//
// For somebody without an account (a free Guest one is enough) the video's
// place is a sign-in card that comes straight back to the same service, the
// chat shows nobody's words, and Tithes & Offering asks them to sign in:
// giving here is for signed-in accounts.
//
// What differs:
//   Sunday Service    a Facebook Live; it plays right here, with its chat and
//                     hearts. The one live now is marked Live, and the page
//                     refreshes itself when a service goes live or ends.
//   Midweek Service   a Facebook video; it opens on Facebook (worship songs
//                     usually keep Facebook from letting another website
//                     play it).

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { POLL_MS, useSmartPoll } from '@/lib/pollingConfig';
import { getUserRoles } from '@/lib/permissions';
import { signOutViewer, useViewer } from '@/lib/viewer';
import { VIDEO_CATEGORIES, midweekPath, serviceDate } from '@/lib/serviceVideos';
import { SUNDAY_TIME, sundayPath } from '@/lib/sundayService';
import { MY_GIVING_PATH } from '@/lib/giving';
import {
  LiveChat, LockedChat, MidweekHero, NextLive, Shelf, SignInGate, StageMeta, StageScreen, TithesStrip,
} from '@/components/stage/StageParts';
import { useLiveRoom } from '@/components/stage/useLiveRoom';
import { useServiceMedia, useWatched } from '@/components/stage/useServiceMedia';
import { useNow } from '@/components/stage/stageTime';

const KINDS = {
  sunday: {
    name: 'Sunday Service',
    path: sundayPath,
    other: { href: '/midweek', label: 'Watch the Midweek Service' },
    manage: '/social-media?tab=sunday',
  },
  midweek: {
    name: 'Midweek Service',
    path: midweekPath,
    other: { href: '/sunday-service', label: 'Go to the Sunday Service' },
    manage: '/social-media?tab=midweek',
  },
};

// The service in the stage's shape (components/stage).
const shape = (kind) => (i) => ({
  ...i,
  key: `${kind === 'sunday' ? 's' : 'v'}:${i.id}`,
  kind: kind === 'sunday' ? 'sunday' : 'video',
  plays: kind === 'sunday',
  path: KINDS[kind].path(i.slug),
});

const SHELF_NAMES = { midweek: 'Midweek Services', sunday: 'Sunday Service videos', special: 'Special Services' };

export default function ServiceClient({ kind = 'midweek', items: given = [], currentSlug = null }) {
  const K = KINDS[kind] || KINDS.midweek;
  const isSunday = kind === 'sunday';
  const router = useRouter();
  const { viewer, ready } = useViewer();
  const items = useMemo(() => given.map(shape(kind)), [given, kind]);
  const signedIn = ready && !!viewer;
  const isAdmin = signedIn && getUserRoles(viewer).some((r) => r === 'Admin' || r === 'Super Admin');
  const current = items.find((i) => i.slug === currentSlug) || items.find((i) => i.live) || items[0] || null;
  const liveItem = items.find((i) => i.live) || null;
  const now = useNow(isSunday);
  const [watched, markWatched] = useWatched(signedIn ? viewer.id : null);
  const [shareNote, setShareNote] = useState('');

  // The service's video, for a signed-in account.
  const media = useServiceMedia(signedIn ? viewer.id : null, current);
  const blocked = media?.blocked ? media : null;
  useEffect(() => { if (blocked?.status === 401) signOutViewer(); }, [blocked?.status]); // this browser's account is gone
  const canWatch = signedIn && !blocked;

  // A Sunday Service's chat and hearts.
  const roomOn = canWatch && isSunday && !!current;
  const { room, hearts, toggleHeart, sendComment, likeComment, deleteComment } = useLiveRoom({
    viewer: roomOn ? viewer : null,
    streamId: roomOn ? current.id : null,
    live: !!current?.live,
  });

  // A Sunday Service counts as watched once it is playing here.
  useEffect(() => {
    if (current?.plays && media?.src) markWatched(current.key);
  }, [current, media, markWatched]);

  // Sunday: going live, or ending, shows here without a reload - through
  // Supabase's change feed where it still reaches the browser, and by a check
  // in case it does not.
  const liveIds = items.filter((i) => i.live).map((i) => i.id).sort().join(',');
  useEffect(() => {
    if (!isSunday || !supabase) return undefined;
    let timer;
    const channel = supabase
      .channel('sunday-service-page')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'live_streams' }, () => {
        clearTimeout(timer);
        timer = setTimeout(() => router.refresh(), 1500);
      })
      .subscribe();
    return () => { clearTimeout(timer); supabase.removeChannel(channel); };
  }, [isSunday, router]);
  const checkLive = useCallback(async () => {
    const res = await fetch('/api/live-streams/public');
    if (!res.ok) return;
    const list = await res.json();
    const nowLive = (Array.isArray(list) ? list : []).map((s) => s.id).sort().join(',');
    if (nowLive !== liveIds) router.refresh();
  }, [liveIds, router]);
  useSmartPoll(checkLive, isSunday ? POLL_MS.liveStreams : null, { immediate: false });

  const share = async () => {
    const url = `${window.location.origin}${current ? current.path : K.path()}`;
    const text = current ? `${current.title} - ${serviceDate(current.date)?.long || ''}` : `Watch the ${K.name} online`;
    if (navigator.share) {
      try { await navigator.share({ title: current?.title || K.name, text, url }); return; } catch { /* closed, or not allowed */ }
    }
    try { await navigator.clipboard.writeText(url); setShareNote('Link copied'); } catch { setShareNote(url); }
    setTimeout(() => setShareNote(''), 2500);
  };

  const intro = isSunday
    ? liveItem
      ? 'We are live now. Join us in worship from wherever you are.'
      : `We go live every Sunday at ${SUNDAY_TIME}. Watch last Sunday, or one you missed.`
    : 'Worship and the Word from our Wednesday service. Watch the latest, or catch up on one you missed.';

  const head = (
    <section className="wt-head is-stage">
      <div className="wt-wrap">
        {liveItem
          ? <span className="wt-eyebrow is-live"><span className="wt-dot" aria-hidden="true"></span> Live now</span>
          : <span className="wt-eyebrow">Watch online</span>}
        <h1>{K.name}</h1>
        <p>{intro}</p>
      </div>
    </section>
  );
  const giverName = signedIn ? [viewer.firstname, viewer.lastname].filter(Boolean).join(' ') : '';
  const giving = isSunday && ready
    ? <TithesStrip signedIn={signedIn} giverName={giverName} next="/sunday-service#give" myGivingHref={MY_GIVING_PATH} />
    : null;

  if (!current) {
    return (
      <main className="wt-main sg">
        {head}
        <div className="wt-wrap sg-below">
          <section className="sg-empty">
            <span className="sg-empty-ic" aria-hidden="true"><i className={`fas ${isSunday ? 'fa-tower-broadcast' : 'fa-circle-play'}`}></i></span>
            <h3>{isSunday ? 'No service here yet' : 'No service videos yet'}</h3>
            <p>
              {isSunday
                ? `When we go live on Sunday at ${SUNDAY_TIME}, the service plays right here. Past services stay here to watch again.`
                : 'Videos of our Online Midweek Service are posted here after each service, so you can watch whenever you are ready.'}
            </p>
            <div className="sg-empty-btns">
              <a href={K.other.href} className="sg-btn">{K.other.label}</a>
              <a href="/" className="sg-btn is-soft">Back to home</a>
            </div>
          </section>
          {giving}
        </div>
      </main>
    );
  }

  const gate = ready && (!signedIn || blocked)
    ? <SignInGate item={current} next={current.path} message={blocked?.blocked} live={current.live} kind={kind} />
    : null;
  const shareBtn = (
    <button type="button" className="sg-btn is-soft" onClick={share}>
      <i className="fas fa-share-nodes" aria-hidden="true"></i> {shareNote || 'Share'}
    </button>
  );
  const manageBtn = isAdmin ? <a href={K.manage} className="sg-btn is-soft"><i className="fas fa-sliders" aria-hidden="true"></i> Manage</a> : null;

  if (isSunday) {
    const showNext = !current.live && !liveItem && current.key === items[0]?.key;
    return (
      <main className="wt-main sg">
        {head}
        <section className="sg-band">
          <div className="wt-wrap">
            {liveItem && liveItem.key !== current.key && (
              <a className="sg-golive" href={liveItem.path}>
                <span className="sg-dot" aria-hidden="true"></span>
                <span><b>{liveItem.title}</b> is live now</span>
                <span className="sg-golive-go">Watch live <i className="fas fa-arrow-right" aria-hidden="true"></i></span>
              </a>
            )}
            <div className="sg-grid has-chat">
              <StageScreen item={current} media={media} gate={gate} hearts={hearts} />
              {canWatch || !ready
                ? <LiveChat item={current} room={room} viewer={viewer} onSend={sendComment} onLike={likeComment} onDelete={deleteComment} />
                : <LockedChat next={current.path} live={current.live} />}
            </div>
            <StageMeta item={current} watched={canWatch && !!watched[current.key]} aside={showNext ? <NextLive now={now} /> : null}>
              {canWatch && (
                <button type="button" className={`sg-heart ${room?.mine ? 'on' : ''}`} onClick={toggleHeart} aria-pressed={!!room?.mine} disabled={!room?.loaded}>
                  <i className={`${room?.mine ? 'fas' : 'far'} fa-heart`} aria-hidden="true"></i>
                  <span>{room?.hearts || 0}</span>
                  <span className="sg-sr">{room?.mine ? 'Remove your heart' : 'Send a heart'}</span>
                </button>
              )}
              {canWatch && media?.link && (
                <a href={media.link} target="_blank" rel="noopener noreferrer" className="sg-btn is-soft">
                  <i className="fab fa-facebook" aria-hidden="true"></i> Open on Facebook
                </a>
              )}
              {shareBtn}
              {manageBtn}
            </StageMeta>
            {canWatch && <p className="sg-fine sg-under">Not playing? Open it on Facebook instead.</p>}
          </div>
        </section>
        <div className="wt-wrap sg-below">
          {giving}
          <Shelf
            title="Past Sundays"
            more={<a href={K.other.href}>{K.other.label} <i className="fas fa-arrow-right" aria-hidden="true"></i></a>}
            items={items}
            currentKey={current.key}
            watched={watched}
            signedIn={signedIn}
            hrefOf={(i) => i.path}
          />
        </div>
      </main>
    );
  }

  // Midweek: the service, then a row for each kind of service there is.
  const shelves = VIDEO_CATEGORIES
    .map((c) => ({ key: c.key, title: SHELF_NAMES[c.key] || c.label, items: items.filter((i) => i.category === c.key) }))
    .filter((s) => s.items.length);
  return (
    <main className="wt-main sg">
      {head}
      <section className="sg-band">
        <div className="wt-wrap">
          <MidweekHero
            item={current}
            media={canWatch ? media : null}
            signedIn={!ready || canWatch}
            next={current.path}
            watched={!!watched[current.key]}
            onFacebook={() => markWatched(current.key)}
          >
            {canWatch && media?.link && (
              <a href={media.link} target="_blank" rel="noopener noreferrer" className="sg-btn is-fb" onClick={() => markWatched(current.key)}>
                <i className="fab fa-facebook" aria-hidden="true"></i> Watch on Facebook
              </a>
            )}
            {ready && !canWatch && <a href={`/login?next=${encodeURIComponent(current.path)}`} className="sg-btn">Log in to watch</a>}
            {shareBtn}
            {manageBtn}
          </MidweekHero>
          {blocked && <p className="sg-fine sg-under">{blocked.blocked}</p>}
        </div>
      </section>
      <div className="wt-wrap sg-below">
        {shelves.map((s, n) => (
          <Shelf
            key={s.key}
            title={s.title}
            more={n === 0 ? <a href={K.other.href}>{K.other.label} <i className="fas fa-arrow-right" aria-hidden="true"></i></a> : null}
            items={s.items}
            currentKey={current.key}
            watched={watched}
            signedIn={signedIn}
            hrefOf={(i) => i.path}
          />
        ))}
      </div>
    </main>
  );
}
