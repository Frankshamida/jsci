'use client';

// The member side of Dashboard > Events: "Browse Events" and "My Tickets".
//
// Everything here is presentation. The data (events, registrations, QR codes)
// and every action that changes something (register, pay, cancel, withdraw)
// still live in dashboard/page.js and arrive as props, so this file never
// talks to the API and the rules about who may register stay in one place.
//
// Admins keep their own management screens; page.js only mounts these for the
// member view (and for My Tickets, whoever opens it).

import { useEffect, useMemo, useRef, useState } from 'react';
import { evtDate, evtMs } from '@/lib/eventWhen';
import { QRPH_MARK } from '@/components/giving/PayMarks';
import './memberEvents.css';

const DAY = 86400000;

/* ------------------------------------------------------------------ */
/* Dates                                                               */
/* ------------------------------------------------------------------ */

const fmt = (d, o) => (d ? d.toLocaleDateString('en-US', o) : '');
const timeOf = (d) => (d ? d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '');
const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fromKey = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };

// The pieces of an event's "when" that every card here needs.
const whenOf = (evt) => {
  const start = evtDate(evt?.event_date);
  if (!start) return null;
  const end = evtDate(evt?.end_date) || start;
  const multi = start.toDateString() !== end.toDateString();
  const sameMonth = start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear();
  const span = !multi
    ? fmt(start, { weekday: 'short', month: 'short', day: 'numeric' })
    : sameMonth
      ? `${fmt(start, { month: 'short', day: 'numeric' })} – ${end.getDate()}`
      : `${fmt(start, { month: 'short', day: 'numeric' })} – ${fmt(end, { month: 'short', day: 'numeric' })}`;
  return {
    start,
    end,
    multi,
    span,
    time: timeOf(start),
    long: multi
      ? `${fmt(start, { weekday: 'short', month: 'long', day: 'numeric' })} – ${fmt(end, { weekday: 'short', month: 'long', day: 'numeric' })}`
      : fmt(start, { weekday: 'long', month: 'long', day: 'numeric' }),
    dow: fmt(start, { weekday: 'short' }),
    day: start.getDate(),
    mon: fmt(start, { month: 'short' }),
    year: start.getFullYear(),
  };
};

const untilLabel = (w, now) => {
  if (!w) return '';
  if (now >= w.start.getTime()) return now <= w.end.getTime() + DAY ? 'Happening now' : 'Ended';
  const n = Math.round((midnight(w.start) - midnight(new Date(now))) / DAY);
  if (n <= 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  return `In ${n} days`;
};

const placeOf = (evt) => [evt?.location, evt?.loc_city].filter(Boolean).join(', ');
const mapsHref = (evt) => (evt?.latitude && evt?.longitude
  ? `https://www.google.com/maps/dir/?api=1&destination=${evt.latitude},${evt.longitude}`
  : '');
const initials = (name) => {
  const w = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!w.length) return '?';
  return (w[0][0] + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase();
};

// Ticks every 30 seconds, which is all a countdown in minutes needs.
function useNow(ms = 30000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

/* ------------------------------------------------------------------ */
/* Dropdown: a button and its list, with the keyboard behaving         */
/* ------------------------------------------------------------------ */

function Dropdown({ icon, label, items, value, onChange, menu = false, align = 'left', up = false, small = false, ariaLabel, active = false }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef(null);
  const btn = useRef(null);
  const list = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (wrap.current && !wrap.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', away);
    document.addEventListener('touchstart', away, { passive: true });
    const opts = list.current ? [...list.current.querySelectorAll('[data-opt]')] : [];
    (opts.find((o) => o.getAttribute('aria-selected') === 'true') || opts[0])?.focus();
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('touchstart', away);
    };
  }, [open]);

  const onKey = (e) => {
    const opts = list.current ? [...list.current.querySelectorAll('[data-opt]')] : [];
    if (!opts.length) return;
    const i = opts.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); opts[(i + 1) % opts.length].focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); opts[(i - 1 + opts.length) % opts.length].focus(); }
    else if (e.key === 'Home') { e.preventDefault(); opts[0].focus(); }
    else if (e.key === 'End') { e.preventDefault(); opts[opts.length - 1].focus(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false); btn.current?.focus(); }
    else if (e.key === 'Tab') setOpen(false);
  };
  const pick = (v) => { setOpen(false); btn.current?.focus(); onChange(v); };

  return (
    <div className={`mev-dd${align === 'right' ? ' r' : align === 'center' ? ' c' : ''}${up ? ' up' : ''}`} ref={wrap}>
      <button
        ref={btn}
        type="button"
        className={`mev-ddb${small ? ' mev-sm' : ''}${active ? ' on' : ''}`}
        aria-haspopup={menu ? 'menu' : 'listbox'}
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => { if (e.key === 'ArrowDown' && !open) { e.preventDefault(); setOpen(true); } }}
      >
        {icon && <i className={`fas ${icon}`} aria-hidden="true"></i>}
        {label && <span>{label}</span>}
        {!menu && <i className="fas fa-chevron-down mev-chev" aria-hidden="true"></i>}
      </button>
      {open && (
        <div ref={list} className="mev-ddm" role={menu ? 'menu' : 'listbox'} onKeyDown={onKey}>
          {items.map((it) => (
            <button
              key={it.value}
              type="button"
              data-opt=""
              tabIndex={-1}
              role={menu ? 'menuitem' : 'option'}
              aria-selected={menu ? undefined : it.value === value}
              className={`mev-ddo${it.danger ? ' danger' : ''}`}
              onClick={() => pick(it.value)}
            >
              {it.icon && <i className={`fas ${it.icon}`} aria-hidden="true"></i>}
              <span>{it.label}</span>
              {it.count != null && <small>{it.count}</small>}
              {!menu && it.value === value && <i className="fas fa-check mev-tick" aria-hidden="true"></i>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Header + tabs                                                       */
/* ------------------------------------------------------------------ */

export function EventsHeader({ tab, onTab, ticketCount = 0, payDue = 0 }) {
  return (
    <div className="mev">
      <header className="mev-head">
        <div>
          <h1>Events</h1>
          <p>Find a gathering to join, and keep your tickets in one place.</p>
        </div>
        <nav className="mev-tabs" aria-label="Events sections">
          <button type="button" aria-current={tab === 'all' ? 'page' : undefined} onClick={() => onTab('all')}>
            <i className="fas fa-calendar" aria-hidden="true"></i>Browse Events
          </button>
          <button type="button" aria-current={tab === 'mine' ? 'page' : undefined} onClick={() => onTab('mine')}>
            <i className="fas fa-ticket" aria-hidden="true"></i>My Tickets
            {ticketCount > 0 && <span className="mev-cnt">{ticketCount}</span>}
            {payDue > 0 && (
              <span className="mev-cnt warn" title="Payment now required">
                <i className="fas fa-bell" aria-hidden="true"></i>{payDue}
                <span className="mev-sr"> need payment</span>
              </span>
            )}
          </button>
        </nav>
      </header>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Browse Events                                                       */
/* ------------------------------------------------------------------ */

export function EventsBrowse({
  events = [],
  statusOf,
  myRegIds,
  myRegistrations = [],
  userId,
  userRole,
  isVerified,
  regQrCodes = {},
  myRegConfirmed,
  myRegChip,
  provinceOf,
  feeLabel,
  onDetails,
  onRegister,
  onOpenTickets,
}) {
  const now = useNow();
  const [q, setQ] = useState('');
  const [prov, setProv] = useState('all');
  const [price, setPrice] = useState('any');
  const [day, setDay] = useState(null);
  const [pastOpen, setPastOpen] = useState(false);
  const searchRef = useRef(null);
  const stripRef = useRef(null);

  const isPast = (evt) => statusOf(evt).cls === 'completed';
  const registered = (evt) => !!myRegIds?.has(evt.id);
  const canJoin = (evt) => !isPast(evt)
    && evt.registration_required !== false
    && evt.is_published !== false
    && (!evt.allowed_roles || evt.allowed_roles.length === 0 || evt.allowed_roles.includes(userRole));
  const priceOf = (evt) => (evt.has_fee ? feeLabel(evt) : 'Free');

  const upcoming = useMemo(() => events
    .filter((evt) => statusOf(evt).cls !== 'completed' && evtDate(evt.event_date))
    .sort((a, b) => evtMs(a.event_date) - evtMs(b.event_date)),
  // eslint-disable-next-line react-hooks/exhaustive-deps -- statusOf is recreated by the parent every render
  [events]);
  const past = useMemo(() => events
    .filter((evt) => statusOf(evt).cls === 'completed')
    .sort((a, b) => (evtMs(b.event_date) || 0) - (evtMs(a.event_date) || 0)),
  // eslint-disable-next-line react-hooks/exhaustive-deps -- as above
  [events]);
  const featured = upcoming[0] || null;
  const fw = featured ? whenOf(featured) : null;

  // The calendar opens on the month of the next event.
  const [cal, setCal] = useState(() => {
    const d = fw?.start || new Date();
    return { y: d.getFullYear(), m: d.getMonth() };
  });

  const eventDays = useMemo(() => {
    const set = new Set();
    upcoming.forEach((evt) => {
      const w = whenOf(evt);
      if (!w) return;
      for (let d = midnight(w.start); d <= w.end && set.size < 2000; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) set.add(dayKey(d));
    });
    return set;
  }, [upcoming]);

  const provinces = useMemo(() => {
    const counts = new Map();
    upcoming.forEach((evt) => { const p = provinceOf(evt); if (p) counts.set(p, (counts.get(p) || 0) + 1); });
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  // eslint-disable-next-line react-hooks/exhaustive-deps -- provinceOf is a pure helper from the parent
  }, [upcoming]);

  const ql = q.trim().toLowerCase();
  const searching = !!ql || prov !== 'all' || price !== 'any';
  const shown = upcoming.filter((evt) => {
    if (ql && ![evt.title, evt.description, evt.location, evt.loc_city, evt.loc_province, evt.loc_barangay, provinceOf(evt)]
      .some((v) => String(v || '').toLowerCase().includes(ql))) return false;
    if (prov !== 'all' && provinceOf(evt) !== prov) return false;
    if (price === 'free' && evt.has_fee) return false;
    if (price === 'paid' && !evt.has_fee) return false;
    if (day) {
      const w = whenOf(evt);
      const d = fromKey(day);
      if (!w || d < midnight(w.start) || d > w.end) return false;
    }
    return true;
  });
  const filtered = searching || !!day;
  const clearAll = () => { setQ(''); setProv('all'); setPrice('any'); setDay(null); };

  // "/" jumps to the search box - only while this screen is the one showing.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      const el = searchRef.current;
      if (!el || el.offsetParent === null) return;
      const t = e.target;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      e.preventDefault();
      el.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  // The phone date strip starts scrolled to the chosen day, or the first day
  // with something on. It may mount hidden, so it waits until it has a width.
  useEffect(() => {
    const sc = stripRef.current;
    if (!sc) return undefined;
    const place = () => {
      if (!sc.clientWidth) return false;
      const target = sc.querySelector('.mev-sd[aria-pressed="true"]:not(.all)') || sc.querySelector('.mev-sd.has');
      if (target) sc.scrollLeft = target.offsetLeft - 70;
      return true;
    };
    if (place()) return undefined;
    const ro = new ResizeObserver(() => { if (place()) ro.disconnect(); });
    ro.observe(sc);
    return () => ro.disconnect();
  }, [cal.y, cal.m, day]);

  const monthDays = useMemo(() => {
    const n = new Date(cal.y, cal.m + 1, 0).getDate();
    const todayK = dayKey(new Date(now));
    return Array.from({ length: n }, (_, i) => {
      const d = new Date(cal.y, cal.m, i + 1);
      const k = dayKey(d);
      return { d, k, n: i + 1, has: eventDays.has(k), today: k === todayK };
    });
  }, [cal.y, cal.m, eventDays, now]);
  const monthName = fmt(new Date(cal.y, cal.m, 1), { month: 'long', year: 'numeric' });
  const stepMonth = (dir) => setCal((c) => { const d = new Date(c.y, c.m + dir, 1); return { y: d.getFullYear(), m: d.getMonth() }; });
  const pickDay = (k) => setDay((cur) => (cur === k ? null : k));
  const dayLabel = (c) => `${fmt(c.d, { weekday: 'long', month: 'long', day: 'numeric' })}${c.has ? ', has events' : ''}`;

  // Your next ticket, for the card beside the calendar.
  const nextTicket = useMemo(() => {
    const mine = myRegistrations.filter((r) => String(r.user_id || '') === String(userId || '')
      && r.status !== 'cancelled'
      && r.event
      && (evtMs(r.event.end_date) ?? evtMs(r.event.event_date) ?? 0) >= Date.now());
    mine.sort((a, b) => (evtMs(a.event.event_date) || 0) - (evtMs(b.event.event_date) || 0));
    return mine[0] || null;
  }, [myRegistrations, userId]);

  // Countdown to the featured event.
  let cd = null;
  if (fw && now < fw.start.getTime()) {
    let ms = fw.start.getTime() - now;
    const d = Math.floor(ms / DAY); ms -= d * DAY;
    const h = Math.floor(ms / 3600000); ms -= h * 3600000;
    cd = { d, h, m: Math.floor(ms / 60000) };
  }

  const lockText = (evt) => {
    if (evt.registration_required === false) return 'No registration needed';
    if (evt.allowed_roles?.length && !evt.allowed_roles.includes(userRole)) return `${evt.allowed_roles.join(', ')} only`;
    return 'Registration closed';
  };

  const primaryAction = (evt, size = '') => {
    if (registered(evt)) {
      return (
        <button type="button" className={`mev-btn p ${size}`} onClick={onOpenTickets}>
          <i className="fas fa-ticket" aria-hidden="true"></i>View ticket
        </button>
      );
    }
    if (canJoin(evt)) {
      return (
        <button type="button" className={`mev-btn p ${size}`} onClick={() => onRegister(evt)}>
          <i className="fas fa-user-plus" aria-hidden="true"></i>Register
        </button>
      );
    }
    return <span className="mev-lock"><i className="fas fa-lock" aria-hidden="true"></i>{lockText(evt)}</span>;
  };

  const activeChips = [];
  if (ql) activeChips.push(['q', `“${q.trim()}”`, () => setQ('')]);
  if (prov !== 'all') activeChips.push(['prov', prov, () => setProv('all')]);
  if (price !== 'any') activeChips.push(['price', price === 'free' ? 'Free' : 'Paid', () => setPrice('any')]);
  if (day) activeChips.push(['day', fmt(fromKey(day), { weekday: 'short', month: 'short', day: 'numeric' }), () => setDay(null)]);

  const attended = (evt) => myRegistrations.some((r) => r.event_id === evt.id && r.attended && String(r.user_id || '') === String(userId || ''));

  const nt = nextTicket;
  const ntw = nt ? whenOf(nt.event) : null;
  const ntQr = nt && myRegConfirmed(nt) ? regQrCodes[nt.id] : null;

  return (
    <div className="mev">
      <div className="mev-cq">
        {/* ---- One bar: search, province, price ---- */}
        <div className="mev-bar" role="search">
          <div className="mev-sbox">
            <i className="fas fa-magnifying-glass" aria-hidden="true"></i>
            <label htmlFor="mev-search" className="mev-sr">Search events</label>
            {/* Named, and autofill off: a browser offers a saved email to an
                unnamed box, and the address book would cover the list. */}
            <input
              ref={searchRef}
              id="mev-search"
              type="search"
              name="event-search"
              autoComplete="off"
              data-lpignore="true"
              data-form-type="other"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search events, venues or cities"
            />
            {q && (
              <button type="button" className="mev-x" aria-label="Clear search" onClick={() => { setQ(''); searchRef.current?.focus(); }}>
                <i className="fas fa-xmark" aria-hidden="true"></i>
              </button>
            )}
            <span className="mev-kbd" aria-hidden="true">/</span>
          </div>
          <span className="mev-vr a"></span>
          <Dropdown
            icon="fa-location-dot"
            label={prov === 'all' ? 'All provinces' : prov}
            value={prov}
            onChange={setProv}
            active={prov !== 'all'}
            items={[{ value: 'all', label: 'All provinces', count: upcoming.length }, ...provinces.map(([p, n]) => ({ value: p, label: p, count: n }))]}
          />
          <span className="mev-vr"></span>
          <Dropdown
            icon="fa-peso-sign"
            label={price === 'any' ? 'Any price' : price === 'free' ? 'Free' : 'Paid'}
            value={price}
            onChange={setPrice}
            active={price !== 'any'}
            align="right"
            items={[
              { value: 'any', label: 'Any price', count: upcoming.length },
              { value: 'free', label: 'Free', count: upcoming.filter((e) => !e.has_fee).length },
              { value: 'paid', label: 'Paid', count: upcoming.filter((e) => e.has_fee).length },
            ]}
          />
        </div>

        {/* ---- Next up ---- */}
        {featured && !searching && (
          <article className="mev-hero" aria-labelledby="mev-hero-t">
            <div className="mev-hpic">
              {featured.image_url
                ? <img src={featured.image_url} alt={featured.title} />
                : <div className="mev-fb big"><img src="/assets/LOGO.png" alt="" /></div>}
            </div>
            <div className="mev-hb">
              <div className="mev-pills">
                <span className="mev-pill gold">{now >= fw.start.getTime() ? 'Happening now' : 'Next up'}</span>
                {registered(featured)
                  ? <span className="mev-pill ok"><i className="fas fa-check" aria-hidden="true"></i>You&apos;re registered</span>
                  : <span className="mev-pill">{priceOf(featured)}</span>}
              </div>
              <div>
                <h2 id="mev-hero-t">{featured.title}</h2>
                {featured.description && <p className="mev-desc">{featured.description}</p>}
              </div>
              <div className="mev-hf">
                <div><small>Date</small><b>{fw.span}</b></div>
                <div><small>Time</small><b>{fw.time}</b></div>
                <div><small>Where</small><b>{placeOf(featured) || 'To be announced'}</b></div>
              </div>
              {cd && (
                <div className="mev-cdn" role="timer" aria-label="Time until the event">
                  <div><b>{cd.d}</b><small>{cd.d === 1 ? 'day' : 'days'}</small></div>
                  <div><b>{String(cd.h).padStart(2, '0')}</b><small>hours</small></div>
                  <div><b>{String(cd.m).padStart(2, '0')}</b><small>minutes</small></div>
                </div>
              )}
              <div className="mev-acts">
                {primaryAction(featured)}
                <button type="button" className="mev-btn" onClick={() => onDetails(featured)}>Details</button>
                {mapsHref(featured) && (
                  <a className="mev-btn" href={mapsHref(featured)} target="_blank" rel="noreferrer">
                    <i className="fas fa-diamond-turn-right" aria-hidden="true"></i>Directions
                  </a>
                )}
              </div>
            </div>
          </article>
        )}

        {/* ---- Phone / narrow: a strip of days instead of the calendar ---- */}
        {upcoming.length > 0 && (
          <div className="mev-strip">
            <div className="mev-sh">
              <b>{monthName}</b>
              <div>
                <button type="button" className="mev-icon" aria-label="Previous month" onClick={() => stepMonth(-1)}><i className="fas fa-chevron-left" aria-hidden="true"></i></button>
                <button type="button" className="mev-icon" aria-label="Next month" onClick={() => stepMonth(1)}><i className="fas fa-chevron-right" aria-hidden="true"></i></button>
              </div>
            </div>
            <div className="mev-sc" ref={stripRef}>
              <button type="button" className="mev-sd all" aria-pressed={!day} onClick={() => setDay(null)}>All dates</button>
              {monthDays.map((c) => (
                <button key={c.k} type="button" className={`mev-sd${c.has ? ' has' : ''}`} aria-pressed={day === c.k} aria-label={dayLabel(c)} onClick={() => pickDay(c.k)}>
                  <small>{fmt(c.d, { weekday: 'short' })}</small><b>{c.n}</b>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="mev-cols">
          <div>
            <div className="mev-lh">
              <h2>{filtered ? 'Results' : 'Upcoming events'}</h2>
              <span>{filtered ? `${shown.length} of ${upcoming.length} events` : `${upcoming.length} ${upcoming.length === 1 ? 'event' : 'events'}`}</span>
            </div>
            {activeChips.length > 0 && (
              <div className="mev-active">
                {activeChips.map(([k, label, off]) => (
                  <button key={k} type="button" className="mev-fchip" onClick={off} aria-label={`Remove filter ${label}`}>
                    {label}<i className="fas fa-xmark" aria-hidden="true"></i>
                  </button>
                ))}
                {activeChips.length > 1 && <button type="button" className="mev-txt" onClick={clearAll}>Clear all</button>}
              </div>
            )}

            {shown.length > 0 ? (
              <div className="mev-ags">
                {shown.map((evt) => {
                  const w = whenOf(evt);
                  return (
                    <article key={evt.id} className="mev-ag">
                      <div className="mev-agd" aria-hidden="true"><div><small>{w.dow}</small><b>{w.day}</b><small>{w.mon}</small></div></div>
                      <div className="mev-agc">
                        <button type="button" className="mev-agi" onClick={() => onDetails(evt)} aria-label={`Details for ${evt.title}`}>
                          {evt.image_url
                            ? <img src={evt.image_url} alt="" loading="lazy" />
                            : <span className="mev-fb"><img src="/assets/LOGO.png" alt="" />Photo coming soon</span>}
                          <span className="mev-price">{priceOf(evt)}</span>
                        </button>
                        <div className="mev-agb">
                          <div className="mev-pills">
                            {registered(evt) && <span className="mev-pill ok"><i className="fas fa-check" aria-hidden="true"></i>You&apos;re registered</span>}
                            <span className="mev-pill">{untilLabel(w, now)}</span>
                          </div>
                          <h3>{evt.title}</h3>
                          <p className="mev-meta"><i className="far fa-clock" aria-hidden="true"></i>{w.long} · {w.time}</p>
                          {placeOf(evt) && <p className="mev-meta"><i className="fas fa-location-dot" aria-hidden="true"></i>{placeOf(evt)}</p>}
                          <div className="mev-acts">
                            {primaryAction(evt, 'mev-sm')}
                            {/* Holding a slot already: the one door left is
                                booking a group, and only for a verified account. */}
                            {registered(evt) && canJoin(evt) && isVerified && (
                              <button type="button" className="mev-btn mev-sm mev-sq" onClick={() => onRegister(evt)} aria-label="Register a group" title="Register a group">
                                <i className="fas fa-user-group" aria-hidden="true"></i>
                              </button>
                            )}
                            <button type="button" className="mev-btn mev-sm" onClick={() => onDetails(evt)}>Details</button>
                            {mapsHref(evt) && (
                              <a className="mev-btn mev-sm mev-sq" href={mapsHref(evt)} target="_blank" rel="noreferrer" aria-label="Directions" title="Directions">
                                <i className="fas fa-diamond-turn-right" aria-hidden="true"></i>
                              </a>
                            )}
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="mev-empty">
                <span className="mev-ib"><i className="fas fa-calendar-xmark" aria-hidden="true"></i></span>
                <h3>
                  {!filtered ? 'No upcoming events right now'
                    : ql ? `No events match “${q.trim()}”`
                      : day && !searching ? `Nothing on ${fmt(fromKey(day), { weekday: 'long', month: 'long', day: 'numeric' })}`
                        : 'No events match these filters'}
                </h3>
                <p>{filtered ? 'Try another word or date, or clear your filters to see every event.' : 'New events will show up here as soon as they are announced.'}</p>
                {filtered && <button type="button" className="mev-btn p" onClick={clearAll}>Clear filters</button>}
              </div>
            )}

            {past.length > 0 && (
              <>
                <button type="button" className="mev-fold" aria-expanded={pastOpen} onClick={() => setPastOpen((o) => !o)}>
                  <i className="fas fa-clock-rotate-left" aria-hidden="true"></i>
                  <span>Past events</span>
                  <small>{pastOpen ? 'Hide' : `${past.length} ${past.length === 1 ? 'event' : 'events'}`}</small>
                  <i className={`fas fa-chevron-${pastOpen ? 'up' : 'down'}`} aria-hidden="true"></i>
                </button>
                {pastOpen && (
                  <ul className="mev-plist">
                    {past.map((evt) => {
                      const w = whenOf(evt);
                      return (
                        <li key={evt.id}>
                          <div className="mev-th">
                            {evt.image_url ? <img src={evt.image_url} alt="" loading="lazy" /> : <><b>{w?.mon}</b><span>{w?.day}</span></>}
                          </div>
                          <div className="mev-pinfo">
                            <b>{evt.title}</b>
                            <span>{[w ? `${w.span}, ${w.year}` : '', placeOf(evt), priceOf(evt)].filter(Boolean).join(' · ')}</span>
                          </div>
                          {attended(evt) ? <span className="mev-pill ok">You attended</span> : <span className="mev-pill">Ended</span>}
                          <button type="button" className="mev-txt" onClick={() => onDetails(evt)}>Details</button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </>
            )}
          </div>

          {/* ---- Beside the list: the month, and your next ticket ---- */}
          <aside className="mev-rail" aria-label="Calendar and your next ticket">
            <div className="mev-panel">
              <div className="mev-calh">
                <button type="button" className="mev-icon" aria-label="Previous month" onClick={() => stepMonth(-1)}><i className="fas fa-chevron-left" aria-hidden="true"></i></button>
                <b>{monthName}</b>
                <button type="button" className="mev-icon" aria-label="Next month" onClick={() => stepMonth(1)}><i className="fas fa-chevron-right" aria-hidden="true"></i></button>
              </div>
              <div className="mev-calg">
                {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((x, i) => <i key={`w${i}`} aria-hidden="true">{x}</i>)}
                {Array.from({ length: new Date(cal.y, cal.m, 1).getDay() }, (_, i) => <span key={`b${i}`}></span>)}
                {monthDays.map((c) => (
                  <button key={c.k} type="button" className={`mev-cd${c.has ? ' has' : ''}${c.today ? ' today' : ''}`} aria-pressed={day === c.k} aria-label={dayLabel(c)} onClick={() => pickDay(c.k)}>{c.n}</button>
                ))}
              </div>
              <div className="mev-calf">
                {day
                  ? <><span>{fmt(fromKey(day), { weekday: 'short', month: 'short', day: 'numeric' })}</span><button type="button" className="mev-txt" onClick={() => setDay(null)}>All dates</button></>
                  : <span><i className="mev-dot"></i>Days with events</span>}
              </div>
            </div>
            {nt && (
              <div className="mev-panel">
                <div className="mev-rth"><b>Your next ticket</b><button type="button" className="mev-txt" onClick={onOpenTickets}>All tickets</button></div>
                <div className="mev-rtb">
                  <div className="mev-qrs">
                    {ntQr ? <img src={ntQr} alt="" /> : <i className="fas fa-lock" aria-hidden="true"></i>}
                  </div>
                  <div>
                    <b>{nt.event.title}</b>
                    <span>{ntw ? `${ntw.span} · ${ntw.time}` : ''}</span>
                    {!ntQr && <span className="mev-warn">{myRegChip(nt).label}</span>}
                  </div>
                </div>
                <button type="button" className="mev-btn p mev-sm mev-wide" onClick={onOpenTickets}>Open ticket</button>
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* My Tickets                                                          */
/* ------------------------------------------------------------------ */

export function EventsTickets({
  cards = [],
  events = [],
  userId,
  userName,
  regQrCodes = {},
  myRegChip,
  myRegConfirmed,
  myRegNeedsPayment,
  formatPersonName,
  formatDateTime,
  formatEventDateTime,
  onPay,
  // Pay by card (Stripe) - offered on a booking still waiting for payment when
  // its event takes card. canPayCard(r) says when; onPayCard(r, event) opens it.
  canPayCard = () => false,
  onPayCard,
  // GCash, Maya or QR Ph through HitPay - the same, when the event takes it.
  canPayWallet = () => false,
  onPayWallet,
  onCancel,
  onWithdraw,
  onDetails,
  onBrowse,
}) {
  const now = useNow();
  const [view, setView] = useState('upcoming');
  const [who, setWho] = useState({});           // booking key -> row id whose QR is showing
  const [peopleOpen, setPeopleOpen] = useState({});
  const [big, setBig] = useState(null);          // { title, when, name, src }
  const lastFocus = useRef(null);
  const closeRef = useRef(null);

  // The full event row when this member can see it (the details window needs
  // it); the copy joined onto the registration otherwise.
  const listed = (r) => events.find((e) => e.id === r.event_id) || null;
  const fullEvent = (r) => listed(r) || r.event || {};
  const isMe = (r) => !!userId && String(r.user_id || '') === String(userId);
  const name = (n) => formatPersonName(n) || '—';

  // One ticket per booking: a single slot, or a group with everyone on it.
  const tickets = useMemo(() => cards.map((card) => {
    const rows = card.kind === 'group' ? card.rows : [card.reg];
    const ev = rows[0].event || {};
    const w = whenOf(ev);
    const endMs = evtMs(ev.end_date) ?? evtMs(ev.event_date);
    return { key: card.key, group: card.kind === 'group', rows, ev, w, done: !!endMs && endMs < Date.now() };
  }), [cards]);
  const upcoming = tickets.filter((t) => !t.done).sort((a, b) => (a.w?.start || 0) - (b.w?.start || 0));
  const past = tickets.filter((t) => t.done).sort((a, b) => (b.w?.start || 0) - (a.w?.start || 0));
  const list = view === 'upcoming' ? upcoming : past;

  const openBig = (t, r) => {
    lastFocus.current = document.activeElement;
    setBig({
      title: t.ev.title,
      when: t.w ? `${t.w.span} · ${t.w.time}` : '',
      name: name(r.attendee_name),
      src: regQrCodes[r.id],
    });
  };
  const closeBig = () => { setBig(null); lastFocus.current?.focus?.(); };
  useEffect(() => {
    if (!big) return undefined;
    closeRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') closeBig(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- closeBig only reads refs and setters
  }, [big]);

  const chipCls = (cls) => (cls === 'ok' ? 'ok' : cls === 'warn' ? 'warn' : 'info');

  // What the stub says for one person: their QR, or why it is not there yet.
  const stubFor = (t, r) => {
    const confirmed = myRegConfirmed(r);
    if (r.attended) {
      return (
        <div className="mev-stamp ok">
          <i className="fas fa-check" aria-hidden="true"></i>Checked in
          {r.attended_at && <small>{formatDateTime(r.attended_at)}</small>}
        </div>
      );
    }
    if (t.done) {
      return confirmed
        ? <div className="mev-stamp gray">Not attended<small>No check-in was recorded</small></div>
        : <div className="mev-stamp gray">Ended</div>;
    }
    if (myRegNeedsPayment(r)) {
      return (
        <div className="mev-locked">
          <i className="fas fa-wallet" aria-hidden="true"></i>
          <span>Pay to unlock the QR code</span>
          <button type="button" className="mev-btn p mev-sm" onClick={() => onPay(r, fullEvent(r))}>Pay now</button>
        </div>
      );
    }
    if (confirmed && regQrCodes[r.id]) {
      return (
        <>
          <button type="button" className="mev-qrb" onClick={() => openBig(t, r)} aria-label={`Enlarge QR code for ${name(r.attendee_name)}`}>
            <img src={regQrCodes[r.id]} alt="" />
          </button>
          <span className="mev-tno">{name(r.attendee_name)}</span>
          <span className="mev-whol">Tap the code to make it bigger</span>
        </>
      );
    }
    return (
      <div className="mev-locked">
        <i className="fas fa-lock" aria-hidden="true"></i>
        <span>{r.status === 'pending_cash'
          ? 'Pay at the registration desk on the day. Your QR unlocks the moment the money is received.'
          : r.status === 'pending_payment'
            ? 'Complete payment to unlock your QR code.'
            : 'Your QR code unlocks once your registration is confirmed.'}</span>
        {onPayWallet && canPayWallet(r) && (
          <button type="button" className="mev-btn p mev-sm" onClick={() => onPayWallet(r, fullEvent(r))}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <span className="mev-qrph" aria-hidden="true"><img src={QRPH_MARK} alt="" /></span> GCash · Maya · QR Ph
          </button>
        )}
        {onPayCard && canPayCard(r) && (
          <button type="button" className="mev-btn p mev-sm" onClick={() => onPayCard(r, fullEvent(r))}>
            <i className="fas fa-credit-card" aria-hidden="true"></i> Pay by card
          </button>
        )}
      </div>
    );
  };

  // A cancellation in progress, or one an admin turned down.
  const cancelNote = (r) => {
    if (r.cancel_status === 'requested') {
      return (
        <div className="mev-note info">
          <i className="fas fa-hourglass-half" aria-hidden="true"></i>
          <div>
            <b>Cancellation requested</b>
            <span>An admin is processing your refund{r.refund_due_at ? ` by ${formatEventDateTime(r.refund_due_at)}` : ' within 2 working days'}. Your slot is released once that is settled.</span>
            <button type="button" className="mev-txt" onClick={() => onWithdraw(r)}>Withdraw request</button>
          </div>
        </div>
      );
    }
    if (r.cancel_status === 'declined') {
      return (
        <div className="mev-note bad">
          <i className="fas fa-circle-xmark" aria-hidden="true"></i>
          <div>
            <b>Cancellation declined</b>
            <span>{r.refund_note || 'An admin reviewed your request and kept this registration. Please talk to the church office.'}</span>
            <button type="button" className="mev-txt" onClick={() => onCancel(r)}>Ask again</button>
          </div>
        </div>
      );
    }
    return null;
  };

  const renderTicket = (t) => {
    const { ev, w, rows, group } = t;
    const lead = group ? null : rows[0];
    const unconfirmed = rows.filter((r) => !myRegConfirmed(r));
    const chip = group
      ? (unconfirmed.length === 0 ? { label: 'Confirmed', cls: 'ok' } : myRegChip(unconfirmed[0]))
      : myRegChip(lead);
    const shownRow = rows.find((r) => r.id === who[t.key]) || rows.find(isMe) || rows[0];
    const owed = rows.reduce((s, r) => s + (Number(r.amount) || 0), 0);
    const paid = rows.reduce((s, r) => s + (Number(r.amount_paid) || 0), 0);
    const priceText = group
      ? (owed > 0 ? `₱${owed}${paid > 0 && paid < owed ? ` (₱${paid} paid)` : ''}` : 'Free')
      : (ev.has_fee ? `₱${ev.registration_fee}${lead.payment_method ? ` · ${lead.payment_method}` : ''}` : 'Free');
    const rep = rows[0].representative || userName;
    const full = listed(rows[0]);
    const pOpen = peopleOpen[t.key] ?? true;
    const moreItems = [];
    if (full) moreItems.push({ value: 'details', label: 'Event details', icon: 'fa-circle-info' });
    if (!t.done && lead && !lead.cancel_status) moreItems.push({ value: 'cancel', label: 'Request cancellation', icon: 'fa-xmark', danger: true });

    return (
      <article key={t.key} className={`mev-tp${t.done ? ' past' : ''}`} aria-label={`${ev.title} ticket`}>
        <div className="mev-tpi">
          {ev.image_url ? <img src={ev.image_url} alt="" loading="lazy" /> : <span className="mev-fb"><img src="/assets/LOGO.png" alt="" /></span>}
          {!t.done && <span className={`mev-pill glass ${chipCls(chip.cls)}`}>{chip.cls === 'ok' && <i className="fas fa-check" aria-hidden="true"></i>}{chip.label}</span>}
        </div>
        <div className="mev-tpb">
          <div className="mev-pills">
            {!t.done && <span className="mev-pill gold">{untilLabel(w, now)}</span>}
            {t.done && rows.some((r) => r.attended) && <span className="mev-pill ok"><i className="fas fa-check" aria-hidden="true"></i>You attended</span>}
            <span className="mev-pill">{group ? `Group booking · ${rows.length} ${rows.length === 1 ? 'person' : 'people'}` : 'Just you'}</span>
          </div>
          <h3>{ev.title}</h3>
          <dl className="mev-tpg">
            <div><dt>Date</dt><dd>{w ? (t.done ? `${w.span}, ${w.year}` : w.span) : 'To be announced'}</dd></div>
            <div><dt>Time</dt><dd>{w ? w.time : '—'}</dd></div>
            <div><dt>{group ? 'Total' : 'Price'}</dt><dd>{priceText}</dd></div>
            <div className="w"><dt>Place</dt><dd>{placeOf(ev) || 'To be announced'}</dd></div>
            <div><dt>{group ? 'Booked by' : 'Ticket holder'}</dt><dd>{group ? name(rep) : name(lead.attendee_name)}</dd></div>
          </dl>

          {lead && myRegNeedsPayment(lead) && !t.done && (
            <div className="mev-note warn">
              <i className="fas fa-triangle-exclamation" aria-hidden="true"></i>
              <div><span>This event now needs a payment of <b>₱{ev.registration_fee}</b> to keep your spot.</span></div>
            </div>
          )}
          {lead && cancelNote(lead)}

          {group && (
            <div className="mev-grp">
              <button type="button" className="mev-txt" aria-expanded={pOpen} onClick={() => setPeopleOpen((m) => ({ ...m, [t.key]: !pOpen }))}>
                <span className="mev-avs" aria-hidden="true">{rows.slice(0, 4).map((r) => <span key={r.id}>{initials(name(r.attendee_name))}</span>)}</span>
                {pOpen ? 'Hide people on this booking' : `See all ${rows.length} people on this booking`}
                <i className={`fas fa-chevron-${pOpen ? 'up' : 'down'}`} aria-hidden="true"></i>
              </button>
              {pOpen && (
                <ul className="mev-people">
                  {rows.map((r) => {
                    const rc = myRegChip(r);
                    const extras = Array.isArray(r.addons) ? r.addons : [];
                    return (
                      <li key={r.id} className={r.status === 'cancelled' ? 'off' : ''}>
                        <span className="mev-ini">{initials(name(r.attendee_name))}</span>
                        <span className="mev-nm">
                          <b>{name(r.attendee_name)}{isMe(r) && <em>You</em>}</b>
                          {(() => {
                            const bits = [
                              Number(r.amount) > 0 ? `₱${Number(r.amount)}` : '',
                              extras.map((x) => x.question).join(', '),
                              r.attended ? 'Checked in' : '',
                              r.cancel_status === 'requested' ? 'Cancellation requested' : '',
                            ].filter(Boolean);
                            return bits.length > 0 && <small>{bits.join(' · ')}</small>;
                          })()}
                        </span>
                        <span className={`mev-s ${chipCls(rc.cls)}`}>{rc.label}</span>
                        {!t.done && (
                          <span className="mev-pact">
                            {myRegNeedsPayment(r) && <button type="button" className="mev-mini p" onClick={() => onPay(r, fullEvent(r))}>Pay now</button>}
                            {onPayWallet && canPayWallet(r) && <button type="button" className="mev-mini p" onClick={() => onPayWallet(r, fullEvent(r))}>GCash · Maya</button>}
                            {onPayCard && canPayCard(r) && <button type="button" className="mev-mini p" onClick={() => onPayCard(r, fullEvent(r))}>Pay by card</button>}
                            {myRegConfirmed(r) && regQrCodes[r.id] && (
                              <button type="button" className="mev-mini" onClick={() => { setWho((m) => ({ ...m, [t.key]: r.id })); openBig(t, r); }} aria-label={`Show QR code for ${name(r.attendee_name)}`}>QR</button>
                            )}
                            {r.cancel_status === 'requested'
                              ? <button type="button" className="mev-mini" onClick={() => onWithdraw(r)}>Withdraw</button>
                              : r.status !== 'cancelled' && <button type="button" className="mev-mini danger" onClick={() => onCancel(r)} aria-label={`Cancel ${name(r.attendee_name)}`}>Cancel</button>}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
              {!t.done && unconfirmed.length > 0 && (
                <p className="mev-small"><i className="fas fa-shield-halved" aria-hidden="true"></i> Each QR code unlocks once that person&apos;s registration is confirmed.</p>
              )}
            </div>
          )}

          <div className="mev-acts">
            {!t.done && mapsHref(ev) && (
              <a className="mev-btn mev-sm" href={mapsHref(ev)} target="_blank" rel="noreferrer"><i className="fas fa-diamond-turn-right" aria-hidden="true"></i>Directions</a>
            )}
            {full && <button type="button" className="mev-btn mev-sm" onClick={() => onDetails(full)}>Event details</button>}
            {moreItems.some((m) => m.value === 'cancel') && (
              <Dropdown
                menu
                small
                up
                align="right"
                icon="fa-ellipsis"
                ariaLabel="More actions"
                items={moreItems}
                onChange={(v) => { if (v === 'cancel') onCancel(lead); else onDetails(full); }}
              />
            )}
          </div>
        </div>
        <div className="mev-tpq">
          {group && !t.done && rows.length > 1 && (
            <>
              <span className="mev-whol">Showing the QR code for</span>
              <Dropdown
                small
                up
                align="center"
                label={`${name(shownRow.attendee_name)}${isMe(shownRow) ? ' (you)' : ''}`}
                value={shownRow.id}
                onChange={(v) => setWho((m) => ({ ...m, [t.key]: v }))}
                items={rows.map((r) => ({ value: r.id, label: `${name(r.attendee_name)}${isMe(r) ? ' (you)' : ''}` }))}
              />
            </>
          )}
          {stubFor(t, shownRow)}
        </div>
      </article>
    );
  };

  return (
    <div className="mev">
      <div className="mev-cq">
        {tickets.length === 0 ? (
          <div className="mev-empty">
            <span className="mev-ib"><i className="fas fa-ticket" aria-hidden="true"></i></span>
            <h3>No tickets yet</h3>
            <p>When you register for an event, your ticket and its check-in QR code will show up here.</p>
            <button type="button" className="mev-btn p" onClick={onBrowse}>Browse events<i className="fas fa-arrow-right" aria-hidden="true"></i></button>
          </div>
        ) : (
          <>
            <div className="mev-thead">
              <div>
                <h2>Your tickets</h2>
                <p>Show the QR code at the check-in desk on the day.</p>
              </div>
              <div className="mev-seg" role="group" aria-label="Which tickets">
                <button type="button" aria-pressed={view === 'upcoming'} onClick={() => setView('upcoming')}>Upcoming · {upcoming.length}</button>
                <button type="button" aria-pressed={view === 'past'} onClick={() => setView('past')}>Past · {past.length}</button>
              </div>
            </div>
            {list.length > 0 ? (
              <div className="mev-tps">{list.map(renderTicket)}</div>
            ) : (
              <div className="mev-empty">
                <span className="mev-ib"><i className="fas fa-ticket" aria-hidden="true"></i></span>
                <h3>{view === 'upcoming' ? 'No upcoming tickets' : 'No past tickets yet'}</h3>
                <p>{view === 'upcoming' ? 'Register for an event and your ticket will show up here.' : 'Events you have been to will show up here.'}</p>
                {view === 'upcoming' && <button type="button" className="mev-btn p" onClick={onBrowse}>Browse events</button>}
              </div>
            )}
          </>
        )}
      </div>

      {big && (
        <div className="mev-dlg" role="dialog" aria-modal="true" aria-labelledby="mev-pass-t" onClick={(e) => { if (e.target === e.currentTarget) closeBig(); }}>
          <div className="mev-pass">
            <div className="mev-pbar">
              Check-in pass
              <button ref={closeRef} type="button" className="mev-icon" aria-label="Close" onClick={closeBig}><i className="fas fa-xmark" aria-hidden="true"></i></button>
            </div>
            <h2 id="mev-pass-t">{big.title}</h2>
            {big.when && <p>{big.when}</p>}
            <div className="mev-qr"><img src={big.src} alt={`Check-in QR code for ${big.name}`} /></div>
            <b className="mev-pname">{big.name}</b>
            <p>Show this at the check-in desk. If it won&apos;t scan, turn your screen brightness up.</p>
            <button type="button" className="mev-btn p mev-wide" onClick={closeBig}>Done</button>
          </div>
        </div>
      )}
    </div>
  );
}
