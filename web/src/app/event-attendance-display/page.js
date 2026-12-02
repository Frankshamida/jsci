'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppBar, FlipId, RotateHint, UpNext, fmtDay, idNames, TZ, useAppShell, useTapLine, useWakeLock,
} from '@/components/NameScreen';
import {
  attendanceTap, readTemplate, saveTemplate, signedInId, subscribeAttendanceDisplay,
} from '@/lib/attendanceDisplay';
import { ID_PALETTES, MIRACLE_WORKING_GOD, drawTemplateFront, paletteOf, starterTemplate } from '@/lib/idTemplate';
import { manilaDate, serviceFor } from '@/lib/attendanceDesk';
import { wedgeCapture, WEDGE_IDLE_RESET_MS, normalizeUid } from '@/lib/rfid';
import '../rfid-chekin-display/checkinDisplay.css';
import './attendanceDisplay.css';

// The Attendance desk's name screen (/event-attendance-display). Put it on a
// TV or a monitor facing the people coming in, opened from Dashboard >
// Attendance > Name screen:
//
//   left   WELCOME, the gathering (Worship Service, Bible Study...), the day
//   right  the gathering's ID, big. Every card tapped (or member QR scanned)
//          at the desk turns it over to that person's name; with nobody at
//          the door it turns back to the blank ID.
//
// The ID is the Miracle Working God card drawn in the gathering's own colours
// and words (lib/idTemplate.js) - "ID template" in the corner changes them,
// kept on this screen's device. A card reader plugged into this computer
// works here too, with a Pastor or Admin signed in: whichever window has the
// reader's keys checks the person in.

// How long a name stays up with nobody else tapping.
const HOLD_MS = 10000;
// A card again this soon is one tap that bounced.
const BOUNCE_MS = 4000;
const SAMPLE = { lastName: 'Dela Cruz', firstName: 'Juan' };
const STATUS_LABEL = { live: 'Live', connecting: 'Connecting…', offline: 'Offline' };
const isBusy = (tap) => tap?.status === 'reading';

// What it says under the card.
function describe(tap, svcName) {
  switch (tap.status) {
    case 'in':
      return { tone: 'ok', icon: 'fa-circle-check', headline: 'Welcome! You’re checked in', note: `${svcName}${tap.time ? ` · ${tap.time}` : ''}` };
    case 'already':
      return { tone: 'warn', icon: 'fa-clock-rotate-left', headline: 'Already checked in', note: tap.time ? `You checked in at ${tap.time}` : 'You are already marked for today' };
    case 'unknown':
      return { tone: 'bad', icon: 'fa-circle-exclamation', headline: 'Card not recognised', note: 'Please see the attendance desk.' };
    case 'error':
      return { tone: 'bad', icon: 'fa-rotate-right', headline: 'Please tap again', note: 'Your card could not be read just now.' };
    default:
      return { tone: 'info', icon: 'fa-wifi', headline: 'Welcome!', note: 'Checking your card…', busy: true };
  }
}

// The gathering today: what the desk says, or the regular one on this day.
function serviceToday(desk, today) {
  if (desk?.service?.name && desk.service.date === today) return desk.service;
  const regular = serviceFor(today);
  if (regular) return { key: 'regular', name: regular.name, time: regular.time, date: today };
  return { key: 'special', name: 'Special gathering', time: '', date: today };
}

export default function AttendanceDisplayPage() {
  const shell = useAppShell();
  const [desk, setDesk] = useState(null);
  const [status, setStatus] = useState('connecting');
  const [now, setNow] = useState(() => new Date());
  const line = useTapLine(isBusy, { hold: HOLD_MS });

  const today = manilaDate(now);
  const svc = serviceToday(desk, today);
  const svcRef = useRef(svc);
  svcRef.current = svc;

  // ---- The gathering's ID template ----
  const [tpl, setTpl] = useState(() => starterTemplate(svc.name));
  const [editing, setEditing] = useState(false);
  const tplRef = useRef(tpl);
  tplRef.current = tpl;
  useEffect(() => { setTpl(readTemplate(svc.name)); }, [svc.name]);
  // Redrawn a moment after the last change, not on every key.
  const [look, setLook] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setLook(JSON.stringify(tpl)), 120);
    return () => clearTimeout(t);
  }, [tpl]);
  const draw = useCallback((canvas, names, scale) => drawTemplateFront(canvas, tplRef.current, names, scale), []);
  const edit = (patch) => {
    const next = { ...tplRef.current, ...patch };
    setTpl(next);
    saveTemplate(svcRef.current.name, next);
  };
  const palette = paletteOf(tpl.palette);

  // ---- The desk's taps ----
  useEffect(() => subscribeAttendanceDisplay((msg) => {
    if (msg.from === 'here') return;
    setDesk(msg);
    line.feed(msg.from || 'desk', msg.tap ? [msg.tap] : [], msg.at, { merge: true });
  }, setStatus), []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- A reader plugged into this computer ----
  const [actorId, setActorId] = useState('');
  const [readerNote, setReaderNote] = useState('');
  useEffect(() => { setActorId(signedInId()); }, []);
  const hereTaps = useRef([]);
  const lastCard = useRef({ uid: '', at: 0 });
  const checkHere = useCallback(async (rawUid) => {
    const uid = normalizeUid(rawUid);
    const t = Date.now();
    if (uid === lastCard.current.uid && t - lastCard.current.at < BOUNCE_MS) return;
    lastCard.current = { uid, at: t };
    const seq = t;
    const put = (tap) => {
      hereTaps.current = [...hereTaps.current.filter((x) => x.seq !== seq), tap].slice(-8);
      line.feed('here', hereTaps.current, Date.now());
    };
    put(attendanceTap(seq));
    try {
      const res = await fetch('/api/attendance/desk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actorId, date: manilaDate(), service: svcRef.current.key === 'special' ? 'special' : 'regular', action: 'card', uid, how: 'keyboard' }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.status === 401 || res.status === 403) {
        setReaderNote('Sign in as a Pastor or Admin on this computer to check people in here.');
        put(attendanceTap(seq, { failed: true }));
        return;
      }
      if (!json.success) { put(attendanceTap(seq, { failed: true, unknown: !!json.data?.unknown })); return; }
      const { person, record, already } = json.data;
      const n = idNames({ name: person.name });
      put(attendanceTap(seq, { person: { name: person.name, first: n?.firstName || '', last: n?.lastName || '' }, record, already }));
    } catch {
      put(attendanceTap(seq, { failed: true }));
    }
  }, [actorId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!actorId || editing) return undefined;
    const b = { text: '', gaps: [], last: 0 };
    const onKey = (e) => {
      const el = e.target;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return;
      const at = performance.now();
      if (at - b.last > WEDGE_IDLE_RESET_MS) { b.text = ''; b.gaps = []; }
      if (e.key === 'Enter') {
        const uid = wedgeCapture(b.text, b.text ? [...b.gaps, at - b.last] : []);
        b.text = ''; b.gaps = [];
        if (uid) { e.preventDefault(); checkHere(uid); }
        return;
      }
      if (e.key.length === 1) {
        if (b.text) b.gaps.push(at - b.last);
        b.text += e.key;
        b.last = at;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [actorId, editing, checkHere]);

  // The clock in the corner of the welcome.
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(t);
  }, []);
  useWakeLock();

  useEffect(() => {
    if (!editing) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setEditing(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editing]);

  // Who the card shows: the sample while the template is being changed, the
  // person tapped, the blank ID for a card nobody holds, nothing new while a
  // card is still being read.
  const { tap, waiting } = line;
  const names = tap ? idNames(tap) : null;
  const reading = tap && !names && isBusy(tap);
  const who = editing ? { key: 'sample', names: SAMPLE }
    : !tap ? { key: 'idle', names: null, idle: true }
      : names ? { key: `p-${tap.id}`, names }
        : reading ? null
          : { key: `b-${tap.id}`, names: null };
  const d = tap && !editing ? describe(tap, tpl.title.trim() || svc.name) : null;
  const dayLong = fmtDay(today, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });

  const theme = {
    '--rcd-gold': palette.accent, '--rcd-gold-2': palette.accent2,
    '--ead-night': palette.night, '--ead-deep': palette.deep, '--ead-base': palette.base, '--ead-glow': palette.glow,
  };

  return (
    <main className={`rcd ead ${waiting.length && !editing ? 'has-line' : ''} ${editing ? 'is-editing' : ''}`} style={theme}>
      <div className="rcd-bg is-plain" aria-hidden="true" />
      <div className="rcd-shade" aria-hidden="true" />

      {/* ---- Left: the welcome ---- */}
      <section className="rcd-welcome">
        <div className="rcd-brand">
          <img src="/assets/LOGO.png" alt="" />
          <span>Joyful Sound Church<small>International</small></span>
        </div>

        <h1 className="rcd-hello">
          <span>Welcome</span>
          <span>Church Family</span>
        </h1>

        <div className="rcd-event">
          <div>
            <h2>{tpl.title.trim() || svc.name}</h2>
            <ul className="rcd-facts">
              <li><i className="fas fa-calendar-days"></i> {dayLong}</li>
              {svc.time && <li><i className="fas fa-clock"></i> {svc.time}</li>}
            </ul>
          </div>
        </div>

        {tpl.verse.trim() && (
          <p className="ead-verse">
            “{tpl.verse.trim()}”{tpl.ref.trim() && <b>{tpl.ref.trim()}</b>}
          </p>
        )}

        {waiting.length > 0 && !editing ? <UpNext waiting={waiting} /> : (
          <p className="rcd-clock" aria-hidden="true">
            {now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: TZ })}
          </p>
        )}
      </section>

      {/* ---- Right: the ID ---- */}
      <section className="rcd-idside" aria-live="polite">
        <FlipId who={who} draw={draw} look={look} />
        <div className={`rcd-say ${d ? `is-${d.tone}` : 'is-idle'}`} key={editing ? 'editing' : tap ? `${tap.id}-${tap.status}` : 'idle'}>
          {editing ? (
            <>
              <b><i className="fas fa-palette"></i> Preview</b>
              <span>How the ID looks for {tpl.title.trim() || svc.name}</span>
            </>
          ) : d ? (
            <>
              <b><i className={`fas ${d.busy ? 'fa-spinner fa-spin' : d.icon}`}></i> {d.headline}</b>
              {d.note && <span>{d.note}</span>}
            </>
          ) : (
            <>
              <b><i className="fas fa-wifi rcd-wifi"></i> Tap your ID card</b>
              <span>Hold it on the reader - your ID turns over with your name.</span>
            </>
          )}
        </div>
      </section>

      <div className="rcd-corner">
        <button type="button" className="rcd-station-chip" onClick={() => setEditing(true)}>
          <i className="fas fa-palette"></i> ID template
        </button>
        {actorId && (
          <span className={`rcd-station-chip ${readerNote ? 'is-warn' : 'is-on'}`} title={readerNote || 'A card reader plugged into this computer checks people in here too.'}>
            <span className="rcd-dot" aria-hidden="true"></span> {readerNote ? 'Reader: sign in' : 'Reader ready'}
          </span>
        )}
        <div className={`rcd-status is-${status}`} role="status">
          <span className="rcd-dot" aria-hidden="true"></span>
          {STATUS_LABEL[status] || status}
        </div>
      </div>

      {editing && (
        <TemplateSheet
          tpl={tpl}
          svcName={svc.name}
          onEdit={edit}
          onReset={() => { const s = starterTemplate(svc.name); setTpl(s); saveTemplate(svc.name, null); }}
          onClose={() => setEditing(false)}
        />
      )}

      <AppBar shell={shell} appName="Attendance" />
      <RotateHint what="The attendance screen" />
    </main>
  );
}

// ---- "ID template": the palette and the words, with the card as preview ----
function TemplateSheet({ tpl, svcName, onEdit, onReset, onClose }) {
  const p = paletteOf(tpl.palette);
  const field = (key, label, props = {}) => (
    <label className="rcd-station-field">
      <span>{label}</span>
      {props.rows
        ? <textarea value={tpl[key]} onChange={(e) => onEdit({ [key]: e.target.value })} {...props} />
        : <input value={tpl[key]} onChange={(e) => onEdit({ [key]: e.target.value })} autoComplete="off" {...props} />}
    </label>
  );
  return (
    <div className="ead-tpl-overlay" onClick={onClose}>
      <div className="rcd-station-sheet ead-sheet" role="dialog" aria-modal="true" aria-labelledby="ead-tpl-title" onClick={(e) => e.stopPropagation()}>
        <div className="rcd-station-head">
          <b id="ead-tpl-title"><i className="fas fa-palette"></i> ID template</b>
          <button type="button" className="rcd-station-x" onClick={onClose} aria-label="Close"><i className="fas fa-times"></i></button>
        </div>
        <p className="rcd-station-who"><i className="fas fa-church"></i> {svcName} · saved on this screen</p>

        <div className="rcd-station-field">
          <span>Colour palette</span>
          <div className="ead-swatches" role="radiogroup" aria-label="Colour palette">
            {ID_PALETTES.map((x) => (
              <button
                type="button" key={x.key} role="radio" aria-checked={tpl.palette === x.key}
                className={`ead-swatch ${tpl.palette === x.key ? 'on' : ''}`}
                style={{ '--sw-a': x.glow, '--sw-b': x.base, '--sw-c': x.night, '--sw-m': x.metal[2] }}
                onClick={() => onEdit({ palette: x.key })}
                title={`${x.name} · ${x.hint}`}
              >
                <span className="ead-chip" aria-hidden="true"></span>
                <small>{x.name}</small>
              </button>
            ))}
          </div>
          <div className="ead-colors" aria-label={`${p.name} colours`}>
            {[['Dark', p.night], ['Main', p.base], ['Light', p.glow], ['Shine', p.metal[2]], ['Names', p.ink]].map(([label, hex]) => (
              <span key={label}><i style={{ background: hex }}></i>{label}<code>{hex}</code></span>
            ))}
          </div>
        </div>

        {field('role', 'Ribbon word', { maxLength: 14, placeholder: 'MEMBER' })}
        {field('title', 'Event name', { maxLength: 40, placeholder: svcName })}
        {field('top', 'Line above the panel', { maxLength: 48, placeholder: 'JOYFUL SOUND CHURCH INTERNATIONAL' })}
        {field('verse', 'Verse', { maxLength: 140, rows: 2 })}
        {field('ref', 'Verse reference', { maxLength: 24, placeholder: 'PSALM 122:1' })}

        <div className="rcd-station-row">
          <button type="button" className="rcd-station-btn" onClick={onReset}><i className="fas fa-rotate-left"></i> Start over</button>
          <button type="button" className="rcd-station-btn" onClick={() => onEdit({ ...MIRACLE_WORKING_GOD })}>
            <i className="fas fa-clone"></i> Miracle Working God
          </button>
        </div>
        <div className="rcd-station-foot">
          <button type="button" className="rcd-station-btn primary" onClick={onClose}>Done</button>
        </div>
      </div>
    </div>
  );
}
