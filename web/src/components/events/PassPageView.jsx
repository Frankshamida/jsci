'use client';

// /pass/<token> - what the Event Pass QR opens, made like the event's poster
// and sized to one screen (design canvas 53dPMVVtpriHduEGX9pq4N):
//
//   computer  two columns that fill the window. Left, on navy: the poster
//             (the church's own picture, or one drawn from the title, the date
//             and the place), the countdown and Add to my calendar. Right:
//             where the registration stands, the date, time and place, the
//             pass as a ticket with its QR, its buttons and the three steps.
//   phone     the same on one screen: a small poster beside the title, the
//             ticket with the QR at its side, and the buttons at the bottom.
//
// One tree for both: on a phone the two columns let their parts out
// (display: contents) into one grid (passPage.css). Only what has no state of
// its own is drawn twice (the date card), so the payment window and the
// buttons exist once. A pass that is not found says so kindly, with the way
// to look it up (the page wraps that one in the site's navbar and footer).

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import './eventPass.css';
import './passPage.css';
import { useBranding } from '@/components/BrandingProvider';
import ThemeSync from '@/components/errors/ThemeSync';
import { peso, pillOf } from '@/lib/eventPass';
import { googleCalendarUrl, icsFile } from '@/lib/passCalendar';
import CheckRegistration from './CheckRegistration';
import PassPayByCard from './PassPayByCard';
import PassPayByWallet from './PassPayByWallet';
import { usePassActions, usePassQr } from './PassCard';

// ---- Icons: thin strokes, coloured by the text around them ----
const PATHS = {
  back: <path d="M15 18l-6-6 6-6" />,
  calendar: <><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></>,
  calendarPlus: <><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18M12 13v6M9 16h6" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  pin: <><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></>,
  go: <path d="M3 11l18-8-8 18-2-8-8-2z" />,
  check: <path d="M5 12.5l4.5 4.5L19 7" />,
  save: <path d="M12 3v12M7 10l5 5 5-5M5 21h14" />,
  link: <><path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1" /><path d="M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1" /></>,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 7l9 6 9-6" /></>,
  share: <><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4" /></>,
  expand: <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  wait: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  alert: <><path d="M12 8v5" /><path d="M12 16.5v.5" /></>,
  google: <><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M3 10h18M8 2v4M16 2v4" /></>,
  file: <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 14h6M9 17h4" /></>,
};
function Ico({ name, size = 18, stroke = 2 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {PATHS[name]}
    </svg>
  );
}

// ---- The poster ----
// A drawn poster's title: a short first word as the small line above
// ("YOUTH"), the rest in the serif, the last word gold and italic ("Night"),
// sized to fit (in container units of the poster's own width).
function posterWords(title) {
  const words = String(title || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return { kicker: '', lead: 'Event', tail: '', size: 15 };
  let kicker = '';
  let rest = words;
  if (words.length >= 3 && words.length <= 5 && words[0].length <= 10) {
    kicker = words[0];
    rest = words.slice(1);
  }
  const tail = rest.length > 1 ? rest[rest.length - 1] : '';
  const lead = rest.length > 1 ? rest.slice(0, -1).join(' ') : rest[0];
  const n = rest.join(' ').length;
  const longest = Math.max(...rest.map((w) => w.length), 1);
  const size = Math.min(n <= 16 ? 15 : n <= 24 ? 12.5 : n <= 36 ? 10 : 8, 150 / longest);
  return { kicker, lead, tail, size: Math.round(size * 10) / 10 };
}

function DrawnPoster({ ev, church }) {
  const t = posterWords(ev.title);
  const d = ev.date;
  return (
    <>
      <svg className="pp-poster-art" viewBox="0 0 380 475" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
        <rect width="380" height="475" fill="#13204a" />
        <rect y="250" width="380" height="225" fill="#18285a" opacity="0.6" />
        <g fill="#ffffff" opacity="0.7"><circle cx="40" cy="70" r="1.2" /><circle cx="330" cy="60" r="1.5" /><circle cx="300" cy="150" r="1" /><circle cx="70" cy="180" r="1.4" /><circle cx="350" cy="250" r="1" /><circle cx="25" cy="300" r="1.1" /><circle cx="120" cy="40" r="1" /><circle cx="260" cy="30" r="1.2" /></g>
        <circle cx="190" cy="112" r="64" fill="#ffc300" opacity="0.1" />
        <circle cx="190" cy="112" r="34" fill="#ffc300" opacity="0.16" />
        <path d="M190 64 L197 105 L238 112 L197 119 L190 160 L183 119 L142 112 L183 105 Z" fill="#ffd76a" />
        <path d="M190 88 L194 108 L214 112 L194 116 L190 136 L186 116 L166 112 L186 108 Z" fill="#fff4cc" transform="rotate(45 190 112)" />
        <path d="M0 392 Q 95 352 190 384 T 380 372 V475 H0 Z" fill="#0c1636" />
        <path d="M0 420 Q 120 392 230 414 T 380 404 V475 H0 Z" fill="#081029" />
      </svg>
      <div className="pp-poster-text">
        <span className="pp-pt-church">{church}</span>
        <span className="pp-pt-title">
          {t.kicker && <span className="pp-pt-kicker">{t.kicker}</span>}
          <span className="pp-pt-lead" style={{ fontSize: `${t.size}cqw` }}>{t.lead}</span>
          {t.tail && <span className="pp-pt-tail" style={{ fontSize: `${t.size}cqw` }}>{t.tail}</span>}
        </span>
        {d && (
          <span className="pp-pt-foot">
            <span className="pp-pt-date"><small>{d.mon}</small><b>{d.day}</b><small>{d.dow}</small></span>
            <span className="pp-pt-where">
              {d.time && <b>{d.time}</b>}
              {ev.place && <span>{ev.place}</span>}
              {ev.city && <span>{ev.city}</span>}
            </span>
          </span>
        )}
        {d && <span className="pp-pt-mini">{[d.dow, `${d.mon} ${d.day}`, d.time].filter(Boolean).join(' · ')}</span>}
      </div>
    </>
  );
}

function Poster({ ev, church, onOpen }) {
  return (
    <div className={`pp-poster${ev.poster ? ' has-image' : ''}`}>
      {ev.poster ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="pp-poster-blur" src={ev.poster} alt="" aria-hidden="true" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="pp-poster-img" src={ev.poster} alt={`Poster for ${ev.title}`} />
        </>
      ) : (
        <DrawnPoster ev={ev} church={church} />
      )}
      <button type="button" className="pp-poster-open" onClick={onOpen} aria-label="View the poster bigger">
        <Ico name="expand" size={15} />
      </button>
    </div>
  );
}

function PosterBig({ ev, church, onClose }) {
  const closeBtn = useRef(null);
  useEffect(() => {
    closeBtn.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = overflow; };
  }, [onClose]);
  return (
    <div className="pp-big" role="dialog" aria-modal="true" aria-label={`Poster for ${ev.title}`} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <button ref={closeBtn} type="button" className="pp-big-x" onClick={onClose} aria-label="Close the poster"><Ico name="close" size={20} /></button>
      {ev.poster ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="pp-big-img" src={ev.poster} alt={`Poster for ${ev.title}`} />
      ) : (
        <div className="pp-poster pp-big-poster"><DrawnPoster ev={ev} church={church} /></div>
      )}
    </div>
  );
}

// ---- How far off it is ----
function Countdown({ s }) {
  if (!s) return null;
  if (s.kind === 'soon') return <div className="pp-count"><b>{s.days}</b><span>{s.days === 1 ? 'day' : 'days'} to go</span></div>;
  if (s.kind === 'today') return <div className="pp-count is-word"><b>Today</b><span>see you there</span></div>;
  if (s.kind === 'now') return <div className="pp-count is-word"><b>Now</b><span>happening</span></div>;
  return <div className="pp-count is-ended"><span>This event has ended</span></div>;
}

// ---- Add to my calendar: Google, or a file for Apple, Outlook and the rest ----
function CalendarButton({ pass }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const ev = pass.event;
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', onKey); };
  }, [open]);
  if (!ev.date || ev.startsIn?.kind === 'ended') return null;
  const passUrl = () => `${window.location.origin}${pass.path}`;
  const google = () => {
    const url = googleCalendarUrl({ title: ev.title, date: ev.date, where: ev.where, passUrl: passUrl() });
    if (url) window.open(url, '_blank', 'noopener');
    setOpen(false);
  };
  const file = () => {
    const text = icsFile({ uid: pass.token, title: ev.title, date: ev.date, where: ev.where, passUrl: passUrl() });
    if (text) {
      const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `${String(ev.title || 'event').replace(/[^\w -]/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'event'}.ics`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    }
    setOpen(false);
  };
  return (
    <div className="pp-cal" ref={box}>
      <button type="button" className="pp-cal-btn" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-haspopup="menu">
        <Ico name="calendarPlus" /><span className="pp-cal-long">Add to my calendar</span><span className="pp-cal-short">Calendar</span>
      </button>
      {open && (
        <div className="pp-cal-menu" role="menu">
          <button type="button" role="menuitem" onClick={google}><Ico name="google" size={16} />Google Calendar</button>
          <button type="button" role="menuitem" onClick={file}><Ico name="file" size={16} />Apple, Outlook or other</button>
        </div>
      )}
    </div>
  );
}

// ---- The date, time and place ----
function Details({ ev }) {
  const d = ev.date;
  return (
    <div className={`pp-det${d?.time ? '' : ' no-time'}`}>
      {d && (
        <div className="pp-det-cell">
          <span className="pp-det-ico"><Ico name="calendar" size={16} /></span>
          <div><small>DATE</small><b>{d.short}</b></div>
        </div>
      )}
      {d?.time && (
        <div className="pp-det-cell">
          <span className="pp-det-ico"><Ico name="clock" size={16} /></span>
          <div><small>TIME</small><b>{d.time}</b></div>
        </div>
      )}
      {ev.where && (
        <div className="pp-det-cell">
          <span className="pp-det-ico"><Ico name="pin" size={16} /></span>
          <div>
            <small>PLACE</small><b>{ev.where}</b>
            {ev.map && <a className="pp-go" href={ev.map} target="_blank" rel="noopener noreferrer"><Ico name="go" size={13} stroke={2.2} />Get directions</a>}
          </div>
        </div>
      )}
    </div>
  );
}

// The phone's: one line for the date and time, one for the place.
function DetailsPhone({ ev }) {
  const d = ev.date;
  return (
    <div className="pp-detm">
      {d && (
        <div className="pp-detm-row">
          <span className="pp-det-ico"><Ico name="calendar" size={15} /></span>
          <span className="pp-detm-text">{[d.short, d.time].filter(Boolean).join(' · ')}</span>
        </div>
      )}
      {ev.where && (
        <div className="pp-detm-row">
          <span className="pp-det-ico"><Ico name="pin" size={15} /></span>
          <span className="pp-detm-text is-place">{ev.where}</span>
          {ev.map && <a className="pp-go" href={ev.map} target="_blank" rel="noopener noreferrer">Directions</a>}
        </div>
      )}
    </div>
  );
}

// ---- The pass as a ticket ----
function Ticket({ pass, brand, qr }) {
  const pill = pillOf(pass.status, pass.payment === 'Free');
  const d = pass.event.date;
  const room = pass.room ? [pass.room.room, pass.room.hotel].filter(Boolean).join(' · ') : '';
  return (
    <div className="pp-ticket">
      <div className="pp-tk-main">
        <div className="pp-tk-band">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <span><img src="/assets/LOGO.png" alt="" width="22" height="22" /><span><span className="pp-long">{brand.name} · </span>Event Pass</span></span>
          <span className="pp-tk-admit">ADMIT ONE</span>
        </div>
        <dl className={`pp-tk-fields${room ? ' has-room' : ''}`}>
          <div className="f-name"><dt>NAME</dt><dd>{pass.name}</dd></div>
          <div className="f-ticket"><dt>TICKET</dt><dd>{pass.ticket}</dd></div>
          {d && <div className="f-when"><dt>WHEN</dt><dd>{[d.multi ? d.short : d.short.replace(/, \d{4}$/, ''), d.time].filter(Boolean).join(' · ')}</dd></div>}
          {room
            ? <div className="f-room"><dt>ROOM</dt><dd>{room}</dd></div>
            : <div className="f-reg"><dt>REGISTERED</dt><dd>{pass.registered}</dd></div>}
          <div className="f-code"><dt>PASS CODE</dt><dd className="pp-mono">{pass.code}</dd></div>
          <div className="f-status"><dt>STATUS</dt><dd className={`pp-tone-${pill.tone}`}>{pill.text}</dd></div>
        </dl>
      </div>
      <div className="pp-tk-stub">
        <span className="pp-notch is-top" aria-hidden="true"></span>
        <span className="pp-notch is-bottom" aria-hidden="true"></span>
        <div className="pp-qr">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {qr ? <img src={qr} alt={`QR code for ${pass.name}'s event pass`} /> : <span className="epx-skel" aria-hidden="true"></span>}
        </div>
        <span className="pp-tk-show">Show <span className="pp-long">this </span>at the door</span>
      </div>
    </div>
  );
}

// ---- The three steps: registered, paid, checked in ----
const noYear = (s) => String(s || '').replace(/, \d{4}$/, '');
function stepsOf(pass) {
  const key = pass.status?.key;
  const amount = Number(pass.pay?.amount) || 0;
  const paid = Number(pass.pay?.paid) || 0;
  const d = pass.event.date;
  const s1 = { state: 'done', title: 'Registered', sub: pass.registered, short: noYear(pass.registered) };
  let s2;
  if (amount <= 0) s2 = { state: 'done', title: 'Ticket: Free', sub: 'Nothing to pay', short: 'Nothing to pay' };
  else if (key === 'paid' || key === 'checked') s2 = { state: 'done', title: 'Paid', sub: [peso(amount), pass.pay?.method].filter(Boolean).join(' · '), short: peso(amount) };
  else if (key === 'checking') s2 = { state: 'wait', title: 'Being checked', sub: 'Usually about a day', short: 'About a day' };
  else if (key === 'balance') s2 = { state: 'due', title: `${peso(Math.max(0, amount - paid))} left`, sub: `${peso(paid)} of ${peso(amount)} paid`, short: `${peso(paid)} paid` };
  else if (key === 'cash') s2 = { state: 'due', title: 'Pay at the desk', sub: `${peso(amount)} on the day`, short: peso(amount) };
  else if (key === 'unpaid') s2 = { state: 'due', title: 'Payment needed', sub: `${peso(amount)} to pay`, short: peso(amount) };
  else s2 = { state: 'wait', title: 'Being reviewed', sub: 'By the church office', short: 'Being reviewed' };
  const days = pass.days || [];
  const seen = days.filter((x) => x.attendedAt);
  const when = d ? `${d.mon.charAt(0)}${d.mon.slice(1).toLowerCase()} ${d.day}` : '';
  let s3;
  if (seen.length || key === 'checked') {
    const all = days.length <= 1 || seen.length >= days.length;
    s3 = {
      state: all ? 'done' : 'part',
      title: 'Checked in',
      sub: days.length > 1 ? `${seen.length} of ${days.length} days` : (seen[0]?.label || when),
      short: days.length > 1 ? `${seen.length} of ${days.length} days` : (seen[0]?.label || when),
    };
  } else {
    s3 = { state: 'next', title: 'Check-in', sub: d ? `${noYear(d.short.split(' – ')[0])} · at the door` : 'At the door', short: when || 'At the door' };
  }
  return [s1, s2, s3];
}

const STEP_ICON = { done: 'check', part: 'check', wait: 'wait', due: 'alert' };
function Steps({ pass }) {
  const steps = stepsOf(pass);
  return (
    <ol className="pp-steps" aria-label="Your registration">
      {steps.map((s, i) => (
        <li key={s.title} className={`pp-step is-${s.state}${i < steps.length - 1 && s.state === 'done' && ['done', 'part'].includes(steps[i + 1].state) ? ' line-done' : ''}`}>
          <span className="pp-step-dot">{STEP_ICON[s.state] ? <Ico name={STEP_ICON[s.state]} size={14} stroke={3} /> : i + 1}</span>
          <b>{s.title}</b>
          <span className="pp-step-sub"><span className="pp-long">{s.sub}</span><span className="pp-short">{s.short}</span></span>
        </li>
      ))}
    </ol>
  );
}

// ---- The page ----
const TONE_ICON = { ok: 'check', wait: 'wait', due: 'alert', bad: 'close' };

function PassMissing() {
  return (
    <div className="epx-scope epx-page epx-page-missing">
      <span className="epx-eyebrow"><i className="fas fa-ticket" aria-hidden="true"></i> Event pass</span>
      <h1>We couldn&apos;t find that pass</h1>
      <p>It may have been cancelled, or the link was cut short. Look it up with the code printed on the pass and your last name.</p>
      <div className="epx-page-foot"><CheckRegistration /></div>
    </div>
  );
}

export default function PassPageView({ pass, said = null, payCard = null, payWallet = null, walletRetry = false, fontClass = '' }) {
  if (!pass) return <PassMissing />;
  return <PassPage pass={pass} said={said} payCard={payCard} payWallet={payWallet} walletRetry={walletRetry} fontClass={fontClass} />;
}

function PassPage({ pass, said, payCard, payWallet, walletRetry, fontClass }) {
  const brand = useBranding();
  const qr = usePassQr(pass.path);
  const { busy, msg, setMsg, save, copy, email } = usePassActions(pass, qr);
  const [big, setBig] = useState(false);
  const ev = pass.event;
  const tone = pass.status?.tone || 'wait';
  const church = String(brand.church || brand.full || '').toUpperCase();

  // What a button said goes away on its own after a while.
  useEffect(() => {
    if (!msg.text) return undefined;
    const t = setTimeout(() => setMsg({ text: '', ok: false }), 6500);
    return () => clearTimeout(t);
  }, [msg, setMsg]);

  // The event's own public link (lib/eventSlug), never the pass's: the share
  // sheet on a phone, the clipboard elsewhere.
  const invite = useCallback(async () => {
    const url = `${window.location.origin}/${ev.slug || '#news'}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: ev.title, text: ev.title, url });
        return;
      } catch (e) {
        if (e?.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setMsg({ text: 'Event link copied. Send it to a friend.', ok: true });
    } catch {
      setMsg({ text: url, ok: false });
    }
  }, [ev.slug, ev.title, setMsg]);

  const closeBig = useCallback(() => setBig(false), []);
  const showAlert = !!said || tone !== 'ok' || !!payCard || !!payWallet;

  // One screen, whatever the pass holds: when its parts do not fit the window,
  // they draw closer one step at a time (data-fit 1-3, passPage.css) - never
  // cut off. Only past the last step does the right column scroll.
  const root = useRef(null);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return undefined;
    let frame = 0;
    const fit = () => {
      const main = el.querySelector('.pp-main');
      const desk = window.matchMedia('(min-width: 980px)').matches;
      const over = () => (desk && main ? main.scrollHeight - main.clientHeight : document.documentElement.scrollHeight - window.innerHeight) > 1;
      let level = 0;
      el.dataset.fit = '0';
      while (level < 3 && over()) {
        level += 1;
        el.dataset.fit = String(level);
      }
    };
    const later = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(fit); };
    fit();
    document.fonts?.ready?.then(later, () => {});
    window.addEventListener('resize', later);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('resize', later); };
  }, [pass, said, payCard, payWallet]);

  return (
    <div className={`pp ${fontClass}`} ref={root}>
      <ThemeSync />
      <aside className="pp-side">
        <svg className="pp-stars" viewBox="0 0 620 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
          <g fill="#ffffff" opacity="0.5"><circle cx="40" cy="160" r="1.3" /><circle cx="590" cy="120" r="1.5" /><circle cx="22" cy="520" r="1" /><circle cx="600" cy="560" r="1.2" /><circle cx="70" cy="860" r="1.4" /><circle cx="560" cy="850" r="1" /></g>
          <g fill="#ffc300" opacity="0.7"><circle cx="585" cy="330" r="1.8" /><circle cx="30" cy="700" r="1.6" /></g>
          <circle cx="310" cy="440" r="330" fill="none" stroke="#ffc300" strokeOpacity="0.08" />
          <circle cx="310" cy="440" r="290" fill="none" stroke="#ffc300" strokeOpacity="0.05" />
        </svg>
        <a className="pp-brand" href="/">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/assets/LOGO.png" alt="" width="40" height="40" />
          <span><b>{brand.name}</b><small>{brand.sub}</small></span>
        </a>
        <div className="pp-poster-wrap"><Poster ev={ev} church={church} onOpen={() => setBig(true)} /></div>
        <div className="pp-side-foot">
          <Countdown s={ev.startsIn} />
          <CalendarButton pass={pass} />
        </div>
      </aside>

      <main className="pp-main">
        <div className="pp-top">
          <nav className="pp-crumb" aria-label="Breadcrumb"><a href="/#news">Events</a> / <span>{ev.title}</span></nav>
          <div className="pp-top-right">
            <CheckRegistration className="pp-check" />
            <a className="pp-all" href="/#news"><Ico name="back" size={16} /><span className="pp-long">See all events</span><span className="pp-short">All events</span></a>
          </div>
        </div>

        <div className="pp-head">
          <div className="pp-eyerow">
            <span className="pp-eyebrow">YOUR EVENT PASS</span>
            <span className={`pp-pill pp-tone-${tone}`}><Ico name={TONE_ICON[tone] || 'wait'} size={14} stroke={2.6} />{pass.status?.title}</span>
          </div>
          <h1 className={`pp-title${String(ev.title || '').length > 30 ? ' is-long' : ''}`}>{ev.title}</h1>
          <p className="pp-for"><span className="pp-long">Registration for </span><span className="pp-short">for </span><b>{pass.name}</b></p>
        </div>

        {showAlert && (
          <div className={`pp-alert pp-tone-${said ? (said.ok ? 'ok' : 'wait') : tone}`}>
            {said && <p role="status" className="pp-said">{said.text}</p>}
            {tone !== 'ok' && pass.status?.line && <p>{pass.status.line}</p>}
            {(payWallet || payCard) && (
              <div className="pp-pay">
                {payWallet && <PassPayByWallet {...payWallet} retry={walletRetry} bare />}
                {payCard && <PassPayByCard {...payCard} bare />}
              </div>
            )}
          </div>
        )}

        <Details ev={ev} />
        <DetailsPhone ev={ev} />
        <Ticket pass={pass} brand={brand} qr={qr} />

        <div className="pp-actions">
          <button type="button" className="pp-act is-main" onClick={save} disabled={!!busy}>
            {busy === 'save' ? <i className="fas fa-spinner fa-spin" aria-hidden="true"></i> : <Ico name="save" size={17} />}
            <span>Save<span className="pp-long"> to my phone</span></span>
          </button>
          <button type="button" className="pp-act" onClick={copy}>
            <Ico name="link" size={17} /><span>Copy<span className="pp-xl"> link</span></span>
          </button>
          {pass.hasEmail && (
            <button type="button" className="pp-act" onClick={email} disabled={!!busy}>
              {busy === 'email' ? <i className="fas fa-spinner fa-spin" aria-hidden="true"></i> : <Ico name="mail" size={17} />}
              <span>Email<span className="pp-long"> it to me</span></span>
            </button>
          )}
          <button type="button" className="pp-act" onClick={invite}>
            <Ico name="share" size={17} /><span>Invite<span className="pp-long"> a friend</span></span>
          </button>
        </div>

        <Steps pass={pass} />
      </main>

      <p className={`pp-toast${msg.text ? ' is-on' : ''}${msg.ok ? ' is-ok' : ''}`} role="status" aria-live="polite">{msg.text}</p>
      {big && <PosterBig ev={ev} church={church} onClose={closeBig} />}
    </div>
  );
}
