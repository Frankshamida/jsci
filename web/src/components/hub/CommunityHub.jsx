'use client';

// ============================================================
// Dashboard > Community Hub: the church family's own news feed.
//
// The idea is the church foyer noticeboard: today first (the service,
// birthdays, what is new since your last visit), then everyone's posts, with
// church news between them like a quiet advertisement.
//   laptop  a left column that stays put (you, the filters), the feed (up to 780px)
//           with its tabs and filters held at the top, and a Today column
//           that scrolls with you to its end, then holds
//   phone   one column, with a Today strip of circles at the top
//
// Data: /api/community (posts), /api/community/today (birthdays, live, coming
// up), /api/community/visit (the last visit, kept on the server). Both lists
// are asked for again while the hub is open (lib/pollingConfig).
// ============================================================

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getUserRoles } from '@/lib/permissions';
import { useSmartPoll, POLL_MS } from '@/lib/pollingConfig';
import { useFeaturedCampaigns } from '@/lib/givingClient';
import { useHomeSections } from '@/components/HomeSectionsProvider';
import { preloadReactionIcons } from '@/components/community/ReactionIcon';
import { nextGathering, PH_OFFSET_MS } from '@/lib/serviceTimes';
import {
  FEED_FILTERS, PROMO_HIDE_MS, PROMO_SLOTS, firstNameOf, greeting, isNewPost, manilaDay, orderPosts, passesFilter, sinceLabel, typeOf,
} from '@/lib/hub';
import { Avatar, Lightbox, ProfileCard, WhoReacted } from './HubParts';
import HubPost from './HubPost';
import HubComposer from './HubComposer';
import HubBirthday from './HubBirthday';
import HubRail, { Promo } from './HubRail';
import './hub.css';

const HIDE_KEY = 'hub:promoHidden';
const PREV_KEY = 'hub:prevVisit';
const readHidden = () => {
  try {
    const all = JSON.parse(localStorage.getItem(HIDE_KEY) || '{}');
    const now = Date.now();
    return Object.fromEntries(Object.entries(all).filter(([, until]) => until > now));
  } catch { return {}; }
};
const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());

export default function CommunityHub({
  viewer: user, active = true, dark = false, canPost = true, canReact = true, canPin = false,
  showToast = () => {}, askConfirm = (_m, yes) => yes(), onMessage = () => {}, go = () => {}, draft = '', onDraftUsed = () => {},
  // Inside the dashboard: a story opens in Church News, an event in Events.
  onOpenNews = null, onOpenEvent = null,
  // Opened for one post (Messages' "Open in Hub"): scrolled to and lit once.
  focusPost = null, onFocusDone = () => {},
}) {
  const roles = getUserRoles(user);
  const isAdmin = roles.includes('Super Admin') || roles.includes('Admin');
  const isStaff = isAdmin || roles.includes('Pastor');
  const viewer = useMemo(() => ({
    id: user?.id,
    name: [user?.firstname, user?.lastname].filter(Boolean).join(' '),
    picture: user?.profile_picture || null,
  }), [user?.id, user?.firstname, user?.lastname, user?.profile_picture]);
  const { shown } = useHomeSections();
  const campaigns = useFeaturedCampaigns();
  const campaign = campaigns?.[0] || null;

  const [posts, setPosts] = useState(null);
  const [order, setOrder] = useState([]);
  const [tab, setTab] = useState('foryou');
  const [filter, setFilter] = useState('all');
  const [lastSeen, setLastSeen] = useState(undefined); // undefined: not known yet
  const [today, setToday] = useState(null);
  const [isom, setIsom] = useState(null);
  const [news, setNews] = useState(null);
  const [hidden, setHidden] = useState({});
  const [bdSel, setBdSel] = useState(0);
  const [bdFocus, setBdFocus] = useState(0);
  const [catchup, setCatchup] = useState('closed');
  const [lightbox, setLightbox] = useState(null); // { post, i }
  const [who, setWho] = useState(null);
  const [profile, setProfile] = useState(null);
  const [compose, setCompose] = useState(null); // { type, text, nonce }
  const [hl, setHl] = useState(null);
  const orderTab = useRef(null);
  const railRef = useRef(null);

  const joy = true; // Joy is asked through /api/community/joy; it answers 503 when not set up.
  const migrated = today ? today.migrated !== false : false;
  const isomOn = shown('isom') && !!isom;

  // ---- Loading ----
  const loadFeed = useCallback(async () => {
    if (!viewer.id) return;
    const r = await fetch(`/api/community?hub=1&limit=80&userId=${viewer.id}`, { cache: 'no-store' });
    if (!r.ok) throw new Error('feed');
    const d = await r.json();
    if (d.success) setPosts(d.data || []);
  }, [viewer.id]);
  const loadToday = useCallback(async () => {
    if (!viewer.id) return;
    const r = await fetch(`/api/community/today?userId=${viewer.id}`, { cache: 'no-store' });
    if (!r.ok) throw new Error('today');
    const d = await r.json();
    if (d.success) setToday(d);
  }, [viewer.id]);

  useSmartPoll(loadFeed, POLL_MS.hubFeed, { enabled: active && !!viewer.id });
  useSmartPoll(loadToday, POLL_MS.hubToday, { enabled: active && !!viewer.id });

  // The last visit: kept on the server (in this tab for half an hour too, so
  // a reload does not wipe the gold dots).
  useEffect(() => {
    if (!active || !viewer.id || lastSeen !== undefined) return;
    let keep = null;
    try { const s = JSON.parse(sessionStorage.getItem(PREV_KEY) || 'null'); if (s && Date.now() - s.at < 30 * 60 * 1000) keep = s.prev; } catch { /* none */ }
    post('/api/community/visit', { userId: viewer.id })
      .then((d) => {
        let prev = keep !== null ? keep : d.previous || null;
        if (!d.stored) { // not migrated: the browser remembers instead
          try { prev = keep !== null ? keep : localStorage.getItem('hub:lastVisit'); localStorage.setItem('hub:lastVisit', new Date().toISOString()); } catch { /* none */ }
        }
        setLastSeen(prev || null);
        try { if (keep === null) sessionStorage.setItem(PREV_KEY, JSON.stringify({ prev: prev || null, at: Date.now() })); } catch { /* none */ }
      })
      .catch(() => setLastSeen(null));
  }, [active, viewer.id, lastSeen]);

  useEffect(() => {
    if (!active) return;
    preloadReactionIcons();
    setHidden(readHidden());
  }, [active]);
  useEffect(() => {
    if (!active || isom || !shown('isom')) return;
    fetch('/api/admin/isom').then((r) => r.json()).then((d) => { if (d.success) setIsom(d.data); }).catch(() => {});
  }, [active, isom, shown]);
  useEffect(() => {
    if (!active || news) return;
    fetch('/api/news?limit=1&sort=newest').then((r) => r.json()).then((d) => { if (d.success && d.data?.[0]) setNews(d.data[0]); }).catch(() => {});
  }, [active, news]);

  // Shared from the Bible Reader: the composer opens with it.
  useEffect(() => {
    if (!draft) return;
    setCompose({ type: 'post', text: draft, nonce: Date.now() });
    onDraftUsed();
  }, [draft, onDraftUsed]);

  // ---- The order: worked out once per set of posts, so a reaction does not
  // reshuffle the feed; new posts from others slide in at the top. ----
  useEffect(() => {
    if (!posts || lastSeen === undefined) return;
    const ids = new Set(posts.map((p) => p.id));
    setOrder((prev) => {
      if (!prev.length || orderTab.current !== tab) {
        orderTab.current = tab;
        return orderPosts(posts, { tab, lastSeen, viewerId: viewer.id }).map((p) => p.id);
      }
      const kept = prev.filter((id) => ids.has(id));
      const fresh = posts.filter((p) => !kept.includes(p.id)).sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).map((p) => p.id);
      const next = [...fresh, ...kept];
      const pinned = new Set(posts.filter((p) => p.is_pinned).map((p) => p.id));
      return [...next.filter((id) => pinned.has(id)), ...next.filter((id) => !pinned.has(id))];
    });
  }, [posts, tab, lastSeen, viewer.id]);

  const byId = useMemo(() => new Map((posts || []).map((p) => [p.id, p])), [posts]);
  const isNew = useCallback((p) => isNewPost(p, lastSeen, viewer.id), [lastSeen, viewer.id]);
  const newCount = useMemo(() => (posts || []).filter(isNew).length, [posts, isNew]);
  const celebrants = useMemo(() => today?.celebrants || [], [today]);

  // ---- What happens to a post ----
  const patchPost = (id, fn) => setPosts((list) => (list || []).map((p) => (p.id === id ? fn(p) : p)));
  const refresh = () => loadFeed().catch(() => {});
  const react = async (p, type) => {
    patchPost(p.id, (x) => {
      const counts = { ...(x.reactionCounts || { heart: 0, fire: 0, praise: 0, total: 0 }) };
      const same = x.myReaction === type;
      if (x.myReaction) { counts[x.myReaction] = Math.max(0, counts[x.myReaction] - 1); counts.total = Math.max(0, counts.total - 1); }
      if (!same) { counts[type] = (counts[type] || 0) + 1; counts.total += 1; }
      return { ...x, myReaction: same ? null : type, reactionCounts: counts };
    });
    try { const d = await post('/api/community/like', { postId: p.id, userId: viewer.id, reactionType: type }); if (!d.success) refresh(); } catch { refresh(); }
  };
  const pray = async (p) => {
    patchPost(p.id, (x) => ({ ...x, iPray: !x.iPray, prayingCount: Math.max(0, (x.prayingCount || 0) + (x.iPray ? -1 : 1)) }));
    try {
      const d = await post('/api/community/pray', { postId: p.id, userId: viewer.id });
      if (!d.success) { showToast(d.message || 'Could not save that', 'error'); refresh(); return; }
      patchPost(p.id, (x) => ({ ...x, iPray: d.praying, prayingCount: d.count }));
      if (d.praying) showToast(`${p.author_id ? firstNameOf(p.author_name) : 'They'} will see that you are praying`, 'success');
    } catch { refresh(); }
  };
  const pin = async (p) => {
    try {
      const r = await fetch('/api/community', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: p.id, userId: viewer.id, isPinned: !p.is_pinned }) });
      const d = await r.json();
      if (!d.success) { showToast(d.message || 'Could not pin the post', 'error'); return; }
      showToast(p.is_pinned ? 'Unpinned' : 'Pinned to the top of everyone’s feed', 'success');
      setOrder([]); refresh();
    } catch { showToast('Could not pin the post', 'error'); }
  };
  const remove = (p) => askConfirm('Delete this post?', async () => {
    try {
      const r = await fetch(`/api/community?id=${p.id}&userId=${viewer.id}`, { method: 'DELETE' });
      const d = await r.json();
      if (d.success) { setPosts((list) => list.filter((x) => x.id !== p.id)); showToast('Post deleted', 'success'); } else showToast(d.message || 'Could not delete the post', 'error');
    } catch { showToast('Could not delete the post', 'error'); }
  });
  const report = (p) => askConfirm('Send this post to the admins to look at? Nobody else is told.', async () => {
    try {
      const d = await post('/api/community/reports', { postId: p.id, userId: viewer.id });
      showToast(d.success ? 'Sent privately to the admins. Thank you.' : (d.message || 'Could not send the report'), d.success ? 'success' : 'error');
    } catch { showToast('Could not send the report', 'error'); }
  });
  const message = (p) => onMessage({ ...p, images: p.images || [] });
  const posted = (p) => {
    setFilter('all');
    loadFeed().then(() => {
      setOrder((o) => [p.id, ...o.filter((id) => id !== p.id)]);
      setTimeout(() => goto(p.id), 120);
    }).catch(() => {});
  };

  // ---- Birthdays ----
  const patchCelebrant = (id, fn) => setToday((t) => (t ? { ...t, celebrants: t.celebrants.map((c) => (c.id === id ? fn(c) : c)) } : t));
  const bdReact = async (c, type) => {
    patchCelebrant(c.id, (x) => {
      const counts = { ...x.reactionCounts };
      const same = x.myReaction === type;
      if (x.myReaction) { counts[x.myReaction] = Math.max(0, counts[x.myReaction] - 1); counts.total = Math.max(0, counts.total - 1); }
      if (!same) { counts[type] += 1; counts.total += 1; }
      return { ...x, myReaction: same ? null : type, reactionCounts: counts };
    });
    try {
      const d = await post('/api/community/birthday', { action: 'react', celebrantId: c.id, userId: viewer.id, reactionType: type });
      if (!d.success) { showToast(d.message || 'Could not save that', 'error'); loadToday().catch(() => {}); }
    } catch { loadToday().catch(() => {}); }
  };
  const bdWish = async (c, message, emoji) => {
    try {
      const d = await post('/api/community/birthday', { action: 'wish', celebrantId: c.id, userId: viewer.id, message, emoji });
      if (!d.success) { showToast(d.message || 'Could not send the wish', 'error'); return false; }
      patchCelebrant(c.id, (x) => ({
        ...x,
        iWished: true,
        wishCount: x.wishCount + 1,
        wishes: d.data?.is_public === false ? x.wishes : [{ id: d.data?.id || Date.now(), sender_name: viewer.name, sender_picture: viewer.picture, message, emoji, created_at: new Date().toISOString() }, ...x.wishes],
        senders: [{ id: viewer.id, name: viewer.name, picture: viewer.picture }, ...(x.senders || []).filter((s) => s.id !== viewer.id)],
      }));
      return true;
    } catch { showToast('Could not send the wish', 'error'); return false; }
  };
  const thanks = async (count) => {
    const type = migrated ? 'testimony' : 'post';
    showToast('Joy is drafting your thank-you…', 'info');
    let text = 'Thank you, church family, for all your birthday wishes today! I read every single one, and my heart is full. 💛';
    try { const d = await post('/api/community/joy', { actorId: viewer.id, task: 'thanks', wishCount: count }); if (d.success && d.text) text = d.text; } catch { /* the ready one */ }
    setCompose({ type, text, nonce: Date.now() });
  };

  // ---- Going to something in the feed ----
  function goto(id) {
    if (['isom', 'give', 'news'].includes(id)) {
      setFilter('all');
      setHidden((h) => { const n = { ...h }; delete n[id]; return n; });
    } else if (id !== 'bday' && id !== 'live') {
      const p = byId.get(id);
      if (p && !passesFilter(p, filter)) setFilter('all');
    }
    if (id === 'bday') setFilter('all');
    setTimeout(() => {
      const el = document.getElementById(`hb-post-${id}`) || (id === 'isom' && document.getElementById('hb-rail-isom'));
      if (!el) return;
      el.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
      setHl(id); setTimeout(() => setHl(null), 1600);
    }, 60);
  }
  useEffect(() => {
    if (!active || focusPost == null || !posts) return;
    const p = posts.find((x) => String(x.id) === String(focusPost));
    if (p) goto(p.id);
    else showToast('That post is no longer in the Hub feed', 'info');
    onFocusDone();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, focusPost, posts]);
  const hidePromo = (kind) => {
    const until = Date.now() + PROMO_HIDE_MS;
    setHidden((h) => ({ ...h, [kind]: until }));
    try { localStorage.setItem(HIDE_KEY, JSON.stringify({ ...readHidden(), [kind]: until })); } catch { /* this visit only */ }
    showToast('Hidden for a week. Church news is still on the Church News page.', 'info');
  };

  // The Today column scrolls with the page to its own end, then holds.
  useEffect(() => {
    if (!active) return undefined;
    const fit = () => { const r = railRef.current; if (r) r.style.top = `${Math.min(14, window.innerHeight - r.offsetHeight - 14)}px`; };
    fit();
    window.addEventListener('resize', fit);
    const t = setInterval(fit, 1500);
    return () => { window.removeEventListener('resize', fit); clearInterval(t); };
  }, [active, today, isom, campaign]);

  // ---- The service: live now, or today ----
  const live = today?.live?.[0] || null;
  const nowMs = Date.now();
  const next = nextGathering(nowMs - 2 * 3600 * 1000); // still "today" for two hours after it starts
  const serviceToday = !live && next && manilaDay(next.startMs) === manilaDay(nowMs) ? next : null;
  const evening = serviceToday ? new Date(serviceToday.startMs + PH_OFFSET_MS).getUTCHours() >= 17 : false;
  const shareLive = async () => {
    const url = `${window.location.origin}/sunday-service`;
    try { if (navigator.share) await navigator.share({ title: live?.title || 'Live service', url }); else { await navigator.clipboard.writeText(url); showToast('Link copied', 'success'); } } catch { /* closed */ }
  };

  // ---- Joy's catch-up: what is new, each with a button to it ----
  const catchItems = useMemo(() => {
    const items = [];
    const me = celebrants.find((c) => c.isMe);
    const others = celebrants.filter((c) => !c.isMe);
    if (me) items.push({ icon: 'fa-gift', text: `${me.wishCount} ${me.wishCount === 1 ? 'person' : 'people'} sent you birthday wishes today.`, go: 'bday', label: 'Read' });
    if (others.length) {
      const names = others.map((c) => c.name);
      const list = names.length > 2 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names.join(' and ');
      const wishes = others.reduce((n, c) => n + c.wishCount, 0);
      items.push({ icon: 'fa-cake-candles', text: `${list} ${others.length > 1 ? 'celebrate their birthdays' : 'celebrates a birthday'} today. ${wishes} wish${wishes === 1 ? '' : 'es'} so far.`, go: 'bday', label: 'Send a wish' });
    }
    if (live) items.push({ icon: 'fa-tower-broadcast', text: `${live.title} is live now.`, go: 'live', label: 'Watch' });
    const fresh = (posts || []).filter(isNew).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    fresh.slice(0, 4).forEach((p) => {
      const t = typeOf(p);
      const name = p.author_id ? p.author_name : 'A church member';
      const snip = String(p.content || '').replace(/\s+/g, ' ').slice(0, 70) + (String(p.content || '').length > 70 ? '…' : '');
      if (t === 'event' && p.event) items.push({ icon: 'fa-calendar-days', text: `Registration is open for ${p.event.title}${p.event.slotsLeft != null ? `: ${p.event.slotsLeft} seats left` : ''}.`, go: p.id, label: 'Open' });
      else if (t === 'prayer') items.push({ icon: 'fa-hands-praying', text: `${name} asked for prayer: “${snip}”`, go: p.id, label: 'Pray' });
      else if (t === 'testimony') items.push({ icon: 'fa-sun', text: `Good news from ${name}: ${snip}`, go: p.id, label: 'Read' });
      else if (t === 'announcement') items.push({ icon: 'fa-bullhorn', text: `Announcement from ${name}: ${snip}`, go: p.id, label: 'Read' });
      else if ((p.images || []).length) items.push({ icon: 'fa-image', text: `${name} posted ${p.images.length} photo${p.images.length > 1 ? 's' : ''}${snip ? `: ${snip}` : '.'}`, go: p.id, label: 'See photos' });
      else items.push({ icon: t === 'verse' ? 'fa-book-bible' : t === 'announcement' ? 'fa-bullhorn' : 'fa-message', text: `${name}: ${t === 'verse' ? `shared ${p.verse_ref}` : snip}`, go: p.id, label: 'Read' });
    });
    return items.slice(0, 6);
  }, [celebrants, live, posts, isNew]);
  useEffect(() => { try { if (sessionStorage.getItem('hub:catchGone') === '1') setCatchup('gone'); } catch { /* none */ } }, []);

  // ---- The feed, with the birthday card, the caught-up line and church news ----
  const feed = useMemo(() => {
    if (!posts) return [];
    const list = order.map((id) => byId.get(id)).filter(Boolean).filter((p) => passesFilter(p, filter));
    const out = [];
    const anyNew = tab === 'foryou' && list.some(isNew);
    let divided = false;
    let bdDone = !(filter === 'all' && celebrants.length);
    const slots = filter === 'all' ? Object.fromEntries(PROMO_SLOTS) : {};
    const promoAt = Object.fromEntries(Object.entries(slots).map(([k, i]) => [i, k]));
    list.forEach((p, i) => {
      if (!bdDone && !p.is_pinned) { out.push({ kind: 'bday' }); bdDone = true; }
      if (anyNew && !divided && !p.is_pinned && !isNew(p)) { out.push({ kind: 'divider' }); divided = true; }
      out.push({ kind: 'post', post: p });
      const promo = promoAt[i];
      if (promo && !hidden[promo]) out.push({ kind: 'promo', promo });
    });
    if (!bdDone) out.push({ kind: 'bday' });
    return out;
  }, [posts, order, byId, filter, tab, isNew, celebrants.length, hidden]);

  if (!viewer.id) return null;
  const me = today?.me;
  const promoReady = { isom: isomOn ? isom : null, news, campaign };

  // ---- The Today strip (phone) ----
  const firstEventPost = (posts || []).find((p) => typeOf(p) === 'event' && p.event?.open);
  const strip = [
    ...celebrants.map((c, i) => ({ key: `c-${c.id}`, ring: '', label: `${firstNameOf(c.name)} 🎂`, face: c, run: () => { setBdSel(i); goto('bday'); } })),
    live ? { key: 'live', ring: 'is-live', icon: 'fa-tower-broadcast', label: 'Live now', run: () => go('live') } : null,
    serviceToday ? { key: 'svc', ring: '', icon: 'fa-clock', label: `${evening ? 'Tonight' : 'Today'} ${serviceToday.time.replace(':00', '')}`, run: () => goto('svc') } : null,
    isomOn ? { key: 'isom', ring: 'is-navy', icon: 'fa-graduation-cap', label: 'ISOM', run: () => goto('isom') } : null,
    firstEventPost ? { key: 'ev', ring: '', icon: 'fa-calendar-days', label: new Date(firstEventPost.event.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'Asia/Manila' }), run: () => goto(firstEventPost.id) } : null,
  ].filter(Boolean);

  return (
    <div className={`hb ${dark ? 'is-dark' : ''}`}>
      <div className="hb-grid">
        {/* ---- Left: you, the filters, kindness ---- */}
        <aside className="hb-lrail" aria-label="You and the filters">
          <div className="hb-card hb-pad">
            <div className="hb-me"><Avatar name={viewer.name} picture={viewer.picture} /><div><b>{viewer.name}</b><small>{me?.label || user?.role}</small></div></div>
            {me && <p className="hb-mut hb-small hb-mestats">{me.posts} post{me.posts === 1 ? '' : 's'} · {me.reactions.toLocaleString()} reaction{me.reactions === 1 ? '' : 's'} received</p>}
          </div>
          <nav className="hb-card" aria-label="Show">
            <ul className="hb-flist">
              {FEED_FILTERS.filter((f) => migrated || ['all', 'photo', 'event'].includes(f.key)).map((f) => (
                <li key={f.key}>
                  <button type="button" aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>
                    <i className={`fas ${f.icon}`} aria-hidden="true" />{f.label}
                    {f.key === 'all' && newCount > 0 && <span className="hb-n">{newCount} new</span>}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
          <div className="hb-card hb-kind"><b>Kindness first</b>“Be ye kind one to another, tenderhearted, forgiving one another.” Ephesians 4:32</div>
        </aside>

        {/* ---- The feed ---- */}
        <div className="hb-feed">
          {strip.length > 0 && (
            <div className="hb-today" aria-label="Today">
              {strip.map((s) => (
                <button key={s.key} type="button" className="hb-tdy" onClick={s.run}>
                  <span className={`hb-ring is-on ${s.ring}`}>{s.face ? <Avatar name={s.face.name} picture={s.face.picture} size="lg" /> : <span className="hb-tic"><i className={`fas ${s.icon}`} aria-hidden="true" /></span>}</span>
                  {s.label}
                </button>
              ))}
            </div>
          )}

          {live && (
            <section className={`hb-live ${hl === 'live' ? 'is-hl' : ''}`} id="hb-post-live">
              <div className="hb-live-h">
                <span className="hb-lpill"><i />LIVE</span>
                <div><b>{live.title}</b><br /><small>{live.commentCount ? `${live.commentCount} in the chat · ` : ''}live now</small></div>
                <span className="hb-sp" />
                <button type="button" className="hb-lbtn is-w" onClick={() => go('live')}><i className="fas fa-play" aria-hidden="true" /> Watch</button>
                <button type="button" className="hb-lbtn is-g" onClick={shareLive}><i className="fas fa-share-nodes" aria-hidden="true" /> Share</button>
              </div>
            </section>
          )}
          {serviceToday && (
            <section className={`hb-card hb-tonight ${hl === 'svc' ? 'is-hl' : ''}`} id="hb-post-svc">
              <span className="hb-tn-time"><span><small>{evening ? 'TONIGHT' : 'TODAY'}</small>{serviceToday.time.replace(/\s?[AP]M/, '')}</span></span>
              <div><b>{serviceToday.name}</b><small>{serviceToday.day} {serviceToday.time} · in person, and live online when it starts</small></div>
              <div className="hb-row is-end"><button type="button" className="hb-btn is-sm" onClick={() => go('live')}><i className="fas fa-tower-broadcast" aria-hidden="true" /> Past services</button></div>
            </section>
          )}

          {catchup !== 'gone' && posts && lastSeen !== undefined && (
            <section className="hb-catch">
              <div className="hb-catch-h">
                <span className="hb-orb"><i className="fas fa-wand-magic-sparkles" aria-hidden="true" /></span>
                <div>
                  <b>{greeting()}, {firstNameOf(viewer.name)}</b>
                  <small>{lastSeen
                    ? (newCount || celebrants.length
                      ? `Since your last visit ${sinceLabel(lastSeen)}: ${newCount} new post${newCount === 1 ? '' : 's'}${celebrants.length ? ` and ${celebrants.length} birthday${celebrants.length === 1 ? '' : 's'}` : ''}.`
                      : 'You’re all caught up since your last visit.')
                    : 'Welcome to the Community Hub, the church family’s own news feed.'}</small>
                </div>
                {catchup !== 'open' && catchItems.length > 0 && <button type="button" className="hb-joyb" onClick={() => setCatchup('open')}><i className="fas fa-wand-magic-sparkles" aria-hidden="true" /> Catch me up</button>}
                <button type="button" className="hb-x" onClick={() => { setCatchup('gone'); try { sessionStorage.setItem('hub:catchGone', '1'); } catch { /* none */ } }} aria-label="Hide"><i className="fas fa-xmark" /></button>
              </div>
              {catchup === 'open' && (
                <ul className="hb-citems">
                  {catchItems.map((c) => (
                    <li key={`${c.go}-${c.text}`}>
                      <span className="hb-cico"><i className={`fas ${c.icon}`} aria-hidden="true" /></span>
                      <span>{c.text}</span>
                      <button type="button" className="hb-btn is-sm" onClick={() => (c.go === 'live' ? go('live') : goto(c.go))}>{c.label}</button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {canPost && <HubComposer viewer={viewer} migrated={migrated} isStaff={isStaff} joy={joy} request={compose} onPosted={posted} showToast={showToast} />}

          <div className="hb-ftool">
            <div className="hb-chips" role="group" aria-label="Show">
              {FEED_FILTERS.filter((f) => migrated || ['all', 'photo', 'event'].includes(f.key)).map((f) => (
                <button key={f.key} type="button" className="hb-chip" aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>{f.label}</button>
              ))}
            </div>
            <div className="hb-feedtabs">
              <div className="hb-ftab" role="group" aria-label="Order">
                <button type="button" aria-pressed={tab === 'foryou'} onClick={() => setTab('foryou')}>For you</button>
                <button type="button" aria-pressed={tab === 'latest'} onClick={() => setTab('latest')}>Latest</button>
              </div>
              <span className="hb-mut hb-small">{tab === 'foryou' ? 'New and unread first' : 'Newest first'}</span>
            </div>
          </div>

          {!posts || lastSeen === undefined || (posts.length > 0 && order.length === 0) ? (
            <div className="hb-card hb-pad hb-empty"><i className="fas fa-spinner fa-spin" aria-hidden="true" /> Loading the hub…</div>
          ) : feed.length === 0 ? (
            <div className="hb-card hb-pad hb-empty">{filter === 'all' ? 'No posts yet. Be the first to share something with the church family!' : `No ${FEED_FILTERS.find((f) => f.key === filter)?.label.toLowerCase()} yet.`}</div>
          ) : feed.map((item, i) => {
            if (item.kind === 'divider') return <div key="divider" className="hb-divider"><i className="fas fa-check" aria-hidden="true" /> You’re all caught up · earlier posts</div>;
            if (item.kind === 'bday') return (
              <div key="bday" className={hl === 'bday' ? 'is-hl-wrap' : ''}>
                <HubBirthday celebrants={celebrants} today={today?.today || manilaDay()} viewer={viewer} dark={dark} joy={joy} canReact={canReact}
                  sel={bdSel} onSel={setBdSel} focusNonce={bdFocus} onReact={bdReact} onWish={bdWish} onThanks={canPost ? thanks : null} showToast={showToast} />
              </div>
            );
            if (item.kind === 'promo') {
              const ready = item.promo === 'isom' ? promoReady.isom : item.promo === 'news' ? promoReady.news : promoReady.campaign;
              if (!ready) return null;
              return <div key={`promo-${item.promo}`} className={hl === item.promo ? 'is-hl-wrap' : ''}><Promo kind={item.promo} isom={promoReady.isom} news={news} campaign={campaign} onHide={() => hidePromo(item.promo)} onOpenNews={onOpenNews} /></div>;
            }
            const p = item.post;
            return (
              <div key={p.id} className={hl === p.id ? 'is-hl-wrap' : ''}>
                <HubPost
                  post={p} viewer={viewer} dark={dark} isNew={isNew(p)} canReact={canReact} canPin={canPin} joy={joy} onOpenEvent={onOpenEvent}
                  onReact={react} onPray={pray} onPhotos={(x, idx) => setLightbox({ post: x, i: idx })} onWho={(x) => setWho(x.id)}
                  onProfile={setProfile} onMessage={message} onPin={pin} onDelete={remove} onReport={report} onSaved={refresh}
                  onCommentCount={(id, n) => patchPost(id, (x) => (x.commentCount === n ? x : { ...x, commentCount: n }))}
                  showToast={showToast} askConfirm={askConfirm}
                />
                {i === feed.length - 1 && posts.length >= 80 && <p className="hb-mut hb-small hb-end">That is the latest 80 posts.</p>}
              </div>
            );
          })}
        </div>

        {/* ---- Right: Today ---- */}
        <aside className="hb-rrail" ref={railRef} aria-label="Today">
          <HubRail
            today={today} viewer={viewer} isom={isomOn ? isom : null} campaign={campaign} onOpenEvent={onOpenEvent}
            onWish={(i) => { setBdSel(i); setBdFocus(Date.now()); goto('bday'); }}
            onMessage={(p) => onMessage({ ...p, images: [] })} onChanged={() => { loadToday().catch(() => {}); refresh(); }}
            askConfirm={askConfirm} showToast={showToast}
          />
        </aside>
      </div>

      {lightbox && <Lightbox post={lightbox.post} index={lightbox.i} onIndex={(i) => setLightbox((l) => ({ ...l, i }))} onClose={() => setLightbox(null)} />}
      {who && <WhoReacted postId={who} dark={dark} onClose={() => setWho(null)} />}
      {profile && <ProfileCard person={profile} dark={dark} onClose={() => setProfile(null)} onMessage={profile.id !== viewer.id ? () => onMessage({ author_id: profile.id, author_name: profile.name, id: null, content: '', images: [] }) : null} />}
    </div>
  );
}
