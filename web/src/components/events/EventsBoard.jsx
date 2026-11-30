'use client';

// Dashboard > Events, for Admins: the list of every event.
//
//   - Next up: the nearest event, how full it is, when registration closes
//   - one row of status tabs with counts, one row of search and filters
//   - a table where every row keeps the same columns (Date · Event · Location ·
//     Registered · Fee · Status · Actions), or cards
//
// Everything an event can do still lives in the page's Manage menu
// (app/dashboard/page.js: eventActionMenu); the ⋯ button opens it. The main
// button is the usual next step: Continue a draft, open Registrations, or Edit.

import { useMemo, useState } from 'react';
import { evtDate, evtMs } from '@/lib/eventWhen';
import { eventFeeLabel, addonShortLabel } from '@/lib/eventPricing';
import './eventsBoard.css';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const shortDay = (d) => (d ? `${DAY[d.getDay()]}, ${MON[d.getMonth()]} ${d.getDate()}` : '');
const time = (d) => (d ? d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '');
const dayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

const TABS = [
  { key: 'all', label: 'All' },
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'open', label: 'Registration open' },
  { key: 'draft', label: 'Drafts' },
  { key: 'past', label: 'Completed' },
];

// Where registration stands, for the status column and the tabs.
function regState(evt, cls, now) {
  if (evt.registration_required === false || cls === 'draft' || cls === 'completed') return null;
  const opens = evtMs(evt.registration_start_date);
  const closes = evtMs(evt.registration_deadline);
  if (evt.max_participants && evt.slots_left === 0) return { key: 'full' };
  if (closes && now > closes) return { key: 'closed' };
  if (opens && now < opens) return { key: 'soon', at: evtDate(evt.registration_start_date) };
  return { key: 'open', until: closes ? evtDate(evt.registration_deadline) : null };
}

export default function EventsBoard({
  events = [], statusOf, provinceOf, completionOf, pendingByEvent = {},
  view = 'list', onView,
  statusFilter = 'all', onStatusFilter, provinceFilter = 'all', onProvinceFilter,
  dateFilter = 'all', onDateFilter, search = '', onSearch,
  canEdit = false, canOpenRegs = () => false,
  onCreate, onEdit, onFixTime, onOpenRegs, onShare, onMenu, menuOpenId = null,
  // The page's header already has Create Event; the toolbar repeats it only
  // where there is no header button to reach.
  createInToolbar = false,
}) {
  const [sort, setSort] = useState('soon');
  const [now] = useState(() => Date.now());
  const tab = statusFilter === 'ongoing' ? 'upcoming' : statusFilter;

  const rows = useMemo(() => events.map((evt) => {
    const st = statusOf(evt);
    return { evt, st, reg: regState(evt, st.cls, now), start: evtDate(evt.event_date), end: evtDate(evt.end_date || evt.event_date) };
  }), [events, statusOf, now]);

  const counts = useMemo(() => {
    const c = { all: rows.length, upcoming: 0, open: 0, draft: 0, past: 0 };
    rows.forEach((r) => {
      if (r.st.cls === 'upcoming' || r.st.cls === 'ongoing') c.upcoming += 1;
      if (r.reg?.key === 'open') c.open += 1;
      if (r.st.cls === 'draft') c.draft += 1;
      if (r.st.cls === 'completed') c.past += 1;
    });
    return c;
  }, [rows]);

  const provinces = useMemo(() => {
    const m = new Map();
    events.forEach((e) => { const p = provinceOf(e); if (p) m.set(p, (m.get(p) || 0) + 1); });
    return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [events, provinceOf]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    const today = dayStart(new Date());
    const win = dateFilter === 'week' ? [today, new Date(today.getTime() + 7 * 864e5)]
      : dateFilter === 'month' ? [new Date(today.getFullYear(), today.getMonth(), 1), new Date(today.getFullYear(), today.getMonth() + 1, 1)]
        : dateFilter === 'nextmonth' ? [new Date(today.getFullYear(), today.getMonth() + 1, 1), new Date(today.getFullYear(), today.getMonth() + 2, 1)] : null;
    const list = rows.filter((r) => {
      const c = r.st.cls;
      if (tab === 'upcoming' && !(c === 'upcoming' || c === 'ongoing')) return false;
      if (tab === 'open' && r.reg?.key !== 'open') return false;
      if (tab === 'draft' && c !== 'draft') return false;
      if (tab === 'past' && c !== 'completed') return false;
      if (provinceFilter !== 'all' && provinceOf(r.evt) !== provinceFilter) return false;
      if (win && (!r.start || !(r.start < win[1] && (r.end || r.start) >= win[0]))) return false;
      if (q && ![r.evt.title, r.evt.description, r.evt.location, r.evt.loc_city, r.evt.loc_province, provinceOf(r.evt)]
        .some((v) => String(v || '').toLowerCase().includes(q))) return false;
      return true;
    });
    const t = (r) => (r.start ? r.start.getTime() : 0);
    if (sort === 'reg') return list.sort((a, b) => (b.evt.registered_count || 0) - (a.evt.registered_count || 0));
    if (sort === 'new') return list.sort((a, b) => t(b) - t(a));
    // Soonest first: what is coming, then what is over (most recent first).
    return list.sort((a, b) => {
      const da = a.st.cls === 'completed'; const db = b.st.cls === 'completed';
      if (da !== db) return da ? 1 : -1;
      return da ? t(b) - t(a) : t(a) - t(b);
    });
  }, [rows, tab, provinceFilter, dateFilter, search, sort, provinceOf]);

  const next = useMemo(() => rows.filter((r) => r.st.cls === 'upcoming' || r.st.cls === 'ongoing')
    .sort((a, b) => (a.start?.getTime() || 0) - (b.start?.getTime() || 0))[0] || null, [rows]);

  const filtered = tab !== 'all' || provinceFilter !== 'all' || dateFilter !== 'all' || search.trim() !== '';
  const clearFilters = () => { onStatusFilter('all'); onProvinceFilter('all'); onDateFilter('all'); onSearch(''); };

  // ---- pieces ----
  const dateTile = (r) => {
    const a = r.start; const b = r.end;
    if (!a) return <div className="eb-date"><b>—</b><small>No date</small></div>;
    const same = !b || dayStart(a).getTime() === dayStart(b).getTime();
    const days = same ? 1 : Math.round((dayStart(b) - dayStart(a)) / 864e5) + 1;
    return (
      <div className="eb-date">
        <b className={same ? '' : 'rng'}>{same || a.getMonth() !== b.getMonth() ? a.getDate() : `${a.getDate()}–${b.getDate()}`}</b>
        <span>{MON[a.getMonth()]}</span>
        <small>{same ? DAY[a.getDay()] : `${days} days`}</small>
      </div>
    );
  };
  const pic = (evt) => (evt.image_url
    ? <img src={evt.image_url} alt="" loading="lazy" />
    : <span className="eb-pic-ph"><i className="fas fa-calendar-day"></i></span>);
  const location = (evt) => {
    const venue = String(evt.location || '').trim();
    const place = [evt.loc_city, provinceOf(evt)].filter(Boolean).join(', ');
    return (
      <div className="eb-loc">
        <i className="fas fa-location-dot"></i>
        <div>
          <b title={venue || place}>{venue || place || 'No venue yet'}</b>
          <span>{venue ? (place || 'City not set') : ''}</span>
        </div>
      </div>
    );
  };
  const registered = (r) => {
    const { evt } = r;
    if (evt.registration_required === false) return <div className="eb-reg"><b className="eb-muted">—</b><div className="eb-meter"></div><small>No sign-up needed</small></div>;
    const n = evt.registered_count || 0; const cap = evt.max_participants;
    const pct = cap ? Math.min(100, Math.round((n / cap) * 100)) : 0;
    const sub = r.st.cls === 'draft' ? 'Opens when published'
      : r.st.cls === 'completed' ? (cap ? `${pct}% of seats filled` : `${n} came`)
        : cap ? (evt.slots_left === 0 ? 'Full' : `${Math.max(0, cap - n)} seats left`) : 'No seat limit';
    return (
      <div className="eb-reg">
        <b>{n}</b>{cap ? <span className="eb-of"> / {cap}</span> : null}
        <div className="eb-meter">{cap ? <i style={{ width: `${pct}%` }}></i> : null}</div>
        <small>{sub}</small>
      </div>
    );
  };
  const status = (r) => {
    const { st, reg, start } = r;
    if (st.cls === 'draft') {
      const pct = completionOf ? completionOf(r.evt).percent : null;
      return <><span className="eb-pill amber">Draft</span><small>{pct != null ? `${pct}% ready to publish` : 'Not on the site yet'}</small></>;
    }
    if (st.cls === 'completed') return <><span className="eb-pill">Completed</span><small>Ended {r.end ? `${MON[r.end.getMonth()]} ${r.end.getDate()}` : ''}</small></>;
    if (st.cls === 'ongoing') return <><span className="eb-pill red">Happening now</span><small>Ends {r.end ? time(r.end) : 'today'}</small></>;
    if (reg?.key === 'open') return <><span className="eb-pill green">Registration open</span><small>{reg.until ? `Until ${shortDay(reg.until)}` : 'No closing date'}</small></>;
    if (reg?.key === 'full') return <><span className="eb-pill amber">Full</span><small>Every seat is taken</small></>;
    if (reg?.key === 'soon') return <><span className="eb-pill blue">Upcoming</span><small>Sign-up opens {shortDay(reg.at)}</small></>;
    const days = start ? Math.round((dayStart(start) - dayStart(new Date())) / 864e5) : null;
    return <><span className="eb-pill blue">Upcoming</span><small>{days == null ? '' : days <= 0 ? 'Today' : days === 1 ? 'Tomorrow' : `In ${days} days`}</small></>;
  };
  const tags = (r) => {
    const { evt } = r;
    const out = [];
    (evt.event_addons || []).slice(0, 2).forEach((a) => out.push(<span key={`a-${a.id || a.question}`} className="eb-pill gold"><i className="fas fa-plus"></i>{addonShortLabel(a.question)}</span>));
    if ((evt.event_addons || []).length > 2) out.push(<span key="more" className="eb-pill gold">+{evt.event_addons.length - 2} more</span>);
    if (evt.allowed_roles && evt.allowed_roles.length) out.push(<span key="aud" className="eb-pill"><i className="fas fa-user-tag"></i>{evt.allowed_roles.length === 1 ? evt.allowed_roles[0] : `${evt.allowed_roles.length} roles`}</span>);
    if (/T00:00/.test(evt.event_date || '') && r.st.cls !== 'completed') out.push(<span key="mid" className="eb-pill amber" title="12:00 AM is midnight"><i className="fas fa-triangle-exclamation"></i>Starts at midnight?</span>);
    return out;
  };
  const primary = (r) => {
    const { evt, st } = r;
    if (st.cls === 'draft' && canEdit) return { label: 'Continue', run: () => onEdit(evt) };
    if (st.cls !== 'draft' && evt.registration_required !== false && canOpenRegs(evt)) return { label: 'Registrations', run: () => onOpenRegs(evt) };
    if (canEdit && st.cls !== 'completed') return { label: 'Edit', run: () => onEdit(evt) };
    if (canOpenRegs(evt)) return { label: 'Registrations', run: () => onOpenRegs(evt) };
    return { label: 'Manage', run: (e) => onMenu(evt, e.currentTarget) };
  };
  const actions = (r) => {
    const p = primary(r); const pending = pendingByEvent[r.evt.id] || 0;
    return (
      <div className="eb-act">
        <button type="button" className="eb-btn eb-btn-p eb-main" onClick={p.run}>
          {p.label}
          {pending > 0 && <span className="eb-bell" title={`${pending} registration${pending === 1 ? '' : 's'} to verify`}>{pending}</span>}
        </button>
        <button
          type="button"
          className={`eb-icon ${menuOpenId === r.evt.id ? 'on' : ''}`}
          onClick={(e) => onMenu(r.evt, e.currentTarget)}
          aria-label={`More for ${r.evt.title}`}
          aria-expanded={menuOpenId === r.evt.id}
        ><i className="fas fa-ellipsis"></i></button>
      </div>
    );
  };
  const monthLabel = (r) => (r.start ? `${sort === 'soon' && r.st.cls === 'completed' ? 'Completed · ' : ''}${MONTHS[r.start.getMonth()]} ${r.start.getFullYear()}` : 'No date');

  // ---- next up ----
  const nextCard = next && (() => {
    const { evt, start } = next;
    const days = start ? Math.round((dayStart(start) - dayStart(new Date())) / 864e5) : null;
    const cap = evt.max_participants; const n = evt.registered_count || 0;
    return (
      <div className="eb-next">
        <div className="eb-stub">
          <span>{start ? MON[start.getMonth()] : ''}</span>
          <b>{start ? start.getDate() : '—'}</b>
          <small>{start ? DAY[start.getDay()] : ''}</small>
        </div>
        <div className="eb-next-main">
          <p className="eb-kick">{next.st.cls === 'ongoing' ? 'Happening now' : `Next up · ${days <= 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`}`}</p>
          <h2>{evt.title}</h2>
          <p className="eb-muted"><i className="fas fa-location-dot"></i> {[evt.location, evt.loc_city].filter(Boolean).join(', ') || 'No venue yet'}{start ? ` · ${time(start)}` : ''}</p>
          {/T00:00/.test(evt.event_date || '') && (
            <p className="eb-flag"><i className="fas fa-triangle-exclamation"></i> Starts at 12:00 AM, which is midnight.{canEdit && <button type="button" className="eb-link" onClick={() => onFixTime(evt)}>Check the time</button>}</p>
          )}
        </div>
        <div className="eb-next-reg">
          {evt.registration_required === false ? <p className="eb-muted">No sign-up needed</p> : (
            <>
              <p><b>{n}</b>{cap ? ` of ${cap} registered` : ' registered'}</p>
              {cap ? <div className="eb-meter"><i style={{ width: `${Math.min(100, Math.round((n / cap) * 100))}%` }}></i></div> : null}
              <p className="eb-muted">{next.reg?.key === 'open' && next.reg.until ? `Registration closes ${shortDay(next.reg.until)}` : next.reg?.key === 'full' ? 'Full' : next.reg?.key === 'soon' ? `Sign-up opens ${shortDay(next.reg.at)}` : 'Registration closed'}</p>
            </>
          )}
        </div>
        <div className="eb-next-act">
          {evt.registration_required !== false && canOpenRegs(evt) && <button type="button" className="eb-btn eb-btn-p" onClick={() => onOpenRegs(evt)}>Registrations</button>}
          <button type="button" className="eb-btn" onClick={() => onShare(evt)}><i className="fas fa-link"></i> Share</button>
        </div>
      </div>
    );
  })();

  // ---- the list ----
  let body;
  if (events.length === 0) {
    body = (
      <div className="eb-empty">
        <i className="fas fa-calendar-plus"></i>
        <b>No events yet</b>
        <span>Create the first one. Joy can draft it from one line.</span>
        {onCreate && <button type="button" className="eb-btn eb-btn-p" onClick={onCreate}><i className="fas fa-plus"></i> Create event</button>}
      </div>
    );
  } else if (shown.length === 0) {
    body = (
      <div className="eb-empty">
        <i className="fas fa-magnifying-glass"></i>
        <b>{search.trim() ? `No event matches “${search.trim()}”.` : 'No events match these filters.'}</b>
        <span>Try another word, or clear the filters.</span>
        <button type="button" className="eb-btn" onClick={clearFilters}>Clear filters</button>
      </div>
    );
  } else if (view === 'grid') {
    body = (
      <div className="eb-cards">
        {shown.map((r) => (
          <article key={r.evt.id} className={`eb-card ${r.st.cls === 'completed' ? 'is-done' : ''}`}>
            <div className="eb-cover">{pic(r.evt)}</div>
            <div className="eb-card-body">
              <div className="eb-card-top">{dateTile(r)}<h3 title={r.evt.title}>{r.evt.title}</h3></div>
              {location(r.evt)}
              <div className="eb-card-row"><div className="eb-status">{status(r)}</div><b className="eb-fee">{eventFeeLabel(r.evt)}</b></div>
              {registered(r)}
              {actions(r)}
            </div>
          </article>
        ))}
      </div>
    );
  } else {
    let last = '';
    const out = [];
    shown.forEach((r) => {
      const lab = sort === 'reg' ? '' : monthLabel(r);
      if (lab && lab !== last) {
        const n = shown.filter((x) => monthLabel(x) === lab).length;
        out.push(<h3 key={`m-${lab}`} className="eb-mon"><span>{lab}</span><small>{n} event{n === 1 ? '' : 's'}</small></h3>);
        last = lab;
      }
      const t = tags(r);
      out.push(
        <article key={r.evt.id} className={`eb-row ${r.st.cls === 'completed' ? 'is-done' : ''}`}>
          {dateTile(r)}
          <div className="eb-pic">{pic(r.evt)}</div>
          <div className="eb-main">
            <h3 title={r.evt.title}>{r.evt.title}</h3>
            {r.evt.description && <p>{r.evt.description}</p>}
            <div className={`eb-tags ${t.length ? '' : 'none'}`}><span className="eb-fee-in">{eventFeeLabel(r.evt)}</span>{t}</div>
          </div>
          {location(r.evt)}
          {registered(r)}
          <div className="eb-fee">{eventFeeLabel(r.evt)}</div>
          <div className="eb-status">{status(r)}</div>
          {actions(r)}
        </article>,
      );
    });
    body = (
      <div className="eb-board">
        <div className="eb-row eb-head" aria-hidden="true">
          <span className="h-d">Date</span><span className="h-ev">Event</span><span className="h-l">Location</span>
          <span className="h-r">Registered</span><span className="h-f">Fee</span><span className="h-s">Status</span><span className="h-a">Actions</span>
        </div>
        {out}
      </div>
    );
  }

  return (
    <div className="eb">
      {nextCard}
      <div className="eb-bar">
        <div className="eb-tabs" role="tablist" aria-label="Filter events by status">
          {TABS.map((t) => (
            <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => onStatusFilter(t.key)}>
              {t.label}<span className="eb-pill">{counts[t.key]}</span>
            </button>
          ))}
        </div>
        <div className="eb-tools">
          <label className="eb-search">
            <i className="fas fa-magnifying-glass"></i>
            <span className="eb-sr">Search events</span>
            <input
              type="search" name="event-search" autoComplete="new-password" data-lpignore="true" data-form-type="other"
              value={search} onChange={(e) => onSearch(e.target.value)} placeholder="Search name, venue or city"
            />
          </label>
          <select value={provinceFilter} onChange={(e) => onProvinceFilter(e.target.value)} aria-label="Province">
            <option value="all">All provinces ({provinces.length})</option>
            {provinces.map(([p, n]) => <option key={p} value={p}>{p} ({n})</option>)}
          </select>
          <select value={dateFilter} onChange={(e) => onDateFilter(e.target.value)} aria-label="When">
            <option value="all">Any date</option>
            <option value="week">Next 7 days</option>
            <option value="month">This month</option>
            <option value="nextmonth">Next month</option>
          </select>
          <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort">
            <option value="soon">Soonest first</option>
            <option value="new">Latest date first</option>
            <option value="reg">Most registered</option>
          </select>
          <div className="eb-vt" role="group" aria-label="Layout">
            <button type="button" aria-pressed={view === 'list'} onClick={() => onView('list')} aria-label="List" title="List"><i className="fas fa-list"></i></button>
            <button type="button" aria-pressed={view === 'grid'} onClick={() => onView('grid')} aria-label="Cards" title="Cards"><i className="fas fa-table-cells-large"></i></button>
          </div>
          {onCreate && createInToolbar && <button type="button" className="eb-btn eb-btn-p eb-create" onClick={onCreate}><i className="fas fa-plus"></i> Create event</button>}
        </div>
      </div>
      {body}
      {events.length > 0 && (
        <p className="eb-foot">
          Showing {shown.length} of {events.length} event{events.length === 1 ? '' : 's'}
          {filtered && <button type="button" className="eb-link" onClick={clearFilters}>Clear filters</button>}
        </p>
      )}
    </div>
  );
}
