'use client';

// Dashboard > Reports & Logs > Audit Logs (Super Admin).
// Every change made in SanctuaryHub as a sentence: who, what, when. Repeats
// fold into one line, test data can be hidden, and the rules in
// lib/reportsLogs (never the AI) flag what needs a look: role and permission
// changes, accounts switched off, site settings, many deletes at once.
// Joy sums up the stretch at the top, and a question to her turns into the
// filters below.

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AREAS, auditFlags, formatAuditEntry, groupRepeats, longDay, manilaDay, addDaysKey,
} from '@/lib/reportsLogs';
import JoyCard from './JoyCard';
import AskJoyDrawer, { CHIPS } from './AskJoyDrawer';
import DownloadDialog from './DownloadDialog';
import { api, initials, plural } from './parts';

const DAY_CHOICES = [
  { days: 1, label: 'Today' },
  { days: 7, label: 'Last 7 days' },
  { days: 30, label: 'Last 30 days' },
  { days: 90, label: 'Last 90 days' },
  { days: 365, label: 'Last 12 months' },
];
const daysLabel = (d) => (DAY_CHOICES.find((x) => x.days === d)?.label || `Last ${d} days`).replace(/^L/, 'l');

// Where "Open" goes, per kind of record, then per area. The first one this
// account can open wins.
const OPEN_BY_RESOURCE = {
  news_article: ['news-management'], sermons: ['sermons'], service_video: ['sermons'], live_stream: ['live'], developers: ['developers'],
  announcement: ['announcements-management', 'announcements'], event_registration: ['events-management', 'events'], rfid_card: ['rfid-reader'],
  visit_request: ['visit-requests'], care: ['joyful-cares'], isom_inquiry: ['isom-inquiries'], payment_method: ['payment-methods'],
};
const OPEN_BY_AREA = {
  giving: ['giving-management'], events: ['events-management', 'events'], people: ['user-management'],
  publishing: ['news-management'], joy: ['joy-ai'], settings: ['system-config'],
};
const PAGE_NAMES = {
  'news-management': 'News', sermons: 'Sermons', live: 'Live', developers: 'Developers', 'announcements-management': 'Announcements', announcements: 'Announcements',
  'events-management': 'Events', events: 'Events', 'rfid-reader': 'Events RFID', 'visit-requests': 'First-time Visitors', 'joyful-cares': 'Joyful Cares',
  'isom-inquiries': 'ISOM Inquiries', 'payment-methods': 'Mode of Payment', 'giving-management': 'Giving', 'user-management': 'User Management',
  'joy-ai': 'Joy AI', 'system-config': 'System Config',
};

function ago(iso) {
  const min = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${plural(min, 'minute')} ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${plural(h, 'hour')} ago`;
  return `${plural(Math.round(h / 24), 'day')} ago`;
}

function dayHeading(day, today) {
  if (day === today) return 'Today';
  if (day === addDaysKey(today, -1)) return 'Yesterday';
  return longDay(day);
}

function Row({ e, flag, selected, onPick }) {
  return (
    <button type="button" className={`rl-row ${flag ? 'flagged' : ''}`} aria-pressed={selected} onClick={() => onPick(e.id)}>
      <span className="rl-tm">{e.time}</span>
      <span className={`rl-av ${e.who === 'System' ? 'sys' : ''}`} aria-hidden="true">{e.who === 'System' ? <i className="fas fa-gear"></i> : initials(e.who)}</span>
      <span className="rl-what">
        <span><b>{e.who}</b> · {e.text}</span>
        <span className="rl-tags">
          <span className="rl-pill idle">{e.areaLabel}</span>
          {e.test && <span className="rl-pill test">Test data</span>}
          {flag && <small><i className="fas fa-flag" aria-hidden="true"></i>{flag}</small>}
        </span>
      </span>
      <span className={`rl-pill ${e.tone}`}>{e.verb}</span>
    </button>
  );
}

export default function AuditLogsPage({ actorId, userName, go, canOpen }) {
  const [days, setDays] = useState(7);
  const [limit, setLimit] = useState(2000);
  const [rows, setRows] = useState(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [readAt, setReadAt] = useState(null);

  const [q, setQ] = useState('');
  const [who, setWho] = useState('');
  const [area, setArea] = useState('');
  const [hideTest, setHideTest] = useState(true);
  const [onlyFlagged, setOnlyFlagged] = useState(false);
  const [onlyDeletes, setOnlyDeletes] = useState(false);
  const [selected, setSelected] = useState(null);
  const [openGroups, setOpenGroups] = useState(() => new Set());

  const [brief, setBrief] = useState('');
  const [joyOpen, setJoyOpen] = useState(false);
  const [joyScope, setJoyScope] = useState('audit');
  const [pending, setPending] = useState(null);
  const [dl, setDl] = useState(null);
  const asideRef = useRef(null);

  useEffect(() => {
    let gone = false;
    setError('');
    api(`/api/admin/audit-logs?days=${days}&limit=${limit}`, actorId, { whole: true })
      .then((j) => {
        if (gone) return;
        setRows(Array.isArray(j.data) ? j.data : []);
        setMore(!!j.more);
        setReadAt(new Date());
      })
      .catch((e) => { if (!gone) setError(e.message); });
    return () => { gone = true; };
  }, [actorId, days, limit, reload]);

  const today = manilaDay();
  const entries = useMemo(() => (rows || []).map(formatAuditEntry), [rows]);
  const flags = useMemo(() => auditFlags(entries), [entries]);
  const people = useMemo(() => [...new Set(entries.map((e) => e.who))].sort((a, b) => (a === 'System') - (b === 'System') || a.localeCompare(b)), [entries]);

  // Everything but the area, so each area chip can say how many it holds.
  const base = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return entries.filter((e) => (!hideTest || !e.test)
      && (!who || e.who === who)
      && (!onlyFlagged || flags.has(e.id))
      && (!onlyDeletes || e.tone === 'bad')
      && (!needle || `${e.who} ${e.text} ${e.areaLabel} ${e.verb} ${e.role}`.toLowerCase().includes(needle)));
  }, [entries, hideTest, who, onlyFlagged, onlyDeletes, q, flags]);
  const shown = useMemo(() => (area ? base.filter((e) => e.area === area) : base), [base, area]);
  const areaCount = useMemo(() => {
    const m = {};
    base.forEach((e) => { m[e.area] = (m[e.area] || 0) + 1; });
    return m;
  }, [base]);

  const byDay = useMemo(() => {
    const out = [];
    groupRepeats(shown).forEach((item) => {
      const day = item.kind === 'group' ? item.day : item.entry.day;
      const last = out[out.length - 1];
      if (last && last.day === day) last.items.push(item);
      else out.push({ day, items: [item] });
    });
    return out;
  }, [shown]);

  const sel = selected ? entries.find((e) => e.id === selected) : null;
  const pick = (id) => {
    setSelected(id);
    requestAnimationFrame(() => {
      const box = asideRef.current;
      if (box && box.getBoundingClientRect().top > window.innerHeight - 80) box.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const applyFilter = (f) => {
    setQ('');
    setWho(f.who || '');
    setArea(f.area || '');
    setOnlyDeletes(!!f.deletes);
    setOnlyFlagged(!!f.flagged);
    if (f.who && entries.filter((e) => e.who === f.who).every((e) => e.test)) setHideTest(false);
    if (f.days && f.days !== days) setDays(f.days);
  };
  const clearFilters = () => { setQ(''); setWho(''); setArea(''); setOnlyDeletes(false); setOnlyFlagged(false); };
  const filtered = !!(q || who || area || onlyDeletes || onlyFlagged);

  const ask = (x) => { setJoyScope('audit'); setPending({ ...x, nonce: Date.now() }); setJoyOpen(true); };
  const openFor = (e) => {
    const list = OPEN_BY_RESOURCE[e.resource] || OPEN_BY_AREA[e.area] || [];
    return list.find((id) => canOpen?.(id)) || null;
  };

  const label = [
    daysLabel(days).replace(/^l/, 'L'),
    area ? AREAS.find((x) => x.key === area)?.label : '',
    who || '',
    onlyDeletes ? 'deletes only' : '',
    onlyFlagged ? 'needs a look only' : '',
    q ? `“${q}”` : '',
    hideTest ? 'test data hidden' : '',
  ].filter(Boolean).join(' · ');

  const deletes = entries.filter((e) => e.tone === 'bad' && (!hideTest || !e.test)).length;
  const todayCount = entries.filter((e) => e.day === today && (!hideTest || !e.test)).length;
  const nextDays = DAY_CHOICES.find((x) => x.days > days);
  const selFlag = sel ? flags.get(sel.id) : null;
  const selOpen = sel ? openFor(sel) : null;

  return (
    <div className="rl">
      <header className="rl-top">
        <div>
          <h1>Audit Logs</h1>
          <p>Every change made in SanctuaryHub: who did it, what changed, and when.</p>
        </div>
        <div className="rl-top-act">
          {readAt && <span className="rl-stamp"><span>Read at <b>{readAt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</b></span></span>}
          <button type="button" className="rl-btn icon" onClick={() => setReload((n) => n + 1)} aria-label="Check for new entries" title="Check for new entries"><i className="fas fa-rotate" aria-hidden="true"></i></button>
          <button type="button" className="rl-btn line" onClick={() => setDl({ kind: 'audit', nonce: Date.now() })} disabled={!rows}>
            <i className="fas fa-download" aria-hidden="true"></i> Download
          </button>
        </div>
      </header>

      <JoyCard
        actorId={actorId}
        scope="audit"
        days={days}
        title={`Joy’s look at ${daysLabel(days)}`}
        placeholder="Ask the log, e.g. What did Admin do last week?"
        chips={CHIPS.audit}
        onAsk={ask}
        reloadKey={reload}
        onBrief={(b) => setBrief(b?.summary || '')}
        badge={rows && (flags.size
          ? <span className="rl-pill bad"><i className="fas fa-flag" aria-hidden="true"></i>{plural(flags.size, 'entry', 'entries')} need a look</span>
          : <span className="rl-pill ok"><i className="fas fa-circle-check" aria-hidden="true"></i>Nothing needs a look</span>)}
      />

      {error && (
        <div className="rl-error" role="alert">
          <i className="fas fa-triangle-exclamation" aria-hidden="true"></i>{error}
          <button type="button" className="rl-btn sm" onClick={() => setReload((n) => n + 1)}>Try again</button>
        </div>
      )}

      <div className="rl-tiles">
        <button type="button" className="rl-card rl-tile" aria-pressed={days === 1} onClick={() => setDays(1)}><b>{rows ? todayCount : '–'}</b><span>Today</span></button>
        <button type="button" className="rl-card rl-tile" aria-pressed={!onlyDeletes && !onlyFlagged && !filtered} onClick={clearFilters}><b>{rows ? base.length : '–'}</b><span>{daysLabel(days).replace(/^l/, 'L')}</span></button>
        <button type="button" className="rl-card rl-tile" aria-pressed={onlyDeletes} onClick={() => setOnlyDeletes((v) => !v)}><b>{rows ? deletes : '–'}</b><span>Deletes</span></button>
        <button type="button" className={`rl-card rl-tile ${flags.size ? 'flag' : ''}`} aria-pressed={onlyFlagged} onClick={() => setOnlyFlagged((v) => !v)}><b>{rows ? flags.size : '–'}</b><span>Need a look</span></button>
      </div>

      <section className="rl-card rl-filters" aria-label="Filters">
        <div className="rl-frow">
          <label className="rl-field grow">
            <i className="fas fa-magnifying-glass" aria-hidden="true"></i>
            <input value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the log" placeholder="Search names, gifts, events, notes" />
          </label>
          <label className="rl-field">
            <span>Who</span>
            <select value={who} onChange={(e) => setWho(e.target.value)} aria-label="Who">
              <option value="">Everyone</option>
              {people.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <label className="rl-field">
            <span>When</span>
            <select value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="When">
              {DAY_CHOICES.map((x) => <option key={x.days} value={x.days}>{x.label}</option>)}
            </select>
          </label>
          <label className="rl-toggle">
            <span className="rl-switch">
              <input type="checkbox" checked={hideTest} onChange={(e) => setHideTest(e.target.checked)} />
              <span aria-hidden="true"></span>
            </span>
            Hide test data
          </label>
          {filtered && <button type="button" className="rl-link" onClick={clearFilters}>Clear filters</button>}
        </div>
        <div className="rl-chips" role="group" aria-label="Area">
          <button type="button" className="rl-chip" aria-pressed={!area} onClick={() => setArea('')}>All <i>{base.length}</i></button>
          {AREAS.filter((x) => areaCount[x.key]).map((x) => (
            <button key={x.key} type="button" className="rl-chip" aria-pressed={area === x.key} onClick={() => setArea(area === x.key ? '' : x.key)}>{x.label} <i>{areaCount[x.key]}</i></button>
          ))}
        </div>
      </section>

      <div className="rl-split">
        <section className="rl-card rl-list" aria-label="Log entries">
          {!rows ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 8 }}>
              {Array.from({ length: 6 }, (_, i) => <div key={i} className="rl-skel" style={{ height: 52 }}></div>)}
            </div>
          ) : byDay.length === 0 ? (
            <div className="rl-empty">
              <i className="fas fa-clock-rotate-left" aria-hidden="true"></i>
              <b>Nothing here for {daysLabel(days)}</b>
              <span>{filtered || hideTest ? 'Try another area, clear the filters, or show test data.' : 'Try a longer stretch of dates.'}</span>
            </div>
          ) : byDay.map((d) => (
            <div key={d.day}>
              <div className="rl-day">{dayHeading(d.day, today)}</div>
              {d.items.map((item) => (item.kind === 'one' ? (
                <Row key={item.entry.id} e={item.entry} flag={flags.get(item.entry.id)} selected={selected === item.entry.id} onPick={pick} />
              ) : (
                <div key={item.id} className="rl-group">
                  <button type="button" className="rl-row" aria-pressed={item.entries.some((x) => x.id === selected)} onClick={() => pick(item.entries[0].id)}>
                    <span className="rl-tm">{item.time}</span>
                    <span className="rl-av" aria-hidden="true">{initials(item.who)}</span>
                    <span className="rl-what">
                      <span><b>{item.who}</b> · {item.summary}</span>
                      <span className="rl-tags">
                        <span className="rl-pill idle">{item.areaLabel}</span>
                        {item.test && <span className="rl-pill test">Test data</span>}
                        <span className="rl-muted" style={{ fontSize: 12.5 }}>{plural(item.entries.length, 'change')} between {item.time} and {item.timeTo}</span>
                      </span>
                    </span>
                    <span className="rl-pill idle">Repeated</span>
                  </button>
                  <div className="rl-group-more">
                    <button
                      type="button"
                      className="rl-link"
                      aria-expanded={openGroups.has(item.id)}
                      onClick={() => setOpenGroups((s) => { const n = new Set(s); if (n.has(item.id)) n.delete(item.id); else n.add(item.id); return n; })}
                    >
                      {openGroups.has(item.id) ? 'Hide them' : `Show all ${item.entries.length}`}
                    </button>
                  </div>
                  {openGroups.has(item.id) && (
                    <div className="rl-group-kids">
                      {item.entries.map((e) => <Row key={e.id} e={e} flag={flags.get(e.id)} selected={selected === e.id} onPick={pick} />)}
                    </div>
                  )}
                </div>
              )))}
            </div>
          ))}
          {rows && (more || nextDays) && (
            <div className="rl-more">
              <button type="button" className="rl-btn line sm" onClick={() => (more ? setLimit((l) => Math.min(5000, l + 2000)) : setDays(nextDays.days))}>
                {more ? 'Load older entries' : `Show ${nextDays.label.toLowerCase()}`}
              </button>
            </div>
          )}
        </section>

        <aside className="rl-card rl-aside" aria-label="Entry details" ref={asideRef}>
          {!sel ? (
            <div className="rl-empty" style={{ padding: '24px 8px' }}>
              <i className="fas fa-hand-pointer" aria-hidden="true"></i>
              <b>Pick an entry</b>
              <span>Its details, what changed and a link to the page it happened on show here.</span>
            </div>
          ) : (
            <>
              <div className="rl-aside-head">
                <span>Details</span>
                <span className="rl-tags">
                  <span className="rl-pill idle">{sel.areaLabel}</span>
                  <span className={`rl-pill ${sel.tone}`}>{sel.verb}</span>
                  <button type="button" className="rl-btn icon sm rl-aside-close" onClick={() => setSelected(null)} aria-label="Close details"><i className="fas fa-xmark"></i></button>
                </span>
              </div>
              <p className="big">{sel.text}</p>
              <dl className="rl-dlist">
                <dt>Who</dt>
                <dd>
                  <span className={`rl-av ${sel.who === 'System' ? 'sys' : ''}`} aria-hidden="true">{sel.who === 'System' ? <i className="fas fa-gear"></i> : initials(sel.who)}</span>
                  <span><b>{sel.who}</b>{sel.role && <small>{sel.role}</small>}</span>
                </dd>
                <dt>When</dt>
                <dd><span><span>{longDay(sel.day)}, {sel.time}</span><small>{ago(sel.at)}</small></span></dd>
              </dl>
              {sel.changes.length > 0 && (
                <div className="rl-changes">
                  <span>What changed</span>
                  {sel.changes.map((c) => (
                    <div key={c.field} className="rl-change">
                      <span>{c.field}</span>
                      <span>{c.from && <s>{c.from}</s>}<b>{c.to}</b></span>
                    </div>
                  ))}
                </div>
              )}
              {selFlag && <p className="rl-flagnote"><i className="fas fa-flag" aria-hidden="true"></i><span>{selFlag}. Check it was meant.</span></p>}
              {sel.test && <p className="rl-note" style={{ margin: 0 }}>This looks like test data, so it is never flagged.</p>}
              <div className="rl-aside-act">
                {selOpen && <button type="button" className="rl-btn gold sm" onClick={() => go(selOpen)}>Open {PAGE_NAMES[selOpen] || 'the page'}</button>}
                {sel.who !== 'System' && <button type="button" className="rl-btn line sm" onClick={() => ask({ text: `What else did ${sel.who} do?` })}>What else did they do?</button>}
              </div>
              <details className="rl-tech">
                <summary>Technical details</summary>
                <div className="rl-mono">{[
                  `action: ${sel.action}`,
                  `resource: ${sel.resource}`,
                  sel.resourceId && `resource id: ${sel.resourceId}`,
                  sel.whoId && `user id: ${sel.whoId}`,
                  sel.ip && `ip: ${sel.ip}`,
                  `at: ${sel.at}`,
                  `entry: ${sel.id}`,
                ].filter(Boolean).join('\n')}</div>
              </details>
            </>
          )}
        </aside>
      </div>

      <AskJoyDrawer
        open={joyOpen}
        onClose={() => setJoyOpen(false)}
        actorId={actorId}
        scopes={['reports', 'audit', 'cloud']}
        scope={joyScope}
        setScope={setJoyScope}
        pending={pending}
        days={days}
        onFilter={applyFilter}
        go={(id) => canOpen?.(id) && go(id)}
        onDraft={(draft) => { setJoyOpen(false); setDl({ kind: 'church', draft, period: draft.period?.key || 'month', nonce: Date.now() }); }}
      />
      <DownloadDialog
        open={!!dl}
        onClose={() => setDl(null)}
        actorId={actorId}
        userName={userName}
        kinds={dl?.kind === 'church' ? ['church'] : ['audit']}
        initial={dl}
        isAdmin
        audit={{ entries: shown, flags, label, brief: !filtered && !area ? brief : '' }}
      />
    </div>
  );
}
