'use client';

// The home page's invitation to the Community Hub, laid out like an
// advertisement: the pitch on the left (what members do there and the way in
// for whoever is looking - a visitor, a Guest waiting to be welcomed as a
// member, or a member), and on the right a gold panel of abstract shapes with
// the hub on a laptop and a phone. Every feature named is in the hub today.
//
// The laptop and phone are one drawing, scaled to the column (.hp-hub-devices
// in home.css). The post, names and messages in it are an illustration, not
// anyone's real posts. The reactions are the hub's own animated icons.

import { useCallback, useEffect, useRef, useState } from 'react';
import { canOpenSection } from '@/lib/userRoles';
import {
  ReactionIcon, REACTION_TYPES, REACTION_PLAY_MS, preloadReactionIcons, prefersReducedMotion, reactionPlaySrc,
} from './ReactionIcon';

const HUB_PATH = '/dashboard#community-hub';

const FEATURES = [
  ['Share your moments', 'Photo posts and collages, and the verses that speak to you.'],
  ['Encourage each other', 'React with Love, Fire or Praise, and leave a comment.'],
  ['Celebrate birthdays', 'See today’s celebrants and send the family’s wishes.'],
  ['Worship together live', 'Watch the Sunday service in the hub with live chat.'],
];

const REACTION_LABEL = { heart: 'Love', fire: 'Fire', praise: 'Praise' };

const CHAT = [
  ['Grace', 'Amen! What a word this morning.', '#E9C46A'],
  ['Mark', 'Praying for everyone joining online.', '#B9C3D9'],
  ['Liza', 'Hello from the youth group!', '#E8A6A6'],
  ['Ben', 'Thank you, Pastor. So blessed.', '#A8D5BA'],
  ['Ruth', 'Singing along from home.', '#D9B8E8'],
];

// The hub's three reactions, the real icons, playing their animations one
// after another when they come into view, again every few seconds while they
// stay in view, and when someone points at them. Still for reduced motion.
// The drawing is always the light theme, so the icons are too.
function HubReactions() {
  const [plays, setPlays] = useState({});
  const boxRef = useRef(null);
  const timers = useRef([]);

  const later = (fn, ms) => { timers.current.push(setTimeout(fn, ms)); };
  const playAll = useCallback(() => {
    if (prefersReducedMotion()) return;
    REACTION_TYPES.forEach((type, i) => later(() => {
      const play = reactionPlaySrc(type, false);
      setPlays((prev) => ({ ...prev, [type]: play.src }));
      later(() => {
        setPlays((prev) => (prev[type] === play.src ? { ...prev, [type]: undefined } : prev));
        play.release();
      }, REACTION_PLAY_MS);
    }, i * 260));
  }, []);

  useEffect(() => {
    const el = boxRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    let loop = null;
    let shown = false;
    // Fetch the animations a little before they are needed...
    const near = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { preloadReactionIcons(); near.disconnect(); }
    }, { rootMargin: '600px 0px' });
    // ...and play while the drawing is on screen.
    const seen = new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !shown) {
        shown = true;
        later(playAll, 350);
        loop = setInterval(playAll, 7000);
      } else if (!e.isIntersecting && shown) {
        shown = false;
        clearInterval(loop);
      }
    }, { threshold: 0.6 });
    near.observe(el);
    seen.observe(el);
    const pending = timers.current;
    return () => { near.disconnect(); seen.disconnect(); clearInterval(loop); pending.forEach(clearTimeout); };
  }, [playAll]);

  return (
    <span className="hp-hub-rx" ref={boxRef} onMouseEnter={playAll}>
      {REACTION_TYPES.map((type) => (
        <span key={type} className="hp-hub-rx-i">
          <ReactionIcon type={type} active size={14} src={plays[type]} />
          {REACTION_LABEL[type]}
        </span>
      ))}
    </span>
  );
}

// Abstract shapes in the site's golds: a sun with rings at the top right, a
// wave, a deep-gold half circle at the bottom left, streaks and sparkles.
function GoldArt() {
  const star = (s) => `M0 ${-s}L${s * 0.22} ${-s * 0.22}L${s} 0L${s * 0.22} ${s * 0.22}L0 ${s}L${-s * 0.22} ${s * 0.22}L${-s} 0L${-s * 0.22} ${-s * 0.22}Z`;
  const dots = [];
  for (let r = 0; r < 3; r += 1) for (let c = 0; c < 6; c += 1) dots.push([30 + c * 18, 26 + r * 18]);
  return (
    <svg className="hp-hub-goldart" viewBox="0 0 600 880" preserveAspectRatio="xMaxYMin slice" aria-hidden="true" focusable="false">
      <circle cx="560" cy="60" r="310" fill="#FFD235" />
      <circle cx="560" cy="60" r="200" fill="#FFE169" />
      <circle cx="560" cy="60" r="110" fill="#FFF3C4" opacity="0.8" />
      <g fill="none" stroke="#FFF3C4" strokeWidth="2">
        <circle cx="560" cy="60" r="250" opacity="0.9" />
        <circle cx="560" cy="60" r="360" opacity="0.7" />
        <circle cx="560" cy="60" r="420" opacity="0.5" />
      </g>
      <path d="M-20 470C110 410 230 560 380 500S590 420 640 470L640 520C560 480 470 590 340 560S90 470-20 530Z" fill="#FFE169" opacity="0.75" />
      <circle cx="30" cy="990" r="250" fill="#C9980B" />
      <circle cx="30" cy="990" r="170" fill="#926C15" />
      <circle cx="30" cy="990" r="300" fill="none" stroke="#926C15" strokeWidth="2" opacity="0.5" />
      <path d="M260 880L600 540L600 600L320 880Z" fill="#FFD235" opacity="0.9" />
      <path d="M350 880L600 630L600 650L370 880Z" fill="#FFF3C4" opacity="0.8" />
      <g fill="#926C15" opacity="0.5">
        {dots.map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="2.4" />)}
      </g>
      <g transform="translate(250 44)"><path className="hp-hub-spark" d={star(16)} fill="#FFFFFF" /></g>
      <g transform="translate(292 70)"><path className="hp-hub-spark s2" d={star(7)} fill="#1A1A2E" /></g>
      <g transform="translate(276 770)"><path className="hp-hub-spark s3" d={star(12)} fill="#FFFFFF" /></g>
      <circle cx="232" cy="808" r="5" fill="#1A1A2E" />
    </svg>
  );
}

function HubDevices({ churchName }) {
  return (
    <div
      className="hp-hub-devices"
      role="img"
      aria-label="The Community Hub on a laptop and a phone: a pinned post from the church with photos and Love, Fire and Praise reactions, today's birthdays, the Verse of the Hour, and the Sunday service playing live with a live chat."
    >
      <div className="hp-lap">
        <div className="hp-lap-lid">
          <div className="hp-lap-screen">
            <div className="hp-lap-top">
              <b>Community Hub</b>
              <span className="on">Feed</span>
              <span>Birthdays</span>
              <span>Live</span>
              <i className="hp-hub-chip">Members</i>
            </div>
            <div className="hp-lap-body">
              <div className="hp-lap-col">
                <div className="hp-lap-card hp-lap-compose">
                  <span className="hp-lap-av" />
                  <span className="hp-lap-ph">Share something with the community…</span>
                  <i className="hp-hub-chip">Photo</i>
                  <i className="hp-hub-chip">Bible Verse</i>
                </div>
                <div className="hp-lap-card hp-lap-post">
                  <div className="hp-lap-head">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <span className="hp-lap-church"><img src="/assets/LOGO.png" alt="" /></span>
                    <span className="hp-lap-who"><b>{churchName}</b><small>From the pastors</small></span>
                    <i className="hp-hub-chip">Pinned</i>
                  </div>
                  <p>What a joyful Sunday, church family! Thank you to everyone who served. See you in the hub this week.</p>
                  {/* eslint-disable @next/next/no-img-element */}
                  <div className="hp-lap-coll">
                    <img src="/assets/486370930_1063901569097211_1202905913946248941_n.jpg" alt="" loading="lazy" decoding="async" />
                    <img src="/assets/worship-service.jpg" alt="" loading="lazy" decoding="async" />
                    <img src="/assets/friday-bible-study.jpg" alt="" loading="lazy" decoding="async" />
                  </div>
                  {/* eslint-enable @next/next/no-img-element */}
                  <div className="hp-lap-react"><HubReactions /><small>Comment</small></div>
                </div>
              </div>
              <div className="hp-lap-col">
                <div className="hp-lap-card hp-lap-bday">
                  <b>Birthdays today</b>
                  <span className="hp-lap-avs"><span /><span /><span /></span>
                  <small>A verse for each</small>
                  <em>Leave a wish</em>
                </div>
                <div className="hp-lap-card hp-lap-note">
                  <b>Verse of the Hour</b>
                  <p>“And let us consider how we may spur one another on toward love and good deeds.”</p>
                  <small>Hebrews 10:24</small>
                </div>
                <div className="hp-lap-card hp-lap-note">
                  <b>Bible fun fact</b>
                  <p>The Bible was written over about 1,500 years by around 40 authors.</p>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className="hp-lap-base" />
      </div>

      <div className="hp-ph">
        <div className="hp-ph-screen">
          <div className="hp-ph-head"><b>Sunday Service</b><span className="hp-ph-live"><i />Live</span></div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="hp-ph-video" src="/assets/worship-service.jpg" alt="" loading="lazy" decoding="async" />
          <div className="hp-ph-info"><b>{churchName}</b><small>Watching together in the hub</small></div>
          <div className="hp-ph-chat">
            <b>Live chat</b>
            {CHAT.map(([who, text, color]) => (
              <div key={who} className="hp-ph-msg">
                <span style={{ background: color }} />
                <div><b>{who}</b><p>{text}</p></div>
              </div>
            ))}
          </div>
          <div className="hp-ph-input"><span>Say something…</span><i>Send</i></div>
        </div>
      </div>
    </div>
  );
}

/**
 * @param {object|null} viewer   the signed-in account on this browser, or null
 * @param {string} churchName    whose posts the hub's pinned post is from
 * @param {string} messengerUrl  where a Guest writes to the church office
 */
export default function HubInvite({ viewer, churchName, messengerUrl }) {
  const member = !!viewer && canOpenSection(viewer, 'community-hub');
  const guest = !!viewer && !member;

  return (
    <section id="community" className="hp-hub" aria-labelledby="hp-hub-title">
      <div className="hp-hub-copy">
        <span className="hp-hub-eye">
          Community Hub
          <span className="hp-hub-lock"><i className="fas fa-lock" aria-hidden="true"></i> Members only</span>
        </span>
        <h2 id="hp-hub-title">Church doesn’t end on Sunday.</h2>
        <p className="hp-hub-sub">Community Hub is the members-only space where our church family shares what God is doing, encourages one another and celebrates together, every day of the week.</p>
        <ul className="hp-hub-feats">
          {FEATURES.map(([title, text]) => (
            <li key={title}><strong>{title}</strong><span>{text}</span></li>
          ))}
        </ul>
        <div className="hp-hub-ctas">
          {member ? (
            <>
              <a className="hp-hub-btn" href={HUB_PATH}>Open the Community Hub</a>
              <span className="hp-hub-note">Welcome back, {viewer.firstname}. See what the family is sharing today.</span>
            </>
          ) : guest ? (
            <>
              <a className="hp-hub-btn" href={messengerUrl} target="_blank" rel="noopener noreferrer">Message the church office</a>
              <span className="hp-hub-note"><b>You’re signed in as a Guest.</b> Once the church welcomes you as a member, the hub opens in your dashboard.</span>
            </>
          ) : (
            <>
              <a className="hp-hub-btn" href={`/signup?next=${encodeURIComponent(HUB_PATH)}`}>Create your free account</a>
              <a className="hp-hub-btn is-ghost" href={`/login?next=${encodeURIComponent(HUB_PATH)}`}>Log in</a>
              <span className="hp-hub-note">Free, and Google sign-in works. <b>New accounts are welcomed as members by the church office</b>, then the hub opens.</span>
            </>
          )}
        </div>
      </div>

      <div className="hp-hub-art">
        <div className="hp-hub-gold"><GoldArt /></div>
        <div className="hp-hub-stage">
          <HubDevices churchName={churchName} />
          <div className="hp-hub-cap">
            <strong>On your laptop and your phone.</strong>
            <span>The same hub at home or at church, and the Sunday service wherever you are.</span>
          </div>
        </div>
      </div>
    </section>
  );
}
