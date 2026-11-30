'use client';

// "Plan Your First Visit" on the homepage (design C, "Your invitation"): a
// personal invitation that fills in as the visitor types - their name, which
// gathering, how many - and is stamped RESERVED when they save it. Or they
// ask the church office a question, and the invitation becomes a note.
// It goes to /api/visit-requests; the office and the Head Usher see it in
// Dashboard > First-time Visitors.
//
// The invitation and the note are drawn in the same place (one hidden), so
// the box keeps its size whichever shows; a long name stays on one line,
// its font made smaller to fit. Under the invitation, a row of chairs fills
// with people, the middle seat(s) saved for the visitor; asking a question
// turns it into the church office, whose helper listens while they type and
// says what a field needs (seatScene.js). Fields are checked a moment after
// typing stops; the server runs the same checks (lib/visitRequests).

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { SERVICE_TIMES } from '@/lib/serviceTimes';
import { VISIT_LIMITS, checkName, checkContact, checkQuestion, nextOfEach, gatheringDay } from '@/lib/visitRequests';
import { createSeatScene } from './seatScene';
import './planVisit.css';

const FIT_MIN = 15;
// A field is checked this long after the visitor stops typing in it (the helper listens meanwhile).
const CHECK_AFTER_MS = 850;
const CHECKS = { name: checkName, contact: checkContact, question: checkQuestion };
const first = (n) => String(n || '').trim().split(/\s+/)[0];

// A thin line icon (the set the design was drawn with).
const ICONS = {
  arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
  seat: <><path d="M6 11V6a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v5" /><path d="M4 11h16v4H4zM6 15v5M18 15v5" /></>,
  ask: <><path d="M20 12a8 8 0 0 1-11.7 7.1L4 20l.9-4.1A8 8 0 1 1 20 12z" /><path d="M9.8 9.5a2.3 2.3 0 0 1 4.4.8c0 1.5-2.2 2-2.2 3.2M12 16.3v.01" /></>,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  pin: <><path d="M12 21s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z" /><circle cx="12" cy="9" r="2.5" /></>,
  cal: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
};
const Ic = ({ n }) => <svg className="pv-ic" viewBox="0 0 24 24" aria-hidden="true">{ICONS[n]}</svg>;

// The abstract behind the card: soft gold light, rings in a corner, ribbons, a few sparks.
function Art() {
  const id = useId().replace(/:/g, '');
  const stop = (v, o = 1) => ({ stopColor: `var(${v})`, stopOpacity: o });
  return (
    <svg className="pv-t-art" viewBox="0 0 600 320" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id={`${id}a`}><stop offset="0" style={stop('--t-glow')} /><stop offset="1" style={stop('--t-glow', 0)} /></radialGradient>
        <radialGradient id={`${id}b`}><stop offset="0" style={stop('--t-glow2')} /><stop offset="1" style={stop('--t-glow2', 0)} /></radialGradient>
      </defs>
      <circle cx="470" cy="-30" r="230" fill={`url(#${id}a)`} />
      <circle cx="40" cy="330" r="220" fill={`url(#${id}b)`} />
      <g className="pv-rg">{[50, 85, 120, 155, 190, 225].map((r) => <circle key={r} cx="600" cy="0" r={r} />)}</g>
      <g className="pv-rb">
        {Array.from({ length: 8 }, (_, i) => (
          <path key={i} d={`M-20 ${250 + i * 9} C 140 ${190 + i * 11}, 300 ${330 - i * 6}, 620 ${205 + i * 13}`} style={{ opacity: 0.35 + (i % 3) * 0.2 }} />
        ))}
      </g>
      <g className="pv-sp">
        <circle cx="380" cy="48" r="1.8" opacity=".7" /><circle cx="412" cy="88" r="1.2" opacity=".5" />
        <circle cx="330" cy="34" r="1" opacity=".5" /><circle cx="120" cy="60" r="1.4" opacity=".45" />
      </g>
    </svg>
  );
}

// The scene under the invitation: the row of chairs, or the church office when
// asking a question (seatScene.js draws and moves it; React only tells it what
// changed, so a walk or a note in flight is never redrawn halfway).
function SeatScene({ cheer, noteSent, ...state }) {
  const hostRef = useRef(null);
  const sceneRef = useRef(null);
  const latest = useRef(null);
  latest.current = state;
  useEffect(() => {
    const scene = createSeatScene(hostRef.current, () => latest.current);
    sceneRef.current = scene;
    scene.sync();
    return () => { scene.destroy(); sceneRef.current = null; };
  }, []);
  const { people, name, asking, typing, askDone, okF, lastF } = state;
  const sayKey = JSON.stringify(state.say || {});
  useEffect(() => { sceneRef.current?.sync(); }, [people, name, asking, typing, askDone, okF, lastF, sayKey, state.question, state.contact]);
  useEffect(() => { if (cheer) sceneRef.current?.celebrate(); }, [cheer]);
  useEffect(() => { if (noteSent) sceneRef.current?.sendNote(); }, [noteSent]);
  return <div ref={hostRef} />;
}

// A Google Calendar link for the saved gathering.
function calendarUrl(g, churchName) {
  const fmt = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const q = new URLSearchParams({
    action: 'TEMPLATE',
    text: `${g.name} at ${churchName}`,
    dates: `${fmt(g.startMs)}/${fmt(g.startMs + 2 * 3600e3)}`,
    details: 'First visit. Arrive a few minutes early; our ushers will welcome you.',
    location: `${churchName}, Cebu City, Philippines`,
  });
  return `https://calendar.google.com/calendar/render?${q.toString()}`;
}

/**
 * @param {object} viewer        the signed-in account, if any: fills in the name and email
 * @param {string} churchName    for the card and the calendar entry
 * @param {string} directionsUrl Google Maps directions to the church
 */
export default function PlanVisitInvite({ viewer, churchName = 'Joyful Sound Church – International', directionsUrl }) {
  const [now, setNow] = useState(null); // set on the client: the dates depend on the clock
  const [mode, setMode] = useState('seat');
  const [slot, setSlot] = useState(null);
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [people, setPeople] = useState(1);
  const [kids, setKids] = useState(false);
  const [question, setQuestion] = useState('');
  const [company, setCompany] = useState(''); // never shown: only a bot fills it in
  const [errors, setErrors] = useState({});
  const [sending, setSending] = useState(false);
  const [serverError, setServerError] = useState('');
  const [done, setDone] = useState(null); // { kind, gathering, name, contact, people, kids }
  const [cheer, setCheer] = useState(0); // a seat saved: the row cheers
  const [noteSent, setNoteSent] = useState(0); // a question sent: the note glides to the office desk
  // What the church-office helper says: a line per field that needs something,
  // which field spoke last, a field just filled in well, and whether they're typing.
  const [say, setSay] = useState({});
  const [lastF, setLastF] = useState(null);
  const [okF, setOkF] = useState(null);
  const [typing, setTyping] = useState(false);
  const typingTimer = useRef(null);
  const values = useRef({});
  const cardsRef = useRef(null);
  const formRef = useRef(null);
  const ids = useId().replace(/:/g, '');

  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(t);
  }, []);
  // A signed-in visitor: their name and email, if they have not typed their own.
  useEffect(() => {
    if (!viewer) return;
    setName((n) => n || [viewer.firstname, viewer.lastname].filter(Boolean).join(' '));
    setContact((c) => c || viewer.email || '');
  }, [viewer]);

  const gatherings = useMemo(() => (now ? nextOfEach(now) : []), [now]);
  const gathering = gatherings.find((g) => g.key === slot) || null;
  // The first gathering is picked until the visitor picks another (and again if it has passed).
  useEffect(() => {
    if (!gatherings.length) return;
    if (!slot || !gatherings.some((g) => g.key === slot)) setSlot(gatherings[0].key);
  }, [gatherings, slot]);

  // A name too long for its line gets a smaller font (then an ellipsis).
  useLayoutEffect(() => {
    const fit = () => {
      cardsRef.current?.querySelectorAll('.pv-fit').forEach((el) => {
        el.style.fontSize = '';
        let size = parseFloat(getComputedStyle(el).fontSize);
        while (el.scrollWidth > el.clientWidth + 1 && size > FIT_MIN) {
          size -= 1;
          el.style.fontSize = `${size}px`;
        }
      });
    };
    fit();
    const box = cardsRef.current;
    if (!box || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(fit);
    ro.observe(box);
    return () => ro.disconnect();
  }, [name, mode, done]);

  const clearError = (f) => setErrors((e) => (e[f] ? { ...e, [f]: undefined } : e));
  const asking = mode === 'ask';
  values.current = { name, contact, question, mode, done };
  useEffect(() => () => clearTimeout(typingTimer.current), []);

  // A moment after the visitor stops typing in a field, check just that field:
  // its message shows (or clears) and the helper says it. An empty field is not
  // nagged until they press Send.
  const liveCheck = (f) => {
    const v = values.current;
    if (v.done || (f === 'question' && v.mode !== 'ask')) return;
    const text = String(v[f] || '').trim();
    const r = text ? CHECKS[f](text) : null;
    setOkF(null);
    if (r) {
      setErrors((e) => ({ ...e, [f]: r.msg }));
      setSay((m) => ({ ...m, [f]: r.say }));
      setLastF(f);
    } else {
      clearError(f);
      setSay((m) => { const n = { ...m }; delete n[f]; return n; });
      if (text) setOkF(f);
    }
  };
  // Typing in name, contact or question: clear that field's message, let the
  // helper listen, and check it after a pause.
  const edit = (f, value, set) => {
    set(value);
    values.current = { ...values.current, [f]: value };
    clearError(f);
    setSay((m) => { if (!m[f]) return m; const n = { ...m }; delete n[f]; return n; });
    if (done) return;
    setOkF(null);
    setTyping(true);
    clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => { setTyping(false); liveCheck(f); }, CHECK_AFTER_MS);
  };
  const shownName = (done?.name ?? name).trim();
  const q = question.trim();

  const send = async () => {
    const e = {};
    const said = {};
    const fields = asking ? ['name', 'contact', 'question'] : ['name', 'contact'];
    fields.forEach((f) => {
      const r = CHECKS[f]({ name, contact, question }[f]);
      if (r) { e[f] = r.msg; said[f] = r.say; }
    });
    if (!asking && !gathering) e.slot = 'Pick a gathering.';
    clearTimeout(typingTimer.current);
    setTyping(false);
    setErrors(e);
    setSay(said);
    setLastF(Object.keys(said)[0] || null);
    setOkF(null);
    setServerError('');
    if (Object.keys(e).length) {
      formRef.current?.querySelector('[aria-invalid="true"]')?.focus();
      return;
    }
    setSending(true);
    try {
      const res = await fetch('/api/visit-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(asking
          ? { kind: 'question', name, contact, question, company }
          : { kind: 'seat', name, contact, serviceDate: gathering.ymd, serviceDow: gathering.dow, people, kids, company }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        if (json.field && json.field !== 'people') { setErrors({ [json.field]: json.message }); setSay({ [json.field]: json.message }); setLastF(json.field); }
        else setServerError(json.message || 'Your request could not be sent. Please try again.');
        return;
      }
      setDone({ kind: asking ? 'question' : 'seat', gathering, name: name.trim(), contact: contact.trim(), people, kids });
      if (asking) setNoteSent((c) => c + 1);
      else setCheer((c) => c + 1);
    } catch {
      setServerError('No connection. Check your internet and try again.');
    } finally {
      setSending(false);
    }
  };

  const again = () => {
    setDone(null);
    setQuestion('');
    setErrors({});
    setSay({});
    setOkF(null);
  };

  const fieldProps = (f) => ({ id: `${ids}-${f}`, 'aria-invalid': !!errors[f], 'aria-describedby': errors[f] ? `${ids}-${f}-err` : undefined });
  const Err = ({ f }) => (errors[f] ? <small className="pv-err" id={`${ids}-${f}-err`}>{errors[f]}</small> : null);
  const seatDone = done && done.kind === 'seat';

  return (
    <div className="pv">
      <div className="pv-grid">
        {/* ---- The invitation, and the note it becomes for a question ---- */}
        <div>
          <div className="pv-cards" ref={cardsRef} aria-live="polite">
            <div className={`pv-ticket${asking ? ' is-off' : ''}`} aria-hidden={asking || undefined}>
              <Art />
              <img className="pv-t-mark" src="/assets/LOGO.png" alt="" width={200} height={200} loading="lazy" decoding="async" />
              <span className="pv-t-frame" aria-hidden="true"></span>
              <div className="pv-t-main">
                <span className="pv-k">You are invited</span>
                <span className={`pv-t-name pv-fit${shownName ? '' : ' is-ph'}`}>{shownName || 'Your name'}</span>
                <span className="pv-t-orn" aria-hidden="true"><i></i></span>
                <div className="pv-t-meta">
                  <div><small>Gathering</small><b>{gathering ? gathering.name : SERVICE_TIMES[0].name}</b></div>
                  <div><small>When</small><b>{gathering ? `${gatheringDay(gathering.ymd)}, ${gathering.time}` : `${SERVICE_TIMES[0].day}, ${SERVICE_TIMES[0].time}`}</b></div>
                  <div><small>Guests</small><b>{people}{kids ? ' · with kids' : ''}</b></div>
                  <div><small>Where</small><b>Cebu City</b></div>
                </div>
                <span className="pv-t-place">{churchName}</span>
              </div>
              <div className="pv-t-stub"><Ic n="seat" /><small>ADMIT</small><b>{people}</b></div>
              {seatDone && <span className="pv-stamp">RESERVED</span>}
            </div>
            <div className={`pv-ticket is-note${asking ? '' : ' is-off'}`} aria-hidden={!asking || undefined}>
              <Art />
              <img className="pv-t-mark" src="/assets/LOGO.png" alt="" width={200} height={200} loading="lazy" decoding="async" />
              <span className="pv-t-frame" aria-hidden="true"></span>
              <div className="pv-t-main">
                <span className="pv-k">A note to the church office</span>
                <p className={`pv-t-q${q ? '' : ' is-ph'}`}>{q || 'Your question appears here as you type it.'}</p>
                <span className="pv-t-orn" aria-hidden="true" style={{ marginTop: 'auto' }}><i></i></span>
                <span className={`pv-t-sig pv-fit${shownName ? '' : ' is-ph'}`}>&mdash; {shownName || 'Your name'}</span>
                <span className="pv-t-place">{churchName}</span>
              </div>
              <div className="pv-t-stub"><Ic n="ask" /><small>QUESTION</small></div>
              {done && done.kind === 'question' && <span className="pv-stamp">SENT</span>}
            </div>
          </div>
          <SeatScene people={people} name={shownName} asking={asking} day={(done?.gathering || gathering)?.day} cheer={cheer} noteSent={noteSent}
            contact={contact} question={question} typing={typing} askDone={done?.kind === 'question'} say={say} lastF={lastF} okF={okF} />
        </div>

        {/* ---- The form, or what happens next ---- */}
        <div>
          {done ? (
            <div className="pv-done" role="status">
              <span className="pv-tick"><Ic n="check" /></span>
              {seatDone ? (
                <>
                  <h3>See you {done.gathering.day}, {first(done.name)}!</h3>
                  <p>Our ushers will be looking out for you{done.people > 1 ? ` and your group of ${done.people}` : ''}.</p>
                  <div className="pv-facts">
                    <div><span>Gathering</span><b>{done.gathering.name}</b></div>
                    <div><span>When</span><b>{gatheringDay(done.gathering.ymd, true)}, {done.gathering.time}</b></div>
                    <div><span>Guests</span><b>{done.people}{done.kids ? ', with children' : ''}</b></div>
                    <div><span>Where</span><b>Cebu City</b></div>
                  </div>
                  <div className="pv-btns">
                    <a className="pv-btn" href={calendarUrl(done.gathering, churchName)} target="_blank" rel="noopener noreferrer"><Ic n="cal" /> Add to calendar</a>
                    {directionsUrl && <a className="pv-btn is-ghost" href={directionsUrl} target="_blank" rel="noopener noreferrer"><Ic n="pin" /> Directions</a>}
                  </div>
                  <button type="button" className="pv-link" onClick={again}>Plan another visit</button>
                </>
              ) : (
                <>
                  <h3>Thank you, {first(done.name)}!</h3>
                  <p>The church office will reply to {done.contact}.</p>
                  <div className="pv-btns"><button type="button" className="pv-btn is-ghost" onClick={again}>Ask something else</button></div>
                </>
              )}
            </div>
          ) : (
            <form className="pv-form" ref={formRef} noValidate onSubmit={(e) => { e.preventDefault(); send(); }}>
              <span className="pv-k">Plan your first visit</span>
              <h2 className="pv-h2">{asking ? 'Ask us anything' : 'Let us save you a seat'}</h2>

              <div className="pv-seg" role="group" aria-label="What would you like to do?">
                <button type="button" aria-pressed={!asking} onClick={() => { setMode('seat'); setErrors({}); setSay({}); setOkF(null); setServerError(''); }}><Ic n="seat" />Save me a seat</button>
                <button type="button" aria-pressed={asking} onClick={() => { setMode('ask'); setErrors({}); setSay({}); setOkF(null); setServerError(''); }}><Ic n="ask" />Ask a question</button>
              </div>

              {!asking && (
                <>
                  <div className="pv-chips" role="group" aria-label="Which gathering">
                    {(gatherings.length ? gatherings : SERVICE_TIMES.map((s) => ({ key: `ph-${s.dow}`, name: s.name, day: s.day, time: s.time, ymd: null }))).map((g) => (
                      <button key={g.key} type="button" className="pv-chip" aria-pressed={slot === g.key} disabled={!g.ymd}
                        onClick={() => { setSlot(g.key); clearError('slot'); }}>
                        <b>{g.name}</b>
                        <small>{g.ymd ? gatheringDay(g.ymd) : g.day} · {g.time}</small>
                      </button>
                    ))}
                  </div>
                  {errors.slot && <small className="pv-err">{errors.slot}</small>}
                </>
              )}

              <label className="pv-fld" htmlFor={`${ids}-name`}>
                Your name
                <input {...fieldProps('name')} type="text" value={name} maxLength={VISIT_LIMITS.name} placeholder="Juan Dela Cruz" autoComplete="name"
                  onChange={(e) => edit('name', e.target.value, setName)} />
                <Err f="name" />
              </label>

              {!asking ? (
                <>
                  <div className="pv-row2">
                    <label className="pv-fld" htmlFor={`${ids}-contact`}>
                      Mobile or email
                      <input {...fieldProps('contact')} type="text" inputMode="email" value={contact} maxLength={VISIT_LIMITS.contact} placeholder="09XX XXX XXXX" autoComplete="tel"
                        onChange={(e) => edit('contact', e.target.value, setContact)} />
                      {errors.contact ? <Err f="contact" /> : <small>11-digit mobile or email, only to confirm.</small>}
                    </label>
                    <div className="pv-fld" role="group" aria-label="How many are coming">
                      How many?
                      <span className="pv-step">
                        <button type="button" aria-label="One fewer" disabled={people <= 1} onClick={() => setPeople((p) => Math.max(1, p - 1))}>&minus;</button>
                        <output aria-live="polite">{people}</output>
                        <button type="button" aria-label="One more" disabled={people >= VISIT_LIMITS.people} onClick={() => setPeople((p) => Math.min(VISIT_LIMITS.people, p + 1))}>+</button>
                      </span>
                    </div>
                  </div>
                  <label className="pv-check"><input type="checkbox" checked={kids} onChange={(e) => setKids(e.target.checked)} />Bringing children</label>
                </>
              ) : (
                <>
                  <label className="pv-fld" htmlFor={`${ids}-contact`}>
                    Mobile or email
                    <input {...fieldProps('contact')} type="text" inputMode="email" value={contact} maxLength={VISIT_LIMITS.contact} placeholder="09XX XXX XXXX or you@email.com" autoComplete="email"
                      onChange={(e) => edit('contact', e.target.value, setContact)} />
                    {errors.contact ? <Err f="contact" /> : <small>11-digit mobile (09XX XXX XXXX) or email.</small>}
                  </label>
                  <label className="pv-fld" htmlFor={`${ids}-question`}>
                    Your question
                    <textarea {...fieldProps('question')} rows={4} value={question} maxLength={VISIT_LIMITS.question} placeholder="Is there parking? Is there a kids’ class?"
                      onChange={(e) => edit('question', e.target.value, setQuestion)} />
                    <Err f="question" />
                  </label>
                </>
              )}

              {/* Left empty by people; a bot fills it in and its request is ignored. */}
              <input className="pv-hp" type="text" name="company" tabIndex={-1} autoComplete="off" aria-hidden="true" value={company} onChange={(e) => setCompany(e.target.value)} />

              {serverError && <p className="pv-err pv-server" role="alert">{serverError}</p>}
              <button type="submit" className="pv-btn is-wide" disabled={sending}>
                {sending ? 'Sending…' : asking ? 'Send my question' : 'Save my seat'} {!sending && <Ic n="arrow" />}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
