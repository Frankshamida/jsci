'use client';

// Dashboard > Church Services > Book a service (/book-a-service) and one
// service's form (/book-a-service/<slug>), for somebody signed in. Fits the
// window (canvas XcYbAzJfPAMweeSrsGSftk, boards "Main" and "Phone"):
//   the list    a navy column (how booking works, ISOM, My bookings, help)
//               and the services by kind, 7 kinds, in a card that scrolls
//   the form    three steps: Day & time · Details · Review. Nobody picks a
//               pastor: the request goes to every pastor free then, and the
//               first to accept takes it. Every problem shows next to its box,
//               and Send jumps to the step that needs fixing
//   phone       one step per screen; Back / Next / Send in the bar at the bottom
//   errors      every error, what the person sees, and what is kept
//
// The public pages (/church-services) are for visitors; StayInside sends
// somebody signed in here, and sign-up / log-in from there land here with the
// answers they typed (lib/bookingForm, lib/returnPlan).
//
// The address bar is the state, as in Church News: this reads it when shown,
// when the dashboard sends someone here (`nav`), and on back / forward.

import { Component, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ACCESS_LABELS, ACTIVE_STATUSES, ALL_SERVICES, CATEGORIES, PRICE_TYPES, bookingBlocked, categoryOf, dayLabel,
  includedFor, monthLabel, peso, priceBlock, serviceBySlug, statusLabel, timeLabel, todayYmd, whenLabel, addMonths,
} from '@/lib/bookings';
import {
  NOTE_MAX, afterLabel, checkBooking, clearDraft, draftHasAnswers, draftLine, fieldId, latestDraft, readDraft,
  sendBooking, writeDraft,
} from '@/lib/bookingForm';
import { rememberReturn } from '@/lib/viewer';
import { Icon, Modal, MonthCalendar, timesFor, useAvailability } from '@/components/bookings/BookingBits';
import './bookAService.css';
import './fit.css';

const BASE = '/book-a-service';
const MESSENGER_URL = 'https://m.me/CebuCityJoyfulSound';
const servicePath = (slug) => `${BASE}/${encodeURIComponent(slug)}`;
// Lower case inside a sentence, but a short form keeps its capitals (ISOM).
const shortName = (s) => s.name.split(' / ')[0].replace(/ Service$/, '').split(' ').map((w) => (/^[A-Z]{2,}$/.test(w) ? w : w.toLowerCase())).join(' ');
const withArticle = (name) => `${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name}`;
const askJoy = () => window.dispatchEvent(new Event('sh-joy-open'));
const firstName = (u) => String(u?.firstname || '').trim().split(/\s+/)[0] || 'friend';
const roleWord = (u) => (u?.role && u.role !== 'Guest' ? `${u.role} account` : 'Guest account');

const STEPS = [
  { n: 1, t: 'Choose a service', d: 'See what is included and the suggested price.' },
  { n: 2, t: 'Pick a day and a time', d: 'Only times when a pastor is free. Nothing to pay yet.' },
  { n: 3, t: 'The first pastor to accept takes it', d: 'It goes to every pastor free then. They tell you what to give: an amount, a love offering, a donation, or free.' },
  { n: 4, t: 'Get reminders', d: 'By bell and email, 1 day and 2 hours before.' },
];

function routeFromUrl() {
  const m = window.location.pathname.match(/^\/book-a-service\/([^/]+)\/?$/);
  if (m) {
    let slug = '';
    try { slug = decodeURIComponent(m[1]); } catch { slug = m[1]; }
    return { slug };
  }
  const q = new URLSearchParams(window.location.search);
  return { group: q.get('group') || '', q: q.get('q') || '' };
}

/** This account's bookings (the help column, "you already asked"). */
function useMine(actorId) {
  const [st, setSt] = useState({ list: null, loading: true, error: '' });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!actorId) return undefined;
    let alive = true;
    setSt((x) => ({ ...x, loading: true, error: '' }));
    fetch(`/api/bookings?actorId=${encodeURIComponent(actorId)}&scope=mine`, { cache: 'no-store' })
      .then((r) => r.json().then((j) => ({ ok: r.ok, j })).catch(() => ({ ok: false, j: {} })))
      .then(({ ok, j }) => {
        if (alive) setSt(ok && j.success ? { list: j.bookings || [], loading: false, error: '' } : { list: null, loading: false, error: 'Your bookings could not be loaded.' });
      })
      .catch(() => { if (alive) setSt({ list: null, loading: false, error: 'Your bookings could not be loaded. Check your connection.' }); });
    return () => { alive = false; };
  }, [actorId, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { ...st, reload };
}

/** A page that breaks shows a message here; the dashboard and sidebar stay. */
class PageGuard extends Component {
  constructor(props) { super(props); this.state = { broken: false }; }
  static getDerivedStateFromError() { return { broken: true }; }
  componentDidCatch(error) { console.error('Book a service:', error); }
  render() {
    if (!this.state.broken) return this.props.children;
    return (
      <div className="bs-note grey" role="alert">
        <b>This page hit a problem</b>
        <span>Your answers are saved. Reload to carry on.</span>
        <div className="bs-note-btns"><button type="button" className="bs-btn" onClick={() => window.location.reload()}>Reload</button></div>
      </div>
    );
  }
}

/** A coloured message box: tone must | other | info | later | ok. */
function Note({ tone, title, children, actions = [], role = 'status', onClose, id }) {
  return (
    <div className={`bs-note ${tone}`} role={role} id={id}>
      <div className="bs-note-main">
        <b>{title}</b>
        {children && <span>{children}</span>}
        {actions.length > 0 && (
          <div className="bs-note-btns">
            {actions.map((a) => (a.href
              ? <a key={a.label} className="bs-btn small" href={a.href} target="_blank" rel="noopener noreferrer">{a.label}</a>
              : <button key={a.label} type="button" className="bs-btn small" onClick={a.run} disabled={a.disabled}>{a.label}</button>))}
          </div>
        )}
      </div>
      {onClose && <button type="button" className="bs-x" aria-label="Close this message" onClick={onClose}>×</button>}
    </div>
  );
}

// ---------------------------------------------------------------- the page

export default function BookAService({ userData, nav = 0, onOpenBooking }) {
  const [route, setRoute] = useState(null);
  const top = useRef(null);
  const mine = useMine(userData?.id);

  useEffect(() => { setRoute(routeFromUrl()); }, [nav]);
  useEffect(() => {
    const onPop = () => { if (window.location.pathname.startsWith(BASE)) setRoute(routeFromUrl()); };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const goTo = useCallback((href) => {
    if (`${window.location.pathname}${window.location.search}` !== href) window.history.pushState(null, '', href);
    setRoute(routeFromUrl());
  }, []);
  const openMine = useCallback((id) => onOpenBooking?.(id || null), [onOpenBooking]);

  if (!route) return null;
  return (
    <div className="bk-dash bs bf" ref={top}>
      <PageGuard key={route.slug || 'list'}>
        {route.slug
          ? <ServicePage slug={route.slug} userData={userData} mine={mine} goTo={goTo} openMine={openMine} />
          : <ServiceList route={route} userData={userData} mine={mine} goTo={goTo} openMine={openMine} />}
      </PageGuard>
    </div>
  );
}

// ---------------------------------------------------------------- the list

// A small spelling check for "No service matches": "weding" -> Wedding Ceremony.
function distance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j += 1) d[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return d[a.length][b.length];
}
function didYouMean(q) {
  const words = q.toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 3);
  if (!words.length) return [];
  const scored = ALL_SERVICES.map((s) => {
    const names = s.name.toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 3);
    let best = 99;
    words.forEach((w) => names.forEach((n) => { best = Math.min(best, distance(w, n)); }));
    return { s, best };
  }).filter((x) => x.best <= 2).sort((a, b) => a.best - b.best);
  return scored.slice(0, 3).map((x) => x.s);
}

const matches = (s, q) => `${s.name} ${s.desc} ${s.where} ${s.categoryName}`.toLowerCase().includes(q);

function cardFacts(s, user) {
  const blocked = bookingBlocked(s, user);
  const p = priceBlock(s);
  if (blocked && s.access === 'staff') {
    return { blocked, badge: 'Booked by staff', chip: 'staff', label: 'BOOKED BY CHURCH STAFF', main: 'Not open for requests', sub: '', why: 'The church office books this one' };
  }
  if (blocked && s.access === 'members') {
    return { blocked, badge: 'Members only', chip: 'members', label: p.label, main: 'Members · give as you wish', sub: '', why: 'Opens once you are a church member' };
  }
  return { blocked: null, badge: PRICE_TYPES[s.price].label, chip: s.price, label: p.label, main: p.main, sub: p.sub, why: '' };
}

function ServiceList({ route, userData, mine, goTo, openMine }) {
  const startGroup = CATEGORIES.some((c) => c.key === route.group) ? route.group : CATEGORIES[0].key;
  const [cat, setCat] = useState(startGroup);
  const [q, setQ] = useState(route.q || '');
  const [detail, setDetail] = useState(null);
  const [resume, setResume] = useState(null);
  const scroller = useRef(null);
  useEffect(() => { setCat(startGroup); setQ(route.q || ''); }, [route]); // eslint-disable-line react-hooks/exhaustive-deps
  // A request not sent yet (typed here or on the public page).
  useEffect(() => { setResume(latestDraft((slug) => !!serviceBySlug(slug))); }, []);
  useEffect(() => { scroller.current?.scrollTo?.({ top: 0 }); }, [cat]);

  const query = q.trim().toLowerCase();
  const list = useMemo(() => (query
    ? ALL_SERVICES.filter((s) => matches(s, query))
    : (CATEGORIES.find((c) => c.key === cat)?.services || []).map((s) => serviceBySlug(s.slug))), [query, cat]);
  const suggestions = useMemo(() => (query && !list.length ? didYouMean(query) : []), [query, list.length]);
  const active = (mine.list || []).filter((b) => ACTIVE_STATUSES.includes(b.status));
  const resumeService = resume ? serviceBySlug(resume.slug) : null;
  const book = (s) => goTo(servicePath(s.slug));
  const isom = CATEGORIES.find((c) => c.key === 'isom');
  const who = [userData?.firstname, userData?.lastname].filter(Boolean).join(' ') || 'you';

  return (
    <div className="bs-fit">
      <aside className="bs-navy" aria-label="How booking works">
        <div className="bs-navy-top">
          <span className="bs-crumbs">Church Services <span aria-hidden="true">›</span> Book a service</span>
          <h1>Book a service</h1>
          <span className="bs-lead">Pick a service and a time. You don’t pick a pastor: every pastor free then gets your request, and the first to accept takes it.</span>
        </div>
        <ol className="bs-how-list">
          {STEPS.map((st) => (
            <li key={st.n} className={st.n === 3 ? 'key' : ''}><span className="bs-how-n" aria-hidden="true">{st.n}</span><span><b>{st.t}</b>{st.d}</span></li>
          ))}
        </ol>
        {isom && (
          <button type="button" className={`bs-isom ${!query && cat === 'isom' ? 'on' : ''}`} onClick={() => { setCat('isom'); setQ(''); }}>
            <small>NEW · ISOM</small>
            <b>International School of Ministries</b>
            <span>Enrollment interview, mentoring and the sending service. {isom.services.length} services.</span>
          </button>
        )}
        <div className="bs-navy-foot">
          <span className="bs-me"><Icon.check width="14" height="14" /><span>Booking as <b>{who}</b><small>{roleWord(userData)}</small></span></span>
          <button type="button" className="bs-btn yellow" onClick={() => openMine(null)}>My bookings{mine.list ? ` · ${active.length}` : ''}</button>
          <div className="bs-help-btns">
            <button type="button" className="bs-btn ghost" onClick={askJoy}>Ask Joy</button>
            <a className="bs-btn ghost" href={MESSENGER_URL} target="_blank" rel="noopener noreferrer">Message the office</a>
          </div>
        </div>
      </aside>

      <section className="bf-card bs-browse" aria-label="Services">
        <div className="bs-browse-top">
          {resumeService && (
            <Note tone="info" title={`You have ${withArticle(resumeService.name)} request not sent yet`}
              actions={[
                { label: 'Finish it', run: () => book(resumeService) },
                { label: 'Throw it away', run: () => { clearDraft(resume.slug); setResume(null); } },
              ]}>
              {draftLine(resume.draft) || 'Your answers are saved on this device.'}
            </Note>
          )}
          {mine.error && (
            <Note tone="later" title="We couldn’t load your bookings" actions={[{ label: 'Try again', run: mine.reload }]}>Check your connection, then try again.</Note>
          )}
          <form className="bs-search" role="search" onSubmit={(e) => { e.preventDefault(); document.getElementById('bs-results')?.focus(); }}>
            <label htmlFor="bs-q" className="bk-sr">Search services</label>
            <input id="bs-q" type="search" value={q} maxLength={60} onChange={(e) => setQ(e.target.value)}
              placeholder="Try “wedding”, “house blessing” or “ISOM”" autoComplete="off" />
            <button type="submit">Search</button>
          </form>
          <div className="bs-tabs" role="group" aria-label="Kinds of service">
            {CATEGORIES.map((c) => {
              const on = !query && c.key === cat;
              return (
                <button key={c.key} type="button" className={`bs-tab ${on ? 'on' : ''}`} aria-pressed={on}
                  onClick={() => { setCat(c.key); setQ(''); }}>
                  {c.name}<span className="bs-tab-n">{c.services.length}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div id="bs-results" tabIndex={-1} className="bf-scroll bs-results" ref={scroller}>
          {query && list.length > 0 && (
            <span className="bs-found" role="status">{list.length} {list.length === 1 ? 'service matches' : 'services match'} “{q.trim()}”</span>
          )}
          {!query && CATEGORIES.find((c) => c.key === cat)?.note && <span className="bs-found">{CATEGORIES.find((c) => c.key === cat).note}</span>}
          {list.length > 0 && (
            <div className="bs-grid">
              {list.map((s) => {
                const f = cardFacts(s, userData);
                return (
                  <article className="bs-card" key={s.slug}>
                    <div className="bs-card-top"><h2>{s.name}</h2><span className={`bs-badge ${f.chip}`}>{f.badge}</span></div>
                    <p>{s.desc}</p>
                    <div className="bs-price"><small>{f.label}</small><b>{f.main}</b>{f.sub && <span>{f.sub}</span>}</div>
                    <div className="bs-card-btns">
                      <button type="button" className="bs-btn" onClick={() => setDetail(s)}>See details</button>
                      {f.blocked
                        ? <span className="bs-cannot">{f.why}</span>
                        : <a className="bs-btn gold" href={servicePath(s.slug)} onClick={(e) => { e.preventDefault(); book(s); }}>Book this <Icon.arrow /></a>}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
          {query && !list.length && (
            <div className="bs-empty" role="status">
              <b>No service matches “{q.trim()}”</b>
              <span>{suggestions.length ? `Did you mean ${suggestions[0].name}?` : 'Check the spelling, or try one of these.'}</span>
              <div className="bs-note-btns">
                {(suggestions.length ? suggestions.map((s) => ({ label: s.name, run: () => setQ(s.name) }))
                  : ['Wedding', 'Blessing', 'Counseling', 'ISOM'].map((w) => ({ label: w, run: () => setQ(w) })))
                  .map((x) => <button key={x.label} type="button" className="bs-btn" onClick={x.run}>{x.label}</button>)}
                <button type="button" className="bs-btn dark" onClick={() => setQ('')}>Clear the search</button>
              </div>
            </div>
          )}
        </div>
      </section>

      {detail && <DetailWindow s={detail} user={userData} onClose={() => setDetail(null)} onBook={() => { setDetail(null); book(detail); }} />}
    </div>
  );
}

function beforeNotes(s) {
  const out = [];
  if (s.slug === 'wedding-ceremony') out.push('Pre-marital counseling comes first. If you have not had it yet, the pastor can book it with you.');
  else if (s.note) out.push(s.note);
  if (s.accessNote && s.slug !== 'wedding-ceremony') out.push(`Who it is for: ${s.accessNote}.`);
  const cat = categoryOf(s.category);
  if (cat?.note) out.push(cat.note);
  if (s.docs) out.push(`Have these ready: ${s.docs}. You can add them later from My bookings.`);
  return out;
}
function priceText(s) {
  if (s.price === 'free') return 'Free · nothing to pay';
  if (s.price === 'love') {
    const p = s.prices[0] || {};
    return p.max ? `Love offering · suggested free up to ${peso(p.max)}${p.per ? ` ${p.per}` : ''}` : 'Love offering · give as you wish';
  }
  return s.prices.map((p) => `${peso(p.min)}–${peso(p.max)}${p.label ? ` ${p.label.replace(/^At/, 'at')}` : ''}`).join(' · ');
}

function DetailWindow({ s, user, onClose, onBook }) {
  const f = cardFacts(s, user);
  const notes = beforeNotes(s);
  return (
    <Modal title={s.name} onClose={onClose} labelledBy="bs-detail-title">
      <div className="bs-detail">
        <div className="bs-tags">
          <span className={`bs-badge ${f.chip}`}>{f.badge}</span>
          <span className="bs-badge who">{ACCESS_LABELS[s.access]}</span>
        </div>
        <p>{s.desc}</p>
        <h3>What is included</h3>
        <ul>{includedFor(s).map((i) => <li key={i}>{i}</li>)}</ul>
        {notes.length > 0 && (<><h3>Before you book</h3><ul>{notes.map((n) => <li key={n}>{n}</li>)}</ul></>)}
        <h3>Suggested price</h3>
        <p className="bs-muted">{priceText(s)}. {s.price === 'free' ? '' : 'Your pastor confirms the final amount, or tells you it is a love offering, a donation, or free. You pay nothing now.'}</p>
        <div className="bs-note-btns">
          {f.blocked
            ? <a className="bs-btn" href={MESSENGER_URL} target="_blank" rel="noopener noreferrer">Message the office</a>
            : <button type="button" className="bs-btn gold" onClick={onBook}>Book this service</button>}
          <button type="button" className="bs-btn" onClick={onClose}>Close</button>
        </div>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- one service

function ServicePage({ slug, userData, mine, goTo, openMine }) {
  const s = useMemo(() => serviceBySlug(slug), [slug]);
  // `nav`: the form asks before leaving with answers not sent.
  const crumbs = (name, nav = goTo) => (
    <nav className="bs-crumbs" aria-label="Breadcrumb">
      <a href={BASE} onClick={(e) => { e.preventDefault(); nav(BASE); }}>Church Services</a> <span aria-hidden="true">›</span>{' '}
      <a href={BASE} onClick={(e) => { e.preventDefault(); nav(BASE); }}>Book a service</a>
      {name && <> <span aria-hidden="true">›</span> <span className="bs-crumb-now" aria-current="page">{name}</span></>}
    </nav>
  );

  // An old or wrong link: never a blank page inside the dashboard.
  if (!s) {
    return (
      <div className="bs-wrap">
        {crumbs('')}
        <Note tone="other" role="alert" title="That service is not offered any more"
          actions={[{ label: 'See all services', run: () => goTo(BASE) }]}>
          It may have a new name. Here is what the church offers now.
        </Note>
      </div>
    );
  }
  const blocked = bookingBlocked(s, userData);
  if (blocked) {
    const staff = s.access === 'staff';
    return (
      <div className="bs-wrap">
        {crumbs(s.name)}
        <div className="bs-title"><h1>{s.name}</h1></div>
        <Note tone={staff ? 'later' : 'other'} role="alert"
          title={staff ? 'Booked by church staff' : 'Opens once you are a church member'}
          actions={[{ label: 'Message the office', href: MESSENGER_URL }, { label: 'See all services', run: () => goTo(BASE) }]}>
          {staff ? 'The church office books this one. Message them if you need it.' : 'The church office can welcome you as a member.'}
        </Note>
      </div>
    );
  }
  return <BookingForm key={s.slug} s={s} userData={userData} mine={mine} goTo={goTo} openMine={openMine} crumbs={crumbs} />;
}

// ---------------------------------------------------------------- the form

function FieldInput({ f, value, onChange, onBlur, error }) {
  const id = fieldId(f.key);
  const eid = `${id}-e`;
  const err = error ? <span className="bs-err" id={eid}>⚠ {error}</span> : null;
  const label = <>{f.label}{!f.required && <span className="bs-opt"> (optional)</span>}</>;
  if (f.kind === 'checks') {
    const list = Array.isArray(value) ? value : [];
    return (
      <fieldset className="bs-field wide" id={id} tabIndex={-1} aria-invalid={!!error || undefined} aria-describedby={error ? eid : undefined}>
        <legend>{label}</legend>
        <div className="bs-checks">
          {f.options.map((o) => (
            <label key={o} className={`bs-check ${list.includes(o) ? 'on' : ''}`}>
              <input type="checkbox" checked={list.includes(o)} onBlur={onBlur}
                onChange={(e) => onChange(e.target.checked ? [...list, o] : list.filter((x) => x !== o))} />{o}
            </label>
          ))}
        </div>
        {f.hint && <small className="bs-hint">{f.hint}</small>}
        {err}
      </fieldset>
    );
  }
  const common = {
    id, className: `bs-in ${error ? 'bad' : ''}`, value: value || '', onBlur,
    'aria-invalid': !!error || undefined, 'aria-describedby': error ? eid : undefined, 'aria-required': f.required || undefined,
  };
  let input;
  if (f.kind === 'choice') {
    input = (
      <select {...common} onChange={(e) => onChange(e.target.value)}>
        <option value="">Choose…</option>
        {f.options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    );
  } else if (f.kind === 'textarea') {
    input = <textarea {...common} rows={3} placeholder={f.placeholder || ''} onChange={(e) => onChange(e.target.value)} />;
  } else {
    input = (
      <input {...common} type={f.kind === 'date' ? 'date' : 'text'} inputMode={f.kind === 'number' ? 'numeric' : undefined}
        placeholder={f.placeholder || (f.kind === 'number' ? 'About how many' : '')} onChange={(e) => onChange(e.target.value)} />
    );
  }
  return (
    <div className={`bs-field ${f.kind === 'textarea' ? 'wide' : ''}`}>
      <label htmlFor={id}>{label}</label>
      {input}
      {f.hint && <small className="bs-hint">{f.hint}</small>}
      {err}
    </div>
  );
}

// Two required "full name" questions (a couple) read as one line in the card.
function detailsLine(s, fields) {
  const names = s.fields.filter((f) => f.required && f.kind === 'text' && /full name/i.test(f.label)).slice(0, 2);
  const val = (f) => String(fields[f.key] || '').split(/[,;]/)[0].trim();
  if (names.length === 2 && names.every(val)) return { k: /groom|bride/i.test(names[0].label) ? 'COUPLE' : 'NAMES', v: `${val(names[0])} & ${val(names[1])}` };
  const first = s.fields.find((f) => f.kind === 'text' && String(fields[f.key] || '').trim());
  return { k: 'DETAILS', v: first ? String(fields[first.key]).trim() : 'All answered' };
}

const WIZ = [
  { key: 'when', label: 'Day & time' },
  { key: 'details', label: 'Details' },
  { key: 'review', label: 'Review' },
];

function BookingForm({ s, userData, mine, goTo, openMine, crumbs }) {
  const venues = [s.venues.church && 'church', s.venues.venue && 'venue'].filter(Boolean);
  const [step, setStep] = useState(0);
  const [where, setWhere] = useState(venues[0] || 'church');
  const [place, setPlace] = useState('');
  const [month, setMonth] = useState(() => todayYmd().slice(0, 7));
  const [ymd, setYmd] = useState('');
  const [hm, setHm] = useState('');
  const [fields, setFields] = useState({});
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  const [touched, setTouched] = useState(() => new Set());
  const [serverField, setServerField] = useState(null);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState(null);
  const [sent, setSent] = useState(null);
  const [lockUntil, setLockUntil] = useState(0);
  const [banner, setBanner] = useState(false);
  const [broken, setBroken] = useState(false);
  const [slotNote, setSlotNote] = useState(false);
  const [leaving, setLeaving] = useState(null);
  const sendingRef = useRef(false);
  const restored = useRef(false);
  const savedDraft = useRef(null);
  const savedChecked = useRef(false);
  const scroller = useRef(null);
  const { data, loading, error: timesError, reload } = useAvailability(s.slug, month);

  // The answers typed before (here, or on the public page before signing in).
  useEffect(() => {
    const { draft: d, broken: bad } = readDraft(s.slug);
    if (bad) setBroken(true);
    if (d) {
      if (d.where && s.venues[d.where]) setWhere(d.where);
      setPlace(d.place || ''); setFields(d.fields && typeof d.fields === 'object' ? d.fields : {});
      setPhone(d.phone || ''); setNote(d.note || '');
      // A saved day that has passed: only the time is asked for again.
      if (d.ymd && /^\d{4}-\d{2}-\d{2}$/.test(d.ymd)) {
        if (d.ymd < todayYmd()) setSlotNote(true);
        else { setYmd(d.ymd); setMonth(d.ymd.slice(0, 7)); setHm(d.hm || ''); }
      }
      if (draftHasAnswers(d)) { setBanner(true); savedDraft.current = d; }
    }
    restored.current = true;
  }, [s.slug]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!restored.current || sent) return;
    writeDraft(s.slug, { where, place, fields, phone, note, ymd, hm, name: s.name });
  }, [s.slug, s.name, where, place, fields, phone, note, ymd, hm, sent]);

  // A saved time that has passed or was taken since: only the time is cleared.
  useEffect(() => {
    const d = savedDraft.current;
    if (savedChecked.current || !d?.ymd || d.ymd < todayYmd() || loading || !data) return;
    savedChecked.current = true;
    // Its month can no longer be booked (too far ahead): pick again.
    if (data.month !== d.ymd.slice(0, 7)) { setYmd(''); setHm(''); setSlotNote(true); return; }
    const t = timesFor(data, d.ymd);
    const dayOk = t.some((x) => x.ok);
    const slotOk = !d.hm || t.some((x) => x.hm === d.hm && x.ok);
    if (!dayOk) { setYmd(''); setHm(''); setSlotNote(true); } else if (!slotOk) { setHm(''); setSlotNote(true); }
  }, [data, loading]);

  // A rate limit greys Send out until the time it names.
  useEffect(() => {
    if (!lockUntil) return undefined;
    const t = setTimeout(() => setLockUntil(0), Math.max(0, lockUntil - Date.now()));
    return () => clearTimeout(t);
  }, [lockUntil]);
  // Back online: the "offline" message goes; Send works again.
  useEffect(() => {
    const on = () => setResult((r) => (r?.kind === 'offline' ? null : r));
    window.addEventListener('online', on);
    return () => window.removeEventListener('online', on);
  }, []);
  useEffect(() => { scroller.current?.scrollTo?.({ top: 0 }); }, [step]);

  const changed = (key) => {
    setResult((r) => (r && r.kind !== 'sent' && r.kind !== 'too-many' ? null : r));
    if (serverField && serverField.field === key) setServerField(null);
  };
  const touch = (key) => setTouched((t) => (t.has(key) ? t : new Set(t).add(key)));
  const setField = (k, v) => { changed(k); setFields((f) => ({ ...f, [k]: v })); };

  // ---- the day's times (each with the pastors free then)
  const times = ymd ? timesFor(data, ymd) : [];
  const slot = hm ? times.find((t) => t.hm === hm) : null;
  const freeNow = slot?.free?.length || 0;
  const pickTime = (t) => { changed('when'); setHm(t); setSlotNote(false); };
  const pickDay = (d) => { changed('when'); setYmd(d); setHm(''); setSlotNote(false); };

  // ---- checks
  const answers = { where, place, ymd, hm, fields, phone, note };
  const E = { ...checkBooking(s, answers) };
  if (serverField && !E[serverField.field]) E[serverField.field] = serverField.message;
  const shows = (k) => !!E[k] && (tried || touched.has(k) || serverField?.field === k);
  const detailKeys = [...s.fields.map((f) => f.key), 'phone', 'note'];
  const keysOf = (i) => (i === 0 ? ['place', 'when'] : i === 1 ? detailKeys : []);
  const stepOk = (i) => keysOf(i).every((k) => !E[k]);
  const stepOfKey = (k) => (k === 'place' || k === 'when' ? 0 : 1);
  const dl = detailsLine(s, fields);
  const whenText = ymd && hm ? `${dayLabel(ymd)} · ${timeLabel(hm)}` : ymd ? `${dayLabel(ymd)} · pick a time` : 'Not picked yet';
  const whoText = hm && slot ? `${freeNow === 1 ? 'The 1 pastor' : `The ${freeNow} pastors`} free then · first to accept takes it` : 'The pastors free then · first to accept takes it';
  const dirty = !sent && draftHasAnswers(answers);
  const locked = lockUntil > Date.now();

  const jump = (id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const focusable = el.matches('input, select, textarea, fieldset, button, [tabindex]') ? el : el.querySelector('input, select, textarea, button:not([disabled])');
    setTimeout(() => focusable?.focus({ preventScroll: true }), 250);
  };
  const leave = (href) => { if (dirty) setLeaving(href); else goTo(href); };
  /** Go to a step and, if asked, to one answer on it. */
  const goStep = (i, key) => {
    setStep(i);
    if (key) setTimeout(() => jump(fieldId(key)), 60);
  };
  const next = () => {
    const bad = keysOf(step).filter((k) => E[k]);
    if (bad.length) {
      setTouched((t) => { const n = new Set(t); bad.forEach((k) => n.add(k)); return n; });
      jump(fieldId(bad[0]));
      return;
    }
    setStep((i) => Math.min(i + 1, WIZ.length - 1));
  };

  // ---- send
  const submit = async (e) => {
    e?.preventDefault?.();
    if (step < WIZ.length - 1) { next(); return; }
    if (sendingRef.current || sent || locked) return; // a second tap does nothing
    setTried(true);
    setResult(null);
    const bad = Object.keys(E);
    if (bad.length) {
      const first = ['place', 'when', ...detailKeys].find((k) => E[k]) || bad[0];
      goStep(stepOfKey(first), first);
      return;
    }
    sendingRef.current = true;
    setSending(true);
    const r = await sendBooking({
      actorId: userData?.id, service: s.slug, venueKind: where, venuePlace: where === 'venue' ? place : '',
      ymd, hm, fields, phone, note,
    });
    sendingRef.current = false;
    setSending(false);
    if (r.kind === 'sent') {
      clearDraft(s.slug);
      setSent(r.booking || {});
      setResult({ kind: 'sent' });
      setBanner(false);
      mine.reload();
      return;
    }
    if (r.kind === 'field') {
      setServerField({ field: r.field, message: r.message });
      if (r.field === 'when') setHm('');
      goStep(stepOfKey(r.field), r.field);
      return;
    }
    if (r.kind === 'time-taken' || r.kind === 'no-pastor') { setResult({ ...r, at: hm }); setHm(''); reload(); return; }
    if (r.kind === 'too-many') { setLockUntil(Date.now() + r.retryAfter * 1000); setResult({ ...r, until: afterLabel(r.retryAfter) }); return; }
    if (r.kind === 'signed-out') rememberReturn(servicePath(s.slug));
    setResult(r);
  };

  // Other open times that day, for "That time was just taken".
  const otherTimes = (ymd ? timesFor(data, ymd) : []).filter((t) => t.ok && t.hm !== result?.at).slice(0, 3);
  const backToTimes = (t) => { pickTime(t); setResult(null); };
  const answer = (() => {
    if (!result || result.kind === 'sent') return null;
    const keep = 'Your answers are kept.';
    switch (result.kind) {
      case 'time-taken':
      case 'no-pastor':
        return {
          tone: 'must', title: result.past ? 'That time has passed' : 'That time is no longer open',
          body: `${result.past ? 'Pick a later time.' : `Every pastor free at ${timeLabel(result.at) || 'that time'} got booked a moment ago. Pick another time.`} ${keep}`,
          actions: [
            ...otherTimes.map((t) => ({ label: timeLabel(t.hm), run: () => backToTimes(t.hm) })),
            { label: 'Pick another day', run: () => { setYmd(''); setHm(''); setResult(null); goStep(0, 'when'); } },
          ],
        };
      case 'duplicate':
        return {
          tone: 'info', title: 'You already asked for this',
          body: `You sent ${withArticle(s.name)} request for ${ymd ? dayLabel(ymd, { year: false }) : 'this day'}${result.at || hm ? ` at ${timeLabel(result.at || hm)}` : ''}. It is in My bookings.`,
          actions: [{ label: 'Open My bookings', run: () => openMine(null) }],
        };
      case 'too-many':
        return { tone: 'other', title: 'Too many requests for now', body: `You can send 8 requests an hour. Try again after ${result.until}. ${keep}`, actions: [] };
      case 'offline':
        return {
          tone: 'later', title: 'You are offline',
          body: 'Nothing was sent. Your answers are saved on this device. Send again when you are back online.',
          actions: [{ label: 'Try again', run: () => submit() }],
        };
      case 'signed-out':
        return {
          tone: 'other', title: 'Your sign-in ended', body: 'Sign in again and you come back here with your answers.',
          actions: [{ label: 'Sign in again', run: () => window.location.assign(`/login?next=${encodeURIComponent(servicePath(s.slug))}`) }],
        };
      case 'not-allowed':
        return {
          tone: 'other', title: 'This service is not open to your account',
          body: result.message || 'The church office can help you book it.',
          actions: [{ label: 'Message the office', href: MESSENGER_URL }],
        };
      default:
        return {
          tone: 'must', title: 'Something went wrong on our side',
          body: 'Nothing was sent and your answers are kept. Try again, or message the church office.',
          actions: [{ label: 'Try again', run: () => submit() }, { label: 'Message the office', href: MESSENGER_URL }],
        };
    }
  })();

  // Already asked for this service: shown above the form; another date still works.
  const already = (mine.list || []).find((b) => b.serviceSlug === s.slug && ACTIVE_STATUSES.includes(b.status) && b.id !== sent?.id);
  const firstOpen = data?.days ? Object.keys(data.days).sort().find((d) => data.days[d].some((t) => t.free.length)) : null;
  const noPastors = !loading && data && !(data.pastors || []).length;
  const noDays = !loading && data && !noPastors && !firstOpen;
  const canNext = data && month < (data.last || addMonths(`${month}-01`, 12).slice(0, 7));
  const price = s.price === 'range'
    ? <>Suggested <b>{s.prices.map((p) => `${peso(p.min)}–${peso(p.max)}`)[0]}</b>{s.prices[0]?.label ? ` ${s.prices[0].label.replace(/^At/, 'at')}` : ''}{s.prices[1] ? ` · ${peso(s.prices[1].min)}–${peso(s.prices[1].max)} ${s.prices[1].label.replace(/^At/, 'at')}` : ''}</>
    : <b>{priceText(s)}</b>;
  const notes = beforeNotes(s);
  const resultBox = answer && (
    <div className={`bs-note ${answer.tone}`} role="alert" id="bs-result" tabIndex={-1}>
      <div className="bs-note-main">
        <b>{answer.title}</b>
        <span>{answer.body}</span>
        {answer.actions.length > 0 && (
          <div className="bs-note-btns">
            {answer.actions.map((a) => (a.href
              ? <a key={a.label} className="bs-btn small" href={a.href} target="_blank" rel="noopener noreferrer">{a.label}</a>
              : <button key={a.label} type="button" className="bs-btn small" onClick={a.run}>{a.label}</button>))}
          </div>
        )}
      </div>
    </div>
  );
  const fieldRows = s.fields.filter((f) => fields[f.key] && (!Array.isArray(fields[f.key]) || fields[f.key].length))
    .map((f) => ({ k: f.label, v: Array.isArray(fields[f.key]) ? fields[f.key].join(', ') : String(fields[f.key]) }));
  const cardRows = [
    { k: 'WHERE', i: 0, key: 'place', ok: !E.place, v: where === 'church' ? 'At the church' : (place.trim() ? `At ${place.trim()}` : 'Venue address missing') },
    { k: 'WHEN', i: 0, key: 'when', ok: !E.when, v: whenText },
    { k: 'WHO GETS IT', i: 0, key: 'when', ok: true, v: whoText },
    { k: dl.k, i: 1, key: detailKeys.find((x) => E[x]), ok: stepOk(1), v: stepOk(1) ? dl.v : ((tried || step > 1) ? 'Something here needs fixing' : 'Not filled in yet') },
  ];
  const sendLabel = sending ? 'Sending…' : locked ? `Try again after ${result?.until || 'a while'}` : 'Send my request';
  const nextLabel = step === 0 ? 'Next: Details' : step === 1 ? 'Next: Review' : sendLabel;
  const barText = answer ? `⚠ ${answer.title}` : [ymd ? dayLabel(ymd, { year: false }) : '', hm ? timeLabel(hm) : ''].filter(Boolean).join(' · ') || `Step ${step + 1} of 3`;

  // ---- sent: who got it
  if (sent) {
    const names = sent.askedNames || [];
    return (
      <div className="bs-fit bs-wiz">
        <div className="bs-wiz-head">{crumbs(s.name)}</div>
        <section className="bf-card bs-sent" role="status" aria-live="polite">
          <span className="bs-sent-ok" aria-hidden="true">✓</span>
          <h1>Sent to {sent.askedCount === 1 ? '1 pastor' : `${sent.askedCount || names.length} pastors`}</h1>
          <span className="bs-lead">{names.length ? `${names.join(', ')}. ` : ''}The first to accept is your pastor; they tell you what to give. If nobody accepts within a day, the church office finds one.</span>
          <dl className="bs-sent-dl">
            <div><dt>Service</dt><dd>{s.name}</dd></div>
            <div><dt>When</dt><dd>{whenText}</dd></div>
            <div><dt>Where</dt><dd>{cardRows[0].v}</dd></div>
            {sent.ref && <div><dt>Booking</dt><dd>{sent.ref}</dd></div>}
          </dl>
          <span className="bs-muted">You hear back by bell and email. Nothing to pay yet.</span>
          <div className="bs-note-btns">
            <button type="button" className="bs-btn gold" onClick={() => openMine(sent.id)}>Open My bookings</button>
            <button type="button" className="bs-btn" onClick={() => goTo(BASE)}>Book another service</button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="bs-fit bs-wiz">
      <div className="bs-wiz-head">
        {crumbs(s.name, leave)}
        <div className="bs-title">
          <h1>Book {withArticle(s.name)}</h1>
          <span className="bs-price-line">{price}</span>
        </div>
      </div>

      <ol className="bs-steps3" aria-label="Steps">
        {WIZ.map((w, i) => {
          const isDone = i < step && stepOk(i);
          const bad = (tried || i < step) && i < 2 && !stepOk(i);
          const reach = i <= step || WIZ.slice(0, i).every((_, j) => stepOk(j));
          return (
            <li key={w.key}>
              <button type="button" className={`bs-step3 ${i === step ? 'on' : ''} ${isDone ? 'ok' : ''} ${bad ? 'bad' : ''}`} aria-current={i === step ? 'step' : undefined}
                disabled={!reach} onClick={() => setStep(i)}>
                <span className="bs-step-dot" aria-hidden="true">{bad ? '!' : isDone ? '✓' : i + 1}</span>{w.label}
                <span className="bk-sr">{bad ? ', needs fixing' : isDone ? ', done' : ''}</span>
              </button>
            </li>
          );
        })}
      </ol>

      <div className="bs-wiz-body">
        <form id="bs-form" className="bf-card bs-wiz-main" noValidate onSubmit={submit} aria-label={`Book ${withArticle(s.name)}`}>
          <div className="bf-scroll bs-wiz-scroll" ref={scroller}>
            {banner && (
              <div className="bs-banner" role="status">
                <span className="bs-banner-ok" aria-hidden="true">✓</span>
                <span><b>Welcome back, {firstName(userData)}.</b> Everything you typed before is filled in.</span>
                <button type="button" className="bs-x light" aria-label="Close this message" onClick={() => setBanner(false)}>×</button>
              </div>
            )}
            {broken && (
              <Note tone="other" title="We couldn’t bring back your earlier answers" onClose={() => setBroken(false)}>
                Please fill them in again. Sorry about that.
              </Note>
            )}
            {already && step === 0 && (
              <Note tone="info" title={`You already have ${withArticle(s.name)} request`}
                actions={[{ label: 'Open My bookings', run: () => openMine(already.id) }]}>
                {whenLabel(already.startAt, { year: false })} · {statusLabel(already).toLowerCase()}{already.pastorName ? ` · ${already.pastorName}` : ''}. You can still book another date.
              </Note>
            )}

            {step === 0 && (
              <>
                {venues.length > 1 || where === 'venue' ? (
                  <div className="bs-part">
                    <h2>Where</h2>
                    {venues.length > 1 && (
                      <div className="bs-tiles" role="radiogroup" aria-label="Where">
                        {venues.map((v) => (
                          <label key={v} className={`bs-tile ${where === v ? 'on' : ''}`}>
                            <input type="radio" name="bs-where" checked={where === v} onChange={() => { changed('place'); setWhere(v); }} />
                            <b>{v === 'church' ? 'At the church' : (s.venues.church ? 'At your venue' : 'At your place')}</b>
                            <span>{v === 'church' ? 'Grace Hall or the main sanctuary' : `${s.where}. Add the address.`}</span>
                          </label>
                        ))}
                      </div>
                    )}
                    {where === 'venue' && (
                      <div className="bs-field">
                        <label htmlFor="bs-place">{venues.length > 1 ? 'Venue address' : 'Your address'}</label>
                        <input id="bs-place" className={`bs-in ${shows('place') ? 'bad' : ''}`} value={place} maxLength={200}
                          aria-invalid={shows('place') || undefined} aria-describedby={shows('place') ? 'bs-place-e' : undefined} aria-required="true"
                          placeholder="House no., street, barangay, city" autoComplete="street-address"
                          onBlur={() => touch('place')} onChange={(e) => { changed('place'); setPlace(e.target.value); }} />
                        {shows('place') && <span className="bs-err" id="bs-place-e">⚠ {E.place}</span>}
                        {!shows('place') && place.trim().length >= 5 && (
                          <small className="bs-hint"><a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`} target="_blank" rel="noopener noreferrer">Check it on the map</a></small>
                        )}
                      </div>
                    )}
                  </div>
                ) : <span className="bs-hint">At the church: Grace Hall or the main sanctuary.</span>}

                {slotNote && (
                  <Note tone="other" title="Your saved time is no longer open" onClose={() => setSlotNote(false)}>
                    Pick a new time; the rest of your answers are kept.
                  </Note>
                )}
                {timesError && (
                  <Note tone="must" role="alert" title="We couldn’t load the open times" actions={[{ label: 'Try again', run: reload }]}>
                    The calendar did not answer. The date you picked stays picked.
                  </Note>
                )}
                {noPastors && (
                  <Note tone="later" title="No pastor is taking bookings yet" actions={[{ label: 'Message the office', href: MESSENGER_URL }]}>
                    Please message the church office; they will book it for you.
                  </Note>
                )}

                <div className="bs-when-grid">
                  <div id="bs-when" tabIndex={-1} className="bs-cal">
                    <h2>Day</h2>
                    <MonthCalendar month={month} setMonth={setMonth} data={data} value={ymd} loading={loading} onPick={pickDay} />
                    {loading && <span className="bs-hint" role="status">Loading the open days…</span>}
                    {!ymd && firstOpen && (
                      <div className="bs-first">
                        <span>First open day:</span>
                        <button type="button" className="bs-btn small" onClick={() => pickDay(firstOpen)}>{dayLabel(firstOpen, { year: false })}</button>
                      </div>
                    )}
                    {noDays && (
                      <Note tone="other" title={`No open days in ${monthLabel(month)}`}
                        actions={canNext ? [{ label: 'Next month', run: () => setMonth(addMonths(`${month}-01`, 1).slice(0, 7)) }] : []}>
                        The days left are too soon, fully booked or days off.
                      </Note>
                    )}
                  </div>
                  <div className="bs-timecol">
                    <h2>{ymd ? `Times on ${dayLabel(ymd, { year: false })}` : 'Time'}</h2>
                    {!ymd && <span className="bs-hint">Pick a day first. Days you can’t pick are too soon, fully booked or a day off.</span>}
                    {ymd && (
                      <div className="bs-times" role="group" aria-label={`Open times on ${dayLabel(ymd, { weekday: 'long' })}`}>
                        {loading && !times.length && <span className="bs-hint">Loading the times…</span>}
                        {!loading && !times.length && <span className="bs-hint">No open times that day. Pick another day.</span>}
                        {times.map((t) => (
                          <button key={t.hm} type="button" className={`bs-time ${hm === t.hm ? 'on' : ''} ${t.ok ? '' : 'taken'}`}
                            aria-pressed={hm === t.hm} disabled={!t.ok} onClick={() => pickTime(t.hm)}>
                            {timeLabel(t.hm)}{t.ok ? '' : <span className="bk-sr"> (taken)</span>}
                          </button>
                        ))}
                      </div>
                    )}
                    {shows('when') && <span className="bs-err">⚠ {E.when}</span>}
                    <div className="bs-nopastor">
                      <b>No need to pick a pastor</b>
                      <span>
                        {hm && slot
                          ? `${freeNow === 1 ? '1 pastor is' : `${freeNow} pastors are`} free at ${timeLabel(hm)}. Your request goes to ${freeNow === 1 ? 'them' : 'all of them'}, and the first to accept takes it.`
                          : 'Only times when a pastor is free are open. Your request goes to every pastor free then, and the first to accept takes it.'}
                      </span>
                    </div>
                  </div>
                </div>
              </>
            )}

            {step === 1 && (
              <>
                {notes.length > 0 && (
                  <details className="bs-before">
                    <summary>What is included, and what to have ready</summary>
                    <ul>{[...includedFor(s), ...notes].map((n) => <li key={n}>{n}</li>)}</ul>
                  </details>
                )}
                <div className="bs-part">
                  <h2>About the {shortName(s)}</h2>
                  <div className="bs-fields">
                    {s.fields.map((f) => (
                      <FieldInput key={f.key} f={f} value={fields[f.key]} error={shows(f.key) ? E[f.key] : ''}
                        onBlur={() => touch(f.key)} onChange={(v) => setField(f.key, v)} />
                    ))}
                    <div className="bs-field">
                      <label htmlFor="bs-phone">Mobile number</label>
                      <input id="bs-phone" className={`bs-in ${shows('phone') ? 'bad' : ''}`} type="tel" inputMode="tel" autoComplete="tel"
                        value={phone} maxLength={20} placeholder="0917 555 0142" aria-required="true"
                        aria-invalid={shows('phone') || undefined} aria-describedby={shows('phone') ? 'bs-phone-e' : undefined}
                        onBlur={() => touch('phone')} onChange={(e) => { changed('phone'); setPhone(e.target.value); }} />
                      {shows('phone') ? <span className="bs-err" id="bs-phone-e">⚠ {E.phone}</span> : <small className="bs-hint">Spaces and dashes are fine.</small>}
                    </div>
                  </div>
                  <div className="bs-field">
                    <label htmlFor="bs-note">Anything the pastor should know <span className="bs-opt">(optional)</span></label>
                    <textarea id="bs-note" className={`bs-in ${shows('note') ? 'bad' : ''}`} rows={3} value={note}
                      placeholder="For example: a prayer you would like, or family members who will speak"
                      aria-invalid={shows('note') || undefined} aria-describedby="bs-note-c"
                      onBlur={() => touch('note')} onChange={(e) => { changed('note'); setNote(e.target.value); }} />
                    <span id="bs-note-c" className={`bs-count ${note.length > NOTE_MAX ? 'over' : ''}`}>
                      {note.length > NOTE_MAX ? `⚠ ${E.note}` : `${note.length} of ${NOTE_MAX} characters`}
                    </span>
                  </div>
                </div>
              </>
            )}

            {step === 2 && (
              <div className="bs-part">
                <h2>Check, then send</h2>
                <dl className="bs-review">
                  {cardRows.slice(0, 3).map((r) => (
                    <div key={r.k} className={r.ok ? '' : 'bad'}>
                      <dt>{r.k}</dt><dd>{r.v}</dd>
                      {r.k !== 'WHO GETS IT' && <button type="button" className="bs-link" onClick={() => goStep(r.i, r.ok ? null : r.key)}>Change</button>}
                    </div>
                  ))}
                  {fieldRows.map((r) => (
                    <div key={r.k}><dt>{r.k}</dt><dd>{r.v}</dd><button type="button" className="bs-link" onClick={() => goStep(1)}>Change</button></div>
                  ))}
                  <div className={E.phone ? 'bad' : ''}><dt>Mobile</dt><dd>{phone || 'Missing'}</dd><button type="button" className="bs-link" onClick={() => goStep(1, E.phone ? 'phone' : null)}>Change</button></div>
                  {note.trim() && <div><dt>Your note</dt><dd>“{note.trim()}”</dd><button type="button" className="bs-link" onClick={() => goStep(1, 'note')}>Change</button></div>}
                </dl>
                {resultBox}
                <span className="bs-muted">Nothing to pay yet. The pastor who accepts tells you what to give: an amount, a love offering, a donation, or free. You hear back by bell and email.</span>
              </div>
            )}
          </div>

          <div className="bs-bar bs-wiz-foot">
            {step > 0 && <button type="button" className="bs-btn" onClick={() => setStep(step - 1)}>Back</button>}
            <span className="bs-bar-txt">{answer
              ? <button type="button" className="bs-link" onClick={() => jump('bs-result')}>{barText}</button>
              : barText}</span>
            <button type="submit" className="bs-send" disabled={step === 2 && (sending || locked)} aria-busy={sending || undefined}>{nextLabel}</button>
          </div>
        </form>

        <aside className="bs-wiz-side" aria-label="Your request">
          <section className="bs-card-req">
            <div className="bs-req-head"><h2>Your request</h2><span>Step {step + 1} of 3</span></div>
            {cardRows.map((r) => {
              const bad = !r.ok && (tried || step > r.i);
              return (
                <button key={r.k} type="button" className="bs-req-row" onClick={() => goStep(r.i, r.ok ? null : r.key)}>
                  <span className={`bs-req-mark ${r.ok ? 'ok' : bad ? 'bad' : ''}`} aria-hidden="true">{r.ok ? '✓' : '!'}</span>
                  <span className="bs-req-txt"><small>{r.k}</small><span className={bad ? 'bad' : ''}>{r.v}</span></span>
                </button>
              );
            })}
            <span className="bs-muted">{price}</span>
          </section>
          <section className="bs-help">
            <h2>Not sure?</h2>
            <span>Ask Joy, or message the church office.</span>
            <div className="bs-help-btns">
              <button type="button" className="bs-btn yellow" onClick={askJoy}>Ask Joy</button>
              <a className="bs-btn" href={MESSENGER_URL} target="_blank" rel="noopener noreferrer">Message</a>
            </div>
          </section>
        </aside>
      </div>

      {leaving && (
        <Modal title="Leave without sending?" onClose={() => setLeaving(null)} labelledBy="bs-leave-title">
          <p className="bs-muted" style={{ margin: 0 }}>Your answers stay saved on this device, so you can finish later.</p>
          <div className="bs-note-btns">
            <button type="button" className="bs-btn gold" onClick={() => setLeaving(null)}>Keep filling in</button>
            <button type="button" className="bs-btn" onClick={() => { const to = leaving; setLeaving(null); goTo(to); }}>Leave</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
