'use client';

// The service stage ("Sanctuary Stage", design A of the Service Pages
// designs): the pieces both /sunday-service + /midweek
// (components/services/ServiceClient) and Dashboard > Live
// (components/live/LivePage) are built from, so the two look and work alike.
//
//   StageScreen    the player: a Sunday Service playing, a video's poster
//                  opening on Facebook, or the sign-in card (SignInGate)
//   LiveChat       a Sunday Service's chat beside the player (LockedChat for
//                  somebody not signed in: no comments shown)
//   StageMeta      the service's title, date and speaker, with its buttons
//   NextLive       when the next Sunday Service goes live
//   TithesStrip    Tithes & Offering under the stage - for a signed-in
//                  account only (any role, a Guest too); a visitor is asked to
//                  sign in instead
//   Shelf          a row of services to pick from
//   MidweekHero    a Midweek or Special Service: its thumbnail and the way to
//                  Facebook

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import MidweekThumbnail from '@/components/midweek/MidweekThumbnail';
import { GiveModal, useGiveReturn } from '@/components/giving/GiveModal';
import { PRESET_AMOUNTS, peso } from '@/lib/giving';
import { serviceDate } from '@/lib/serviceVideos';
import { SUNDAY_TIME } from '@/lib/sundayService';
import { checkWords } from '@/lib/chat';
import { longDay, nextSunday, untilText } from './stageTime';
import './stage.css';

const enc = encodeURIComponent;

export function Thumb({ item }) {
  return <MidweekThumbnail template={item.template} title={item.title} date={item.date} speaker={item.speaker} label={item.label} showPlayIcon={false} />;
}

function ago(ts) {
  const t = new Date(ts).getTime();
  if (!t) return '';
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 50) return 'now';
  if (s < 3600) return `${Math.round(s / 60)}m`;
  if (s < 86400) return `${Math.round(s / 3600)}h`;
  return new Date(t).toLocaleDateString('en-US', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric' });
}
const initials = (name) => String(name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
const hue = (s) => [...String(s || '')].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 360, 7);

function Avatar({ name, picture }) {
  if (picture) return <img className="sg-av" src={picture} alt="" loading="lazy" />;
  return <span className="sg-av" style={{ '--h': hue(name) }} aria-hidden="true">{initials(name)}</span>;
}

// ---- The sign-in card, where the video goes ----
export function SignInGate({ item, next, message, live = false, kind = 'sunday' }) {
  return (
    <div className="sg-gate" role="region" aria-label="Sign in to watch">
      <div>
        <span className="sg-gate-lock" aria-hidden="true"><i className="fas fa-lock"></i></span>
        <h3>{live ? 'We are live. Sign in to join the Sunday Service' : <>Sign in to watch <span>{item?.title || 'our services'}</span></>}</h3>
        <p>
          {message || (kind === 'sunday'
            ? 'Our services online are for our church family. A free Guest account takes a minute, and with it you can also chat with the church and give your tithes and offering online.'
            : 'Our services online are for our church family. A free Guest account takes a minute, and a Guest account is all you need.')}
        </p>
        <div className="sg-gate-btns">
          <a href={`/login?next=${enc(next)}`} className="sg-btn">Log in to watch</a>
          <a href={`/signup?next=${enc(next)}`} className="sg-btn is-ghost">Create a free account</a>
        </div>
        <small>You will come right back to this service once you are signed in.</small>
      </div>
    </div>
  );
}

// ---- The player ----
// media: from useServiceMedia - null while asking, { src, link }, { note }.
export function StageScreen({ item, media, active = true, gate = null, hearts = [], onFacebook }) {
  let inner;
  if (gate) {
    inner = <div className="sg-screen is-gate"><span className="sg-art" aria-hidden="true"><Thumb item={item} /></span>{gate}</div>;
  } else if (media?.note) {
    inner = <div className="sg-screen is-note"><span className="sg-art" aria-hidden="true"><Thumb item={item} /></span><p>{media.note}</p></div>;
  } else if (item.plays) {
    inner = active && media?.src ? (
      <div className="sg-screen">
        <iframe src={media.src} title={item.title} allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share" allowFullScreen></iframe>
      </div>
    ) : (
      <div className="sg-screen is-wait"><span className="sg-art" aria-hidden="true"><Thumb item={item} /></span><span className="sg-spin" aria-label="Opening the service"></span></div>
    );
  } else {
    inner = (
      <div className="sg-screen is-poster">
        <span className="sg-art" aria-hidden="true"><Thumb item={item} /></span>
        {media?.link ? (
          <a className="sg-pill is-fb" href={media.link} target="_blank" rel="noopener noreferrer" onClick={onFacebook} aria-label={`Watch ${item.title} on Facebook (opens Facebook)`}>
            <i className="fab fa-facebook" aria-hidden="true"></i> Watch on Facebook
          </a>
        ) : <span className="sg-pill"><span className="sg-spin is-small is-dark" aria-hidden="true"></span> Getting the video…</span>}
      </div>
    );
  }
  return (
    <div className="sg-screen-wrap">
      {inner}
      {!gate && (
        <span className={`sg-flag ${item.live ? 'is-live' : ''}`}>
          {item.live ? <><span className="sg-dot" aria-hidden="true"></span> Live</> : item.plays ? 'Replay' : item.label}
        </span>
      )}
      <div className="sg-hearts" aria-hidden="true">
        {hearts.map((h) => <i key={h.id} className="fas fa-heart" style={{ '--x': `${h.x}px`, animationDelay: `${h.d}ms` }}></i>)}
      </div>
    </div>
  );
}

// ---- The chat beside the player ----
export function LiveChat({ item, room, viewer, onSend, onLike, onDelete, openChat }) {
  const [text, setText] = useState('');
  const [reply, setReply] = useState(null); // { id, name }
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState(null); // { message, care }
  const [confirmDel, setConfirmDel] = useState(null);
  const listRef = useRef(null);
  const stick = useRef(true);
  const inputRef = useRef(null);
  const comments = room?.comments || [];
  const total = comments.reduce((n, c) => n + 1 + (c.replies?.length || 0), 0);
  const warn = checkWords(text);

  useEffect(() => { setText(''); setReply(null); setProblem(null); stick.current = true; }, [item?.id]);
  // Keep to the newest while the reader is at the bottom.
  useEffect(() => {
    const el = listRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [total, room?.id]);
  const onScroll = () => {
    const el = listRef.current;
    if (el) stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };

  const send = async () => {
    const body = text.trim();
    if (!body || sending) return;
    if (warn === 'abusive') { setProblem({ message: 'Please keep the chat kind. Try saying it another way.' }); return; }
    setSending(true);
    setProblem(null);
    const res = await onSend(body, reply?.id || null);
    setSending(false);
    if (res.ok) {
      setText('');
      setReply(null);
      stick.current = true;
    } else {
      setProblem({ message: res.message || 'Your comment was not sent. Please try again.', care: res.care });
    }
  };

  const row = (c, isReply) => {
    const mine = c.user_id === viewer?.id;
    return (
      <li key={c.id} className={`sg-msg ${isReply ? 'is-reply' : ''} ${mine ? 'is-mine' : ''}`}>
        <Avatar name={c.user_name} picture={c.user_picture} />
        <div className="sg-msg-main">
          <div className="sg-msg-top">
            <b>{mine ? 'You' : c.user_name || 'Member'}</b>
            <time dateTime={c.created_at}>{ago(c.created_at)}</time>
          </div>
          <p>{c.content}</p>
          <div className="sg-msg-acts">
            <button type="button" className={c.liked ? 'on' : ''} onClick={() => onLike(c.id)} aria-pressed={!!c.liked} aria-label={c.liked ? 'Unlike' : 'Like'}>
              <i className={`${c.liked ? 'fas' : 'far'} fa-heart`} aria-hidden="true"></i>{c.likeCount > 0 && <span>{c.likeCount}</span>}
            </button>
            {!isReply && (
              <button type="button" onClick={() => { setReply({ id: c.id, name: c.user_name || 'Member' }); inputRef.current?.focus(); }}>Reply</button>
            )}
            {mine && (confirmDel === c.id ? (
              <span className="sg-del-ask">
                Delete?
                <button type="button" className="is-danger" onClick={() => { setConfirmDel(null); onDelete(c.id); }}>Yes</button>
                <button type="button" onClick={() => setConfirmDel(null)}>No</button>
              </span>
            ) : (
              <button type="button" onClick={() => setConfirmDel(c.id)} aria-label="Delete your comment"><i className="far fa-trash-can" aria-hidden="true"></i></button>
            ))}
          </div>
        </div>
      </li>
    );
  };

  return (
    <aside className="sg-chat" aria-label={item.live ? 'Live chat' : 'Comments'}>
      <div className="sg-chat-head">
        <h3>{item.live ? <><span className="sg-dot" aria-hidden="true"></span> Live chat</> : 'Comments'}</h3>
        <span>{total} {total === 1 ? 'comment' : 'comments'}</span>
      </div>
      <ol className="sg-chat-list" ref={listRef} onScroll={onScroll} aria-live="polite">
        {!room?.loaded && <li className="sg-chat-empty"><span className="sg-spin is-small" aria-hidden="true"></span> Loading the chat…</li>}
        {room?.loaded && total === 0 && (
          <li className="sg-chat-empty">
            <i className="far fa-comments" aria-hidden="true"></i>
            {item.live ? 'Say hello to the church family. Where are you watching from?' : 'No comments on this service yet.'}
          </li>
        )}
        {comments.map((c) => (
          <li key={`t-${c.id}`} className="sg-thread">
            <ol>
              {row(c, false)}
              {(c.replies || []).map((r) => row(r, true))}
            </ol>
          </li>
        ))}
      </ol>
      <div className="sg-compose">
        {problem && (
          <div className={`sg-problem ${problem.care ? 'is-care' : ''}`} role="alert">
            <span>{problem.message}</span>
            {problem.care && openChat && <button type="button" onClick={openChat}>Talk to a Pastor</button>}
          </div>
        )}
        {reply && (
          <div className="sg-replying">
            <span>Replying to <b>{reply.name}</b></span>
            <button type="button" onClick={() => setReply(null)} aria-label="Cancel reply"><i className="fas fa-xmark" aria-hidden="true"></i></button>
          </div>
        )}
        <div className={`sg-input ${warn === 'abusive' ? 'is-warn' : ''}`}>
          <input
            ref={inputRef}
            value={text}
            maxLength={1000}
            onChange={(e) => { setText(e.target.value); if (problem) setProblem(null); }}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
            placeholder={reply ? `Reply to ${reply.name}…` : item.live ? 'Say something to the church family…' : 'Write a comment…'}
            aria-label="Your comment"
          />
          <button type="button" onClick={send} disabled={!text.trim() || sending} aria-label="Send">
            {sending ? <span className="sg-spin is-small is-dark" aria-hidden="true"></span> : <i className="fas fa-paper-plane" aria-hidden="true"></i>}
          </button>
        </div>
        {warn === 'abusive' && <small className="sg-warn">That might hurt someone. Could you say it more kindly?</small>}
      </div>
    </aside>
  );
}

// For somebody not signed in: the chat's place, with nobody's words in it.
export function LockedChat({ next, live = false }) {
  return (
    <aside className="sg-chat is-locked" aria-label="Live chat">
      <div className="sg-chat-head">
        <h3>{live ? <><span className="sg-dot" aria-hidden="true"></span> Live chat</> : 'Comments'}</h3>
      </div>
      <ol className="sg-chat-list" aria-hidden="true">
        {[72, 54, 86, 48, 66, 58].map((w, i) => (
          <li key={i} className="sg-ghost"><span className="sg-av"></span><span><i style={{ width: `${w}%` }}></i><i style={{ width: `${w - 22}%` }}></i></span></li>
        ))}
      </ol>
      <div className="sg-chat-join">
        <p>Sign in to chat with the church family.</p>
        <a className="sg-btn" href={`/login?next=${enc(next)}`}>Log in</a>
      </div>
    </aside>
  );
}

// ---- When the next Sunday Service goes live ----
export function NextLive({ now }) {
  if (!now) return null;
  const n = nextSunday(now);
  return (
    <span className="sg-next">
      <i className="fas fa-tower-broadcast" aria-hidden="true"></i>
      {n.started ? 'Starting soon' : 'Next live'} <b>{n.today ? 'Today' : longDay(n.at)}, {SUNDAY_TIME}</b>
      {!n.started && <> · {untilText(n.at - now)}</>}
    </span>
  );
}

// ---- About the service, with its buttons ----
export function StageMeta({ item, watched = false, children, aside = null }) {
  const date = serviceDate(item.date);
  return (
    <div className="sg-meta">
      <div className="sg-meta-main">
        <div className="sg-tags">
          {item.live
            ? <span className="sg-livetag"><span className="sg-dot" aria-hidden="true"></span> Live</span>
            : <span className={`sg-kind is-${item.category}`}>{item.label}</span>}
          {date && <span>{date.long}</span>}
          {watched && !item.live && <span className="sg-seen"><i className="fas fa-check" aria-hidden="true"></i> Watched</span>}
        </div>
        <h2>{item.title}</h2>
        {item.speaker && <p className="sg-speaker">{item.speaker}</p>}
        {item.description && <p className="sg-desc">{item.description}</p>}
      </div>
      <div className="sg-acts">{aside}{children}</div>
    </div>
  );
}

// ---- Tithes & Offering, under the Sunday Service ----
// Signed in (any account): the amounts and Give, opening the giving steps
// (components/giving/GiveModal) with the amount chosen. Not signed in: why to
// sign in, and the way back here (/sunday-service#give is the site's
// "Tithes & Offering" link).
export function TithesStrip({ signedIn, giverName, next = '/sunday-service#give', myGivingHref, onMyGiving }) {
  const [open, setOpen] = useState(null); // null, or { amount }
  // Back from HitPay with a tithe or offering: the window opens again by itself.
  const [resume, clearResume] = useGiveReturn({ mode: 'tithes', off: !signedIn });
  if (!signedIn) {
    return (
      <section id="give" className="sg-plate is-locked" aria-labelledby="sg-give-title">
        <span className="sg-plate-lock" aria-hidden="true"><i className="fas fa-lock"></i></span>
        <div className="sg-plate-text">
          <h3 id="sg-give-title">Tithes &amp; Offering</h3>
          <p>Sign in to give your tithes and offering online, by GCash, Maya or bank transfer. A free Guest account is enough.</p>
        </div>
        <div className="sg-plate-btns">
          <a className="sg-btn" href={`/login?next=${enc(next)}`}>Log in to give</a>
          <a className="sg-btn is-soft" href={`/signup?next=${enc(next)}`}>Create a free account</a>
        </div>
      </section>
    );
  }
  return (
    <section id="give" className="sg-plate" aria-labelledby="sg-give-title">
      <img src="/heart-jar/gold-hearts/heart-gold.png" alt="" className="sg-plate-heart" />
      <div className="sg-plate-text">
        <h3 id="sg-give-title">Tithes &amp; Offering</h3>
        <p>Give during the service, by GCash, Maya or bank transfer.</p>
        <p className="sg-plate-who">
          Giving as {giverName}
          {(myGivingHref || onMyGiving) && <> · {myGivingHref ? <a href={myGivingHref}>My giving</a> : <button type="button" onClick={onMyGiving}>My giving</button>}</>}
        </p>
      </div>
      <div className="sg-amts" role="group" aria-label="Choose an amount">
        {PRESET_AMOUNTS.map((n) => <button key={n} type="button" onClick={() => setOpen({ amount: n })}>{peso(n)}</button>)}
      </div>
      <button type="button" className="sg-btn sg-plate-give" onClick={() => setOpen({})}>Give</button>
      {(open || resume) && <GiveModal mode="tithes" preset={open?.amount ? { fund: 'Tithes', amount: open.amount } : null} resume={open ? null : resume} onClose={() => { setOpen(null); clearResume(); }} />}
    </section>
  );
}

// ---- A row of services ----
// Each opens by its own address (hrefOf, the public pages) or in place
// (onPick, the dashboard).
export function Shelf({ title, more = null, items, currentKey, watched = {}, signedIn = true, hrefOf, onPick }) {
  if (!items.length) return null;
  return (
    <section className="sg-shelf" aria-label={title}>
      <div className="sg-shelf-head"><h3>{title}</h3>{more}</div>
      <ol className="sg-row">
        {items.map((i) => {
          const on = i.key === currentKey;
          const d = serviceDate(i.date);
          const body = (
            <>
              <span className="sg-tile-art">
                <Thumb item={i} />
                {i.live ? <span className="sg-badge is-live"><span className="sg-dot" aria-hidden="true"></span> Live</span>
                  : !signedIn ? <span className="sg-badge"><i className="fas fa-lock" aria-hidden="true"></i> Sign in</span>
                    : <span className="sg-badge">{i.plays ? <><i className="fas fa-play" aria-hidden="true"></i> Plays here</> : <><i className="fab fa-facebook" aria-hidden="true"></i> Facebook</>}</span>}
                {on && <span className="sg-now">Now showing</span>}
              </span>
              <strong>{i.title}</strong>
              <small>{[i.speaker, d?.medium].filter(Boolean).join(' · ')}</small>
              {signedIn && watched[i.key] && !i.live && <span className="sg-seen"><i className="fas fa-check" aria-hidden="true"></i> Watched</span>}
            </>
          );
          return (
            <li key={i.key}>
              {hrefOf
                ? <Link href={hrefOf(i)} prefetch={false} className={`sg-tile ${on ? 'is-on' : ''}`} aria-current={on ? 'page' : undefined}>{body}</Link>
                : <button type="button" className={`sg-tile ${on ? 'is-on' : ''}`} onClick={() => onPick(i)} aria-current={on ? 'true' : undefined}>{body}</button>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

// ---- A Midweek or Special Service: it opens on Facebook ----
export function MidweekHero({ item, media, signedIn, next, watched = false, onFacebook, children }) {
  const date = serviceDate(item.date);
  return (
    <div className="sg-hero">
      <div className="sg-hero-art">
        <Thumb item={item} />
        {!signedIn ? (
          <a className="sg-pill" href={`/login?next=${enc(next)}`}><i className="fas fa-lock" aria-hidden="true"></i> Sign in to watch</a>
        ) : media?.link ? (
          <a className="sg-pill is-fb" href={media.link} target="_blank" rel="noopener noreferrer" onClick={onFacebook} aria-label={`Watch ${item.title} on Facebook (opens Facebook)`}>
            <i className="fab fa-facebook" aria-hidden="true"></i> Watch on Facebook
          </a>
        ) : media?.note ? (
          <span className="sg-pill">{media.note}</span>
        ) : <span className="sg-pill"><span className="sg-spin is-small is-dark" aria-hidden="true"></span> Getting the video…</span>}
      </div>
      <div className="sg-hero-meta">
        <div className="sg-tags">
          <span className={`sg-kind is-${item.category}`}>{item.label}</span>
          {date && <span>{date.long}</span>}
          {signedIn && watched && <span className="sg-seen"><i className="fas fa-check" aria-hidden="true"></i> Watched</span>}
        </div>
        <h2>{item.title}</h2>
        {item.speaker && <p className="sg-speaker">{item.speaker}</p>}
        {item.description && <p className="sg-desc">{item.description}</p>}
        <div className="sg-acts">{children}</div>
        <p className="sg-fine">Opens on Facebook in a new tab, or in the Facebook app on a phone.</p>
      </div>
    </div>
  );
}
