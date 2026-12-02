'use client';

// This Week's middle column on the home page: watching the services online,
// with the Community Hub inside it. It looks like a player (the worship
// photo, a play button, a chip saying when the next service goes live), with
// comments and reactions drifting up one side. So the first thing it tells a
// visitor is that here you watch *with* the church family, and the door under
// it leads into the hub.
//
// The comments are decoration: a few placeholder words and lines, never
// anyone's posts. HubInvite's "peek inside" follows the same rule.
//
// There are three moments in the week. Between services the chip says when
// it is next live. On Wednesday the Midweek Service comes first. While a
// service streams, the column turns red, says LIVE, the chat drifts faster,
// and the door opens onto the live chat, which plays inside the hub.
// `nowMs` is null on the server (see app/page.js), so the server render and
// the first client render agree. The day-of-week touches arrive on mount.

import { PH_OFFSET_MS, SERVICE_TIMES } from '@/lib/serviceTimes';
import { SUNDAY_LABEL, streamTitle } from '@/lib/sundayService';
import { canOpenSection } from '@/lib/userRoles';
import { reactionIconSrc } from '@/components/community/ReactionIcon';
import { INSIDE, linkFor } from '@/lib/insidePaths';
import './watchTogether.css';

const HUB_PATH = '/dashboard#community-hub';
const SUNDAY = SERVICE_TIMES.find((s) => s.dow === 0);
const WEEK = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const WATCH_DAYS = [0, 3]; // Sunday (the live service) and Wednesday (the Midweek Service)

// The drifting chat: an avatar tint, then the words (null for placeholder
// lines) and whether they are blurred to almost readable.
const CHAT = [
  ['#EBC060', 'Amen!', false],
  ['#D7A13A', 'Good morning!', true],
  ['#C98C2E', null, false],
  ['#E3B44F', 'Thank You, Lord', true],
];
// The hub's own reactions, floating up: which one and how far from the edge.
const FLOATS = [['heart', 2], ['fire', 18], ['praise', 8]];

/**
 * @param {object|null} liveStream  the service streaming now, or null
 * @param {object|null} viewer      the signed-in account on this browser, or null
 * @param {number|null} nowMs       the visitor's clock (null until mounted)
 * @param {boolean} hubOnPage       whether the home page shows the Community Hub section
 * @param {(id: string) => void} onSection  scrolls the home page to a section
 */
export default function WatchTogether({ liveStream, viewer, nowMs, hubOnPage, onSection }) {
  const live = !!liveStream;
  const ph = nowMs ? new Date(nowMs + PH_OFFSET_MS) : null; // the wall clock in Cebu
  const today = ph ? ph.getUTCDay() : null;
  const sundayLater = today === 0 && ph.getUTCHours() * 60 + ph.getUTCMinutes() < SUNDAY.hour * 60 + SUNDAY.minute;
  const wednesday = today === 3;

  const liveTitle = live ? streamTitle(liveStream) : '';
  const title = live
    ? (liveTitle.toLowerCase() === SUNDAY_LABEL.toLowerCase() ? `${SUNDAY_LABEL} is live` : liveTitle)
    : wednesday ? 'Midweek Service' : 'Worship from anywhere';
  let chip = `Next live · Sun ${SUNDAY.time}`;
  if (live) chip = 'Now streaming';
  else if (sundayLater) chip = `Live today · ${SUNDAY.time}`;
  else if (wednesday) chip = 'Today · Wednesday';

  const watchHref = !live ? linkFor('/midweek', viewer) : viewer ? INSIDE.live : '/login?next=%2Fsunday-service';
  const watchText = !live ? 'Watch the Midweek Service' : viewer ? 'Join now' : 'Sign in to watch';

  // The door: a member goes straight into the hub. Anyone else goes to the
  // home page's invitation to it, which explains how to join.
  const member = !!viewer && canOpenSection(viewer, 'community-hub');
  const toInvite = !member && hubOnPage;
  let doorHref = '/signup';
  if (member) doorHref = HUB_PATH;
  else if (toInvite) doorHref = '#community';
  else if (viewer) doorHref = '/dashboard';
  const openDoor = (e) => {
    if (!toInvite) return;
    e.preventDefault();
    onSection('community');
  };

  return (
    <div className={`hp-tw-col hp-wt ${live ? 'is-live' : ''}`}>
      <span className="hp-tw-k">
        {live && <span className="hp-live-dot" aria-hidden="true"></span>}
        {live ? 'Live now' : <>Watch online <span className="hp-wt-together">· together</span></>}
      </span>

      {/* The player. Out of the tab order: the link at the bottom goes to
          the same place, and says so in words. */}
      <a
        className="hp-wt-screen"
        href={watchHref}
        tabIndex={-1}
        aria-label={`${watchText}. Online every Wednesday, and live every Sunday at ${SUNDAY.time}.`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="hp-wt-photo" src="/assets/worship-service.jpg" alt="" loading="lazy" decoding="async" width={1600} height={1069} />
        <span className="hp-wt-scrim" aria-hidden="true"></span>

        <span className="hp-wt-chip" aria-hidden="true">
          {live
            ? <><span className="hp-live-dot"></span><b>LIVE</b></>
            : <span className="hp-wt-chip-dot"></span>}
          {chip}
        </span>

        <span className="hp-wt-play" aria-hidden="true">
          <i className="fas fa-play"></i>
          {!viewer && <span className="hp-wt-lock"><i className="fas fa-lock"></i></span>}
        </span>

        <span className="hp-wt-stream" aria-hidden="true">
          {CHAT.map(([tint, words, blurred], i) => (
            <span key={tint} className="hp-wt-msg" style={{ '--wt-i': i }}>
              <span className="hp-wt-face is-small" style={{ '--wt-tint': tint }}><i className="fas fa-user"></i></span>
              {words
                ? <span className="hp-wt-bubble"><span className={blurred ? 'hp-wt-blur' : undefined}>{words}</span></span>
                : <span className="hp-wt-bubble hp-wt-lines"><i></i><i></i></span>}
            </span>
          ))}
          {FLOATS.map(([type, x], i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={type} className="hp-wt-float" src={reactionIconSrc(type, { active: true })} alt="" width={16} height={16} style={{ '--wt-i': i, '--wt-x': `${x}px` }} />
          ))}
        </span>

        <span className="hp-wt-cap">
          <span className="hp-wt-title">{title}</span>
          <span className="hp-wt-week" aria-hidden="true">
            <span className="hp-wt-days">
              {WEEK.map((d, i) => (
                <span key={`${d}${i}`}className={`hp-wt-day${WATCH_DAYS.includes(i) ? ' is-on' : ''}${i === today ? ' is-today' : ''}`}>{d}</span>
              ))}
            </span>
            Wed &amp; Sun
          </span>
        </span>
      </a>

      <a className="hp-wt-door" href={doorHref} onClick={openDoor}>
        <span className="hp-wt-glint" aria-hidden="true"></span>
        <span className="hp-wt-faces" aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <span className="hp-wt-face is-church"><img src="/assets/LOGO.png" alt="" width={20} height={20} /></span>
          <span className="hp-wt-face" style={{ '--wt-tint': '#EBC060' }}><i className="fas fa-user"></i></span>
          <span className="hp-wt-face" style={{ '--wt-tint': '#C98C2E' }}><i className="fas fa-user"></i></span>
        </span>
        <span className="hp-wt-door-t">
          <b>{live ? 'Join the live chat' : 'Never watch alone'}</b>
          <small>{live ? 'Inside the Community Hub' : 'Live chat in the Community Hub'}</small>
        </span>
        <span className="hp-wt-go" aria-hidden="true"><i className="fas fa-arrow-right"></i></span>
      </a>

      <a className="hp-tw-link hp-wt-watch" href={watchHref}>
        {watchText} <i className="fas fa-arrow-right" aria-hidden="true"></i>
      </a>
    </div>
  );
}
