'use client';

// Dashboard > First-time Visitors (Admins, Super Admins and the Head Usher):
// what visitors sent from "Plan Your First Visit" on the homepage - a seat
// saved at a gathering, or a question for the church office. The coming
// gatherings first (who to look out for), then each request, to call, text
// or email, and mark contacted, welcomed or closed, with a note for the team.
// /api/visit-requests checks the role; refreshed while the page is open.

import { useCallback, useMemo, useState } from 'react';
import { useSmartPoll, POLL_MS } from '@/lib/pollingConfig';
import { VISIT_STATUSES, isEmail, gatheringDay } from '@/lib/visitRequests';
import './visitRequests.css';

const TZ = 'Asia/Manila';
const todayYmd = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
const TABS = [{ key: 'new', label: 'New' }, { key: 'contacted', label: 'Contacted' }, { key: 'welcomed', label: 'Welcomed' }, { key: 'all', label: 'All' }];
const STATUS_TONE = { new: 'gold', contacted: 'blue', welcomed: 'green', closed: 'grey' };

function ago(iso) {
  const mins = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  if (mins < 24 * 60) return `${Math.round(mins / 60)}h ago`;
  return new Date(iso).toLocaleDateString('en-US', { timeZone: TZ, month: 'short', day: 'numeric' });
}
const telOf = (c) => String(c || '').replace(/[^\d+]/g, '');

/**
 * @param {string}   actorId    the signed-in account
 * @param {boolean}  active     the page is open (refreshes only then)
 * @param {Function} showToast  the dashboard's toast: (message, type)
 */
export default function VisitRequests({ actorId, active, showToast }) {
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const [needsMigration, setNeedsMigration] = useState(false);
  const [tab, setTab] = useState('new');
  const [notes, setNotes] = useState({}); // id -> the note being typed
  const [busy, setBusy] = useState(null);

  const load = useCallback(async () => {
    if (!actorId) return;
    try {
      const res = await fetch(`/api/visit-requests?actorId=${encodeURIComponent(actorId)}`, { cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        setNeedsMigration(json.code === 'NEEDS_MIGRATION');
        throw new Error(json.message || 'The visit requests could not be loaded.');
      }
      setList(json.data || []);
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }, [actorId]);
  useSmartPoll(load, POLL_MS.visitRequests, { enabled: !!active && !!actorId });

  const update = async (r, changes, done) => {
    setBusy(r.id);
    try {
      const res = await fetch('/api/visit-requests', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actorId, id: r.id, ...changes }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) throw new Error(json.message || 'That change could not be saved.');
      setList((l) => l.map((x) => (x.id === r.id ? json.data : x)));
      if (done) showToast?.(done, 'success');
    } catch (e) {
      showToast?.(`❌ ${e.message}`, 'error');
    } finally {
      setBusy(null);
    }
  };

  const today = todayYmd();
  const counts = useMemo(() => {
    const c = { new: 0, contacted: 0, welcomed: 0, all: (list || []).length };
    (list || []).forEach((r) => { if (c[r.status] !== undefined) c[r.status] += 1; });
    return c;
  }, [list]);
  // The coming gatherings: who to look out for, and how many.
  const coming = useMemo(() => {
    const groups = {};
    (list || []).filter((r) => r.kind === 'seat' && r.serviceDate >= today && r.status !== 'closed').forEach((r) => {
      const k = `${r.serviceDate}|${r.serviceTime}|${r.serviceName}`;
      if (!groups[k]) groups[k] = { key: k, date: r.serviceDate, time: r.serviceTime, name: r.serviceName, visitors: [], people: 0, kids: false };
      groups[k].visitors.push(r);
      groups[k].people += r.people;
      groups[k].kids = groups[k].kids || r.kids;
    });
    return Object.values(groups).sort((a, b) => a.date.localeCompare(b.date));
  }, [list, today]);
  const shown = (list || []).filter((r) => (tab === 'all' ? true : r.status === tab));

  return (
    <div className="vr">
      <header className="vr-top">
        <div>
          <h2>First-time Visitors</h2>
          <p>From &ldquo;Plan Your First Visit&rdquo; on the homepage: seats saved, and questions for the office.</p>
        </div>
        <button type="button" className="vr-btn" onClick={load}><i className="fas fa-rotate" aria-hidden="true"></i> Refresh</button>
      </header>

      {error ? (
        <div className="vr-card vr-notice" role="alert">
          <i className={`fas ${needsMigration ? 'fa-database' : 'fa-cloud-arrow-down'}`} aria-hidden="true"></i>
          <div><b>{needsMigration ? 'One step left: set up the database' : 'The requests did not load'}</b><p>{error}</p></div>
          <button type="button" className="vr-btn" onClick={load}>Try again</button>
        </div>
      ) : list === null ? (
        <div className="vr-skel" aria-label="Loading"><span></span><span></span><span></span></div>
      ) : (
        <>
          {coming.length > 0 && (
            <section className="vr-card" aria-labelledby="vr-coming-h">
              <h3 id="vr-coming-h" className="vr-h3">Coming soon</h3>
              <ul className="vr-coming">
                {coming.map((g) => (
                  <li key={g.key}>
                    <span className="vr-date"><small>{gatheringDay(g.date).split(',')[0].toUpperCase()}</small><b>{Number(g.date.slice(8))}</b></span>
                    <span className="vr-coming-t">
                      <b>{g.name} · {gatheringDay(g.date, true)}, {g.time}</b>
                      <small>{g.visitors.map((v) => v.name).join(', ')}</small>
                    </span>
                    <span className="vr-chip gold">{g.people} {g.people === 1 ? 'guest' : 'guests'}{g.kids ? ' · children' : ''}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="vr-tabs" role="tablist" aria-label="Requests by status">
            {TABS.map((t) => (
              <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}>
                {t.label}<span>{counts[t.key]}</span>
              </button>
            ))}
          </div>

          {shown.length === 0 ? (
            <div className="vr-empty">
              <i className="fas fa-user-plus" aria-hidden="true"></i>
              <p>{tab === 'new' ? 'No new requests. When a visitor saves a seat or asks a question, it shows here and you get a notification.' : 'Nothing here yet.'}</p>
            </div>
          ) : (
            <ul className="vr-list">
              {shown.map((r) => {
                const email = isEmail(r.contact);
                const note = notes[r.id] ?? r.note;
                return (
                  <li key={r.id} className={`vr-card vr-item is-${r.status}`}>
                    <div className="vr-item-top">
                      <span className="vr-ic" aria-hidden="true"><i className={`fas ${r.kind === 'seat' ? 'fa-chair' : 'fa-circle-question'}`}></i></span>
                      <span className="vr-who">
                        <b>{r.name}</b>
                        <small>{r.kind === 'seat' ? 'Saved a seat' : 'Asked a question'} · {ago(r.createdAt)}</small>
                      </span>
                      <span className={`vr-chip ${STATUS_TONE[r.status]}`}>{VISIT_STATUSES.find((s) => s.key === r.status)?.label}</span>
                    </div>

                    {r.kind === 'seat' ? (
                      <p className="vr-what">
                        <i className="fas fa-church" aria-hidden="true"></i>
                        {r.serviceName} · {gatheringDay(r.serviceDate, true)}, {r.serviceTime} · {r.people} {r.people === 1 ? 'guest' : 'guests'}{r.kids ? ', with children' : ''}
                        {r.serviceDate < today && <span className="vr-chip grey">Past</span>}
                      </p>
                    ) : (
                      <blockquote className="vr-q">{r.question}</blockquote>
                    )}

                    <div className="vr-contact">
                      <span className="vr-contact-v"><i className={`fas ${email ? 'fa-envelope' : 'fa-phone'}`} aria-hidden="true"></i>{r.contact}</span>
                      <span className="vr-contact-acts">
                        {email ? (
                          <a className="vr-btn is-small" href={`mailto:${r.contact}?subject=${encodeURIComponent('Your visit to our church')}`}>Email</a>
                        ) : (
                          <>
                            <a className="vr-btn is-small" href={`tel:${telOf(r.contact)}`}>Call</a>
                            <a className="vr-btn is-small" href={`sms:${telOf(r.contact)}`}>Text</a>
                          </>
                        )}
                        <button type="button" className="vr-btn is-small" onClick={async () => {
                          try { await navigator.clipboard.writeText(r.contact); showToast?.('Copied', 'success'); } catch { showToast?.('Could not copy', 'warning'); }
                        }}>Copy</button>
                      </span>
                    </div>

                    <div className="vr-status" role="group" aria-label={`Status for ${r.name}`}>
                      {VISIT_STATUSES.map((s) => (
                        <button key={s.key} type="button" aria-pressed={r.status === s.key} disabled={busy === r.id || r.status === s.key}
                          onClick={() => update(r, { status: s.key }, `${r.name}: ${s.label.toLowerCase()}`)}>
                          {s.label}
                        </button>
                      ))}
                    </div>

                    <div className="vr-note">
                      <input type="text" value={note} maxLength={500} placeholder="A note for the team (e.g. called, coming with 2 kids)"
                        aria-label={`Note about ${r.name}`} onChange={(e) => setNotes((n) => ({ ...n, [r.id]: e.target.value }))} />
                      {note !== r.note && (
                        <button type="button" className="vr-btn is-primary is-small" disabled={busy === r.id}
                          onClick={() => update(r, { note }, 'Note saved').then(() => setNotes((n) => { const x = { ...n }; delete x[r.id]; return x; }))}>
                          Save
                        </button>
                      )}
                    </div>
                    {r.handledBy && <small className="vr-by">Last updated by {r.handledBy}{r.handledAt ? `, ${ago(r.handledAt)}` : ''}</small>}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
