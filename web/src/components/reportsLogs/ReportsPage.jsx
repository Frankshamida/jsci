'use client';

// Dashboard > Reports & Logs > Reports (Pastor, Admin, Super Admin).
// How the church is doing for a period, what is waiting for the reader, and
// the files to take away. Joy sums it up at the top and answers questions;
// every number on the page comes from /api/reports?type=dashboard.
// A Pastor's copy leaves giving out (the route decides, not this page).

import { useCallback, useEffect, useState } from 'react';
import { PERIODS, peso, shortDay } from '@/lib/reportsLogs';
import JoyCard from './JoyCard';
import AskJoyDrawer, { CHIPS } from './AskJoyDrawer';
import DownloadDialog from './DownloadDialog';
import { api, plural } from './parts';

const ROLE_ORDER = ['Super Admin', 'Admin', 'Pastor', 'Ministry Member', 'Church Member', 'Guest'];

// "· 4 in November": the same count for the period before.
function Delta({ before, label }) {
  if (before === null || before === undefined) return null;
  return <> · {before} in {label}</>;
}

export default function ReportsPage({ actorId, userName, isAdmin, isSuper, go, canOpen, openGiving, badges = {} }) {
  const [period, setPeriod] = useState('month');
  const [facts, setFacts] = useState(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [joyOpen, setJoyOpen] = useState(false);
  const [joyScope, setJoyScope] = useState('reports');
  const [pending, setPending] = useState(null);
  const [dl, setDl] = useState(null);

  useEffect(() => {
    let gone = false;
    setError('');
    api(`/api/reports?type=dashboard&period=${period}${reload ? '&fresh=1' : ''}`, actorId)
      .then((d) => { if (!gone) setFacts(d); })
      .catch((e) => { if (!gone) setError(e.message); });
    return () => { gone = true; };
  }, [actorId, period, reload]);

  // The first section of a list this account can open.
  const first = useCallback((...ids) => ids.find((id) => canOpen?.(id)) || null, [canOpen]);
  const open = (...ids) => { const id = first(...ids); if (id) go(id); };

  const ask = (q) => {
    setJoyScope('reports');
    setPending({ ...q, nonce: Date.now() });
    setJoyOpen(true);
  };

  const f = facts && facts.period?.key === period ? facts : null;
  const p = f?.period;

  // "Needs you": the dashboard's own badges, and what the counts say.
  const needs = [];
  if (f) {
    const users = first('user-management');
    if (f.people.waiting && users) needs.push({ key: 'verify', icon: 'fa-user-clock', tone: 'warn', title: `${plural(f.people.waiting, 'account')} to verify`, where: 'People › User Management', go: () => go(users) });
    const gifts = isAdmin ? (badges.giving || f.giving?.pending || 0) : 0;
    if (gifts && openGiving && canOpen?.('giving-management')) needs.push({ key: 'gifts', icon: 'fa-hand-holding-heart', tone: 'warn', title: `${plural(gifts, 'gift')} to confirm`, where: 'Giving › Gifts', go: () => openGiving('gifts') });
    const events = first('events-management', 'events');
    if (badges.events && events) needs.push({ key: 'events', icon: 'fa-calendar-check', tone: 'info', title: `${badges.events} waiting in Events`, where: 'Events', go: () => go(events) });
    if (badges.community && canOpen?.('messages')) needs.push({ key: 'chat', icon: 'fa-comments', tone: 'info', title: `${plural(badges.community, 'unread message')}`, where: 'Community › Chat', go: () => go('messages') });
    const ann = first('announcements-management', 'announcements');
    if (!f.announcements.live && ann) needs.push({ key: 'ann', icon: 'fa-bullhorn', tone: 'soon', title: 'No announcement is live', where: 'Publishing › Announcements', go: () => go(ann) });
    if (badges.settings && canOpen?.('joy-ai')) needs.push({ key: 'joy', icon: 'fa-circle-question', tone: 'soon', title: `${plural(badges.settings, 'question')} Joy could not answer`, where: 'System Settings › Joy AI', go: () => go('joy-ai') });
  }

  const roles = f ? [...f.roles].sort((a, b) => {
    const ai = ROLE_ORDER.indexOf(a.name); const bi = ROLE_ORDER.indexOf(b.name);
    return b.count - a.count || (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
  }) : [];
  const maxRole = Math.max(1, ...roles.map((r) => r.count));
  const maxMonth = f ? Math.max(1, ...f.months.map((m) => m.count)) : 1;
  const a = f?.attendance;

  const kinds = ['church', 'directory', 'register'];
  const download = (kind, extra = {}) => setDl({ kind, period, ...extra, nonce: Date.now() });

  return (
    <div className="rl">
      <header className="rl-top">
        <div>
          <h1>Reports</h1>
          <p>How the church is doing, and what is waiting for you.</p>
        </div>
        <div className="rl-top-act">
          <div className="rl-seg" role="group" aria-label="Period">
            {PERIODS.map((x) => (
              <button key={x.key} type="button" aria-pressed={period === x.key} onClick={() => setPeriod(x.key)}>{x.label}</button>
            ))}
          </div>
          <button type="button" className="rl-btn line" onClick={() => download('church')}>
            <i className="fas fa-download" aria-hidden="true"></i> Download
          </button>
        </div>
      </header>

      <JoyCard
        actorId={actorId}
        scope="reports"
        period={period}
        title={`Joy’s summary · ${p ? p.label : PERIODS.find((x) => x.key === period).label}`}
        placeholder="Ask about these numbers, e.g. How many joined last month?"
        chips={CHIPS.reports}
        onAsk={ask}
        reloadKey={reload}
      />

      {error && (
        <div className="rl-error" role="alert">
          <i className="fas fa-triangle-exclamation" aria-hidden="true"></i>{error}
          <button type="button" className="rl-btn sm" onClick={() => setReload((n) => n + 1)}>Try again</button>
        </div>
      )}

      <div className="rl-two">
        <div className="rl-kgrid">
          {!f ? Array.from({ length: 6 }, (_, i) => <div key={i} className="rl-card rl-skel" style={{ height: 150 }}></div>) : (
            <>
              <button type="button" className="rl-card rl-kpi" onClick={() => open('user-management')} disabled={!first('user-management')}>
                <span className="rl-kic"><i className="fas fa-users" aria-hidden="true"></i></span>
                <span className="rl-kv">{f.people.total.toLocaleString('en-US')}</span>
                <span className="rl-kl">People with an account</span>
                <span className="rl-ks"><b className={f.people.newInPeriod ? 'up' : ''}>+{f.people.newInPeriod}</b> {p.short}{p.key !== 'all' && <Delta before={f.people.newBefore} label={p.prevShort} />}</span>
              </button>
              <button type="button" className="rl-card rl-kpi" onClick={() => open('user-management')} disabled={!first('user-management')}>
                <span className="rl-kic"><i className="fas fa-user-check" aria-hidden="true"></i></span>
                <span className="rl-kv">{f.people.verified.toLocaleString('en-US')}</span>
                <span className="rl-kl">Verified</span>
                <span className="rl-meter" role="img" aria-label={`${f.people.verifiedPct}% verified`}><span style={{ width: `${f.people.verifiedPct}%` }}></span></span>
                <span className="rl-ks">{f.people.verifiedPct}% of everyone</span>
              </button>
              <button type="button" className="rl-card rl-kpi" onClick={() => open('user-management')} disabled={!first('user-management')}>
                <span className="rl-kic" style={f.people.waiting ? { background: 'var(--rl-warn-bg)', color: 'var(--rl-warn)' } : undefined}><i className="fas fa-user-clock" aria-hidden="true"></i></span>
                <span className="rl-kv">{f.people.waiting}</span>
                <span className="rl-kl">Waiting to be verified</span>
                <span className="rl-ks">{f.people.waiting ? (first('user-management') ? 'Review them →' : `Oldest: ${plural(f.waitingOldest[0]?.days || 0, 'day')}`) : 'Nobody is waiting'}</span>
              </button>
              <button type="button" className="rl-card rl-kpi" onClick={() => open('events-management', 'events')} disabled={!first('events-management', 'events')}>
                <span className="rl-kic"><i className="fas fa-calendar-days" aria-hidden="true"></i></span>
                <span className="rl-kv">{f.events.upcoming}</span>
                <span className="rl-kl">Upcoming events</span>
                <span className="rl-ks">{f.events.next ? `${f.events.next.title}, ${shortDay(f.events.next.date)}: ${f.events.next.registered} registered` : `${f.events.active} active in all`}</span>
              </button>
              <button type="button" className="rl-card rl-kpi" onClick={() => open('praise-worship', 'weekly-schedule')} disabled={!first('praise-worship', 'weekly-schedule')}>
                <span className="rl-kic"><i className="fas fa-music" aria-hidden="true"></i></span>
                <span className="rl-kv">{f.worship.inPeriod}</span>
                <span className="rl-kl">Worship schedules {p.short}</span>
                <span className="rl-ks">{plural(f.worship.upcoming, 'more')} planned ahead</span>
              </button>
              <button type="button" className="rl-card rl-kpi" onClick={() => open('community-hub')} disabled={!first('community-hub')}>
                <span className="rl-kic"><i className="fas fa-comments" aria-hidden="true"></i></span>
                <span className="rl-kv">{f.community.postsInPeriod}</span>
                <span className="rl-kl">Community posts {p.short}</span>
                <span className="rl-ks">{f.community.posts} live in all{f.visitors ? ` · ${plural(f.visitors.inPeriod, 'visit request')}` : ''}</span>
              </button>
            </>
          )}
        </div>

        <section className="rl-card rl-pad" aria-label="Needs you">
          <div className="rl-cardhead">
            <h2 className="rl-h2">Needs you</h2>
            {f && <span className={`rl-pill ${needs.length ? 'soon' : 'ok'}`}>{needs.length ? plural(needs.length, 'thing') : 'All clear'}</span>}
          </div>
          {!f ? <div className="rl-skel" style={{ height: 220 }}></div> : needs.length === 0 ? (
            <div className="rl-allclear"><i className="fas fa-circle-check" aria-hidden="true"></i> Nothing is waiting for you right now.</div>
          ) : needs.map((n) => (
            <button key={n.key} type="button" className="rl-need" onClick={n.go}>
              <span className={`rl-nic ${n.tone}`}><i className={`fas ${n.icon}`} aria-hidden="true"></i></span>
              <span><b>{n.title}</b><small>{n.where}</small></span>
              <i className="fas fa-chevron-right" aria-hidden="true"></i>
            </button>
          ))}
        </section>
      </div>

      <div className="rl-half">
        <section className="rl-card rl-pad" aria-label="People by role">
          <div className="rl-cardhead">
            <h2 className="rl-h2">People by role</h2>
            {f && <span>{plural(f.people.total, 'account')}</span>}
          </div>
          {!f ? <div className="rl-skel" style={{ height: 230 }}></div> : (
            <div role="list">
              {roles.map((r) => (
                <div key={r.name} className="rl-rrow" role="listitem">
                  <span title={r.name}>{r.name}</span>
                  <span className="rl-track rl-tip" tabIndex={0} data-tip={`${r.name}: ${r.count} (${r.pct}%)`} aria-label={`${r.name}: ${r.count}, ${r.pct} percent`}>
                    <span style={{ width: `${Math.max(1.5, (r.count / maxRole) * 100)}%` }}></span>
                  </span>
                  <span><b>{r.count}</b><small>{r.pct}%</small></span>
                </div>
              ))}
              {f.ministries.length > 0 && (
                <p className="rl-note">Largest ministries: {f.ministries.slice(0, 4).map((m) => `${m.name} (${m.count})`).join(', ')}.</p>
              )}
            </div>
          )}
        </section>

        <section className="rl-card rl-pad" aria-label="New accounts by month">
          <div className="rl-cardhead">
            <h2 className="rl-h2">New accounts by month</h2>
            {f && <span>Last {f.months.length} months</span>}
          </div>
          {!f ? <div className="rl-skel" style={{ height: 230 }}></div> : (
            <>
              <div className="rl-cols" role="img" aria-label={`New accounts: ${f.months.map((m) => `${m.label} ${m.count}`).join(', ')}`}>
                {f.months.map((m) => (
                  <div key={m.key} className={`rl-col rl-tip ${m.current ? 'now' : ''}`} tabIndex={0} data-tip={`${m.label}${m.current ? ' so far' : ''}: ${m.count}`}>
                    <b>{m.count}</b>
                    <span style={{ height: `${(m.count / maxMonth) * 150}px` }}></span>
                  </div>
                ))}
              </div>
              <div className="rl-xlabels" aria-hidden="true">
                {f.months.map((m) => <span key={m.key}>{m.label}{m.current ? ' (so far)' : ''}</span>)}
              </div>
              <p className="rl-note">The lighter column is this month, still going.</p>
            </>
          )}
        </section>
      </div>

      {f && (a || f.giving) && (
        <div className="rl-half">
          {a && (
            <section className="rl-card rl-pad" aria-label="Attendance">
              <div className="rl-cardhead">
                <h2 className="rl-h2">Attendance</h2>
                <span>{a.services ? `${plural(a.services, 'service')} ${p.key === 'all' ? 'in the last 12 months' : p.short}` : 'No services marked'}</span>
              </div>
              <div className="rl-stat3">
                <div><b>{a.present}</b><span>Present</span></div>
                <div><b>{a.late}</b><span>Late</span></div>
                <div><b>{a.absent}</b><span>Absent</span></div>
                <div><b>{a.excused}</b><span>Excused</span></div>
              </div>
              <p className="rl-note">
                {a.services ? <>About <b>{a.avgPerService}</b> people a service{a.prevAvgPerService !== null && a.prevServices ? <>, against {a.prevAvgPerService} in {p.prevShort}</> : ''}.</> : 'Nothing was marked in this period.'}
                {' '}<button type="button" className="rl-link" onClick={() => download('register')}>Download the register</button>
              </p>
            </section>
          )}
          {f.giving ? (
            <section className="rl-card rl-pad" aria-label="Giving">
              <div className="rl-cardhead">
                <h2 className="rl-h2">Giving</h2>
                <span>Confirmed gifts, {p.short}</span>
              </div>
              <div className="rl-stat3" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
                <div><b>{peso(f.giving.confirmedTotal)}</b><span>Confirmed</span></div>
                <div><b>{f.giving.gifts}</b><span>Gifts</span></div>
                <div><b>{f.giving.pending}</b><span>To confirm</span></div>
              </div>
              {f.giving.funds.length > 0 && (
                <div className="rl-funds">
                  {f.giving.funds.map((x) => <div key={x.fund}><span>{x.fund}</span><b>{peso(x.amount)}</b></div>)}
                </div>
              )}
              {f.giving.prevTotal !== null && <p className="rl-note">{peso(f.giving.prevTotal)} in {p.prevShort}.</p>}
            </section>
          ) : (
            <section className="rl-card rl-pad" aria-label="Ministries">
              <div className="rl-cardhead">
                <h2 className="rl-h2">Ministries</h2>
                <span>Active members in each</span>
              </div>
              <div className="rl-funds">
                {f.ministries.slice(0, 8).map((m) => <div key={m.name}><span>{m.name}</span><b>{m.count}</b></div>)}
                {!f.ministries.length && <span className="rl-muted">No ministries yet.</span>}
              </div>
            </section>
          )}
        </div>
      )}

      <section className="rl-card rl-pad" aria-label="Get it as a file">
        <div className="rl-cardhead">
          <div>
            <h2 className="rl-h2">Get it as a file</h2>
            <span className="rl-muted" style={{ fontSize: 13 }}>PDF, Word, Excel or CSV. Every download is written to the Audit Log.</span>
          </div>
        </div>
        <div className="rl-dgrid">
          <button type="button" className="rl-dl" onClick={() => download('church')}>
            <b>Church report <span className="rl-pill soon">Joy writes it</span></b>
            <span>People, attendance{isAdmin ? ', giving' : ''} and events for the period, with Joy’s words you can edit.</span>
            <span className="rl-fmts"><span className="rl-fmt">PDF</span><span className="rl-fmt">Word</span><span className="rl-fmt">Excel</span><span className="rl-fmt">CSV</span></span>
          </button>
          <button type="button" className="rl-dl" onClick={() => download('directory')}>
            <b>Member directory</b>
            <span>Everyone by role and ministry.{isAdmin ? ' Email and phone only when you tick them.' : ''}</span>
            <span className="rl-fmts"><span className="rl-fmt">Excel</span><span className="rl-fmt">PDF</span><span className="rl-fmt">Word</span><span className="rl-fmt">CSV</span></span>
          </button>
          <button type="button" className="rl-dl" onClick={() => download('register')}>
            <b>Attendance register</b>
            <span>Every person against every service of a month, with totals.</span>
            <span className="rl-fmts"><span className="rl-fmt">Excel</span><span className="rl-fmt">PDF</span><span className="rl-fmt">Word</span><span className="rl-fmt">CSV</span></span>
          </button>
          {isSuper && canOpen?.('audit-logs') ? (
            <button type="button" className="rl-dl" onClick={() => go('audit-logs')}>
              <b>Audit log</b>
              <span>Who did what and when. Opens Audit Logs, where you pick the dates first.</span>
              <span className="rl-fmts"><span className="rl-fmt">PDF</span><span className="rl-fmt">Excel</span><span className="rl-fmt">Word</span><span className="rl-fmt">CSV</span></span>
            </button>
          ) : (
            <button type="button" className="rl-dl" onClick={() => ask({ text: 'Write the monthly report', mode: 'report' })}>
              <b>Ask Joy to write it</b>
              <span>Joy drafts the report in a few seconds; you read it, change it and download it.</span>
              <span className="rl-fmts"><span className="rl-fmt">PDF</span><span className="rl-fmt">Word</span></span>
            </button>
          )}
        </div>
      </section>

      <AskJoyDrawer
        open={joyOpen}
        onClose={() => setJoyOpen(false)}
        actorId={actorId}
        scopes={isSuper ? ['reports', 'audit', 'cloud'] : ['reports']}
        scope={joyScope}
        setScope={setJoyScope}
        pending={pending}
        period={period}
        days={7}
        go={(id) => open(id)}
        onDraft={(draft) => { setJoyOpen(false); setDl({ kind: 'church', draft, period: draft.period?.key || period, nonce: Date.now() }); }}
      />
      <DownloadDialog
        open={!!dl}
        onClose={() => setDl(null)}
        actorId={actorId}
        userName={userName}
        kinds={kinds}
        initial={dl}
        isAdmin={isAdmin}
      />
    </div>
  );
}
