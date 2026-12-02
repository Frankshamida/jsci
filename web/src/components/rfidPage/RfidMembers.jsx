'use client';

// Events RFID > Members: church members' own cards. The tap pad (passed in),
// what Joy noticed, recent member taps, and every member with their card.

import { memo, useDeferredValue, useMemo, useRef, useState } from 'react';
import { formatUid, normalizeUid } from '@/lib/rfid';
import { memberFacts, memberNotes, manilaTime, shortDate, tapResult } from '@/lib/rfidInsights';
import { JOY_IMG, RowMenu, initials } from './parts';

const PAGE = 100;
const DAY = 86400000;

function lastTap(card) {
  if (!card?.last_seen_at) return { label: 'Never', tone: 'idle' };
  const age = Date.now() - Date.parse(card.last_seen_at);
  const when = age < DAY && new Date(card.last_seen_at).toDateString() === new Date().toDateString()
    ? `Today · ${manilaTime(card.last_seen_at)}`
    : shortDate(card.last_seen_at);
  return { label: when, tone: age <= 7 * DAY ? 'ok' : age > 28 * DAY ? 'warn' : 'idle' };
}

const MemberRow = memo(function MemberRow({ m, armed, onAction, up }) {
  const tap = lastTap(m.card);
  return (
    <tr className={armed ? 'armed' : ''}>
      <td className="c-person">
        <div className="rp-person">
          <span className="rp-av" aria-hidden="true">{initials(m.name)}</span>
          <span><b>{m.name}</b><small>{m.user.ministry || m.user.role || 'Member'}</small></span>
        </div>
      </td>
      <td className="c-more" data-label="Card">
        {m.active ? <span className="rp-uid">{formatUid(m.card.uid)}{m.cards.filter((c) => c.is_active).length > 1 ? ` +${m.cards.filter((c) => c.is_active).length - 1}` : ''}</span>
          : m.card ? <span className="rp-pill bad">Marked lost</span>
            : <span className="rp-pill warn">No card yet</span>}
      </td>
      <td className="c-more" data-label="Last tap">
        {m.card ? <span className={`rp-pill ${tap.tone}`}>{tap.label}</span> : <span className="rp-pill idle">—</span>}
      </td>
      <td className="c-acts">
        <div className="rp-actions">
          {armed ? (
            <button type="button" className="rp-btn gold rp-sm" onClick={() => onAction('cancel-link', m)}>
              <span className="rp-spin"></span> Waiting for a tap
            </button>
          ) : !m.active ? (
            <button type="button" className="rp-btn gold rp-sm" onClick={() => onAction('link', m)}>
              <i className="fas fa-link"></i>Link a card
            </button>
          ) : null}
          {m.card && !armed && (
            <RowMenu
              label={`More for ${m.name}`}
              up={up}
              items={[
                m.active && { label: 'Link another card', icon: 'fa-link', onClick: () => onAction('link', m) },
                m.card.is_active
                  ? { label: 'Mark the card lost', icon: 'fa-ban', onClick: () => onAction('lost', m) }
                  : { label: 'Make the card work again', icon: 'fa-rotate-left', onClick: () => onAction('active', m) },
                'sep',
                { label: 'Remove the card', icon: 'fa-trash', danger: true, onClick: () => onAction('remove', m) },
              ]}
            />
          )}
        </div>
      </td>
    </tr>
  );
});

function RfidMembers({ rows, loading, scans, pad, armedId, filter, onFilter, onRefresh, onAskJoy, onExport, onAction }) {
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const listRef = useRef(null);
  const q = useDeferredValue(search).trim().toLowerCase();

  const facts = useMemo(() => memberFacts(rows, scans), [rows, scans]);
  const notes = useMemo(() => memberNotes(facts), [facts]);
  const recent = useMemo(() => scans.slice(0, 6), [scans]);

  const counts = { all: facts.total, nocard: facts.noCard.length, quiet: facts.quiet.length, lost: facts.lost.length };
  const list = useMemo(() => {
    const base = filter === 'nocard' ? facts.noCard : filter === 'quiet' ? facts.quiet : filter === 'lost' ? facts.lost : rows;
    if (!q) return base;
    const qUid = normalizeUid(q);
    return base.filter((m) => `${m.name} ${m.user.email || ''} ${m.user.ministry || ''}`.toLowerCase().includes(q)
      || (qUid && m.cards.some((c) => normalizeUid(c.uid).includes(qUid))));
  }, [filter, facts, rows, q]);
  const visible = list.slice(0, limit);
  const pct = facts.total ? Math.round((facts.withCard.length / facts.total) * 100) : 0;

  const showFilter = (f) => {
    onFilter(f);
    setLimit(PAGE);
    requestAnimationFrame(() => listRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

  return (
    <>
      <section className="rp-card rp-kpis" aria-label="Member cards at a glance">
        <div className="rp-kpi"><span className="rp-lbl">Members</span><b>{facts.total}</b><span>active accounts</span></div>
        <div className="rp-kpi"><span className="rp-lbl">Have a card</span><b>{facts.withCard.length}<small>{pct}%</small></b><span>linked and working</span></div>
        <div className="rp-kpi"><span className="rp-lbl">Still need one</span><b className={facts.noCard.length ? 'warn' : ''}>{facts.noCard.length}</b><span>no working card</span></div>
        <div className="rp-kpi"><span className="rp-lbl">Tapped this week</span><b className="ok">{facts.thisWeek.length}</b><span>{facts.lastTap ? `last ${shortDate(facts.lastTap)} · ${manilaTime(facts.lastTap)}` : 'no taps yet'}</span></div>
      </section>

      <div className="rp-split">
        {pad}
        <div className="rp-side">
          <section className="rp-card rp-joy" aria-label="Joy noticed">
            <div className="rp-joy-head">
              <img src={JOY_IMG} alt="Joy" />
              <div><h3>Joy noticed</h3><span>From member cards and their taps</span></div>
            </div>
            <ul className="rp-notes">
              {notes.map((n) => (
                <li key={n.text}>
                  <span>{n.text}</span>
                  {n.filter && n.filter !== filter && <button type="button" className="rp-linkbtn" onClick={() => showFilter(n.filter)}>Show</button>}
                </li>
              ))}
            </ul>
            <button type="button" className="rp-linkbtn" onClick={() => onAskJoy()}>Ask Joy a question<i className="fas fa-arrow-right"></i></button>
          </section>

          <section className="rp-card rp-side-card" aria-label="Recent member taps">
            <div className="rp-side-head"><h3>Recent taps</h3><span>Member cards only</span></div>
            {recent.length === 0 ? <p className="rp-taps-empty">No member cards tapped yet.</p> : (
              <ul className="rp-taps">
                {recent.map((s) => {
                  const res = tapResult(s.result);
                  const who = s.users ? `${s.users.firstname || ''} ${s.users.lastname || ''}`.trim() : 'Unknown card';
                  return (
                    <li key={s.id || `${s.uid}-${s.scanned_at}`}>
                      <time>{manilaTime(s.scanned_at)}</time>
                      <span className="who"><b>{who}</b><code>{shortDate(s.scanned_at)} · {formatUid(s.uid)}</code></span>
                      <span className={`rp-pill ${res.tone}`}>{s.result === 'unknown' ? 'Not linked' : res.label}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>

      <section className="rp-card rp-list" aria-label="Members and their cards" data-rp-list ref={listRef} style={{ scrollMarginTop: 16 }}>
        <div className="rp-list-head">
          <h3>Members and their cards</h3>
          <div className="rp-seg" role="group" aria-label="Show">
            {[['all', 'All'], ['nocard', 'No card'], ['quiet', 'Not seen in 4 weeks'], ['lost', 'Marked lost']].map(([k, label]) => (
              <button key={k} type="button" className={filter === k ? 'on' : ''} aria-pressed={filter === k} onClick={() => { onFilter(k); setLimit(PAGE); }}>
                {label} <em>{counts[k]}</em>
              </button>
            ))}
          </div>
          <label className="rp-search">
            <i className="fas fa-magnifying-glass" aria-hidden="true"></i>
            <input
              type="search"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setLimit(PAGE); }}
              placeholder="Search name, ministry or card number"
              aria-label="Search members"
              autoComplete="new-password"
              data-lpignore="true"
              data-form-type="other"
            />
          </label>
          <button type="button" className="rp-btn line rp-sm" onClick={() => onExport({ kind: 'members', filter })} disabled={!list.length}>
            <i className="fas fa-download"></i>Export
          </button>
          {onRefresh && (
            <button type="button" className="rp-btn icon rp-sm" onClick={onRefresh} disabled={loading} aria-label="Refresh the cards" title="Refresh">
              <i className={`fas fa-rotate ${loading ? 'fa-spin' : ''}`}></i>
            </button>
          )}
        </div>
        {loading && !rows.length ? (
          <p className="rp-empty"><span className="rp-spin"></span> Loading members…</p>
        ) : !list.length ? (
          <p className="rp-empty">{rows.length ? 'Nobody matches.' : 'No members loaded yet.'}</p>
        ) : (
          <table className="rp-table">
            <thead>
              <tr><th scope="col">Member</th><th scope="col">Card</th><th scope="col">Last tap</th><th scope="col"><span className="rp-sr">Actions</span></th></tr>
            </thead>
            <tbody>
              {visible.map((m, i) => (
                <MemberRow key={m.user.id} m={m} armed={armedId === m.user.id} onAction={onAction} up={visible.length > 4 && i >= visible.length - 2} />
              ))}
            </tbody>
          </table>
        )}
        <div className="rp-list-foot">
          <span>{list.length > visible.length ? `Showing ${visible.length} of ${list.length}` : `${list.length} ${list.length === 1 ? 'member' : 'members'}`}</span>
          {list.length > visible.length && <button type="button" className="rp-btn rp-sm" onClick={() => setLimit((n) => n + PAGE)}>Show more</button>}
        </div>
      </section>
    </>
  );
}

export default memo(RfidMembers);
