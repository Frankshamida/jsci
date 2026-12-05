'use client';

import { useEffect, useState } from 'react';
import PawShell, { roleWord } from './PawShell';
import { Alert, Empty, Pill, DateBlock } from './parts';
import { usePawMonth, pawCall, pawChanged, thisMonth, addMonths, monthLabel, longDay, shortDay, daysBetween, nk, firstName, PART_LABEL } from './pawClient';

// ============================================================
// MY SCHEDULE - everything about your availability.
//   My Sundays   each Sunday: serving, resting, excused; "Can't make it"
//                files an excuse (any coming Sunday, even one you lead) or
//                asks for a sub, right in the row.
//   My requests  every excuse and sub request, and where it stands.
//   Open subs    requests you can take: you hold that part and are free.
//   Sundays I lead  (Song Leaders) the excuses and sub requests on the
//                Sundays you lead: approve or decline them, and their history.
// ============================================================

const LATE_DAYS = 14;
const ALL_PARTS = ['Song Leader', 'Backup Singer', 'Keyboard', 'Guitarist', 'Bass', 'Drummer', 'Dancer', 'Lyrics', 'Media Live', 'Technical'];
const ACTIVE_SUB = ['Pending Admin', 'Open for Sub'];
const SUB_WORD = { 'Pending Admin': 'Waiting for approval', 'Open for Sub': 'Open: the team can take it', Accepted: 'Covered', Rejected: 'Not approved' };
const EXCUSE_WORD = { Pending: 'Waiting', Approved: 'Approved', Rejected: 'Not approved' };

function Tracker({ e, onTakeBack, busy }) {
  const decided = e.status === 'Approved'
    ? <li className="done">Approved{e.reviewedBy ? ` by ${e.reviewedBy}` : ''}. You were told in your bell.{e.adminNote ? ` "${e.adminNote}"` : ''}</li>
    : e.status === 'Rejected'
      ? <li className="bad">Not approved{e.reviewedBy ? ` by ${e.reviewedBy}` : ''}. You stay on the lineup.{e.adminNote ? ` "${e.adminNote}"` : ''}</li>
      : <li className="now">Waiting for the Song Leader, the Schedule Plotter or an admin to decide</li>;
  return (
    <div>
      <p className="pw-tr-h"><b>Excuse for {shortDay(e.date)}:</b> {e.reason || 'No reason given'}</p>
      <ol className="pw-track">
        <li className="done">Filed {e.createdAt ? new Date(e.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : ''}{e.late ? ' · marked Late notice' : ''}</li>
        <li className="done">That Sunday&apos;s Song Leader, the Schedule Plotter and admins were told right away</li>
        {decided}
      </ol>
      {e.status === 'Pending' && <div className="pw-btns"><button type="button" className="pw-btn sec sm" disabled={busy} onClick={() => onTakeBack(e)}>Take back</button></div>}
    </div>
  );
}

export default function MyScheduleView({ nav, onOpen, onBellChanged, showToast }) {
  const [tab, setTab] = useState(nav?.tab || 'calendar');
  const [month, setMonth] = useState(() => (nav?.date ? nav.date.slice(0, 7) : thisMonth()));
  const [formFor, setFormFor] = useState(nav?.date || null);
  const [kind, setKind] = useState('excuse');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [thanks, setThanks] = useState({});
  const [notes, setNotes] = useState({});
  const [learn, setLearn] = useState(null);
  const { data, error, loading } = usePawMonth(month);

  useEffect(() => {
    if (nav?.tab) setTab(nav.tab);
    if (nav?.date) { setMonth(nav.date.slice(0, 7)); setFormFor(nav.date); setKind('excuse'); }
  }, [nav?.at]); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = data && data.month === month ? data : null;
  const me = shown?.me;

  const run = async (fn, okTone = 'success') => {
    setBusy(true);
    try {
      const json = await fn();
      showToast?.(json.message, okTone);
      pawChanged();
      return true;
    } catch (err) {
      showToast?.(err.message, 'danger');
      return false;
    } finally {
      setBusy(false);
    }
  };
  const file = async (date, onLineup) => {
    if (!reason.trim()) return;
    const done = await run(() => (kind === 'sub' && onLineup
      ? pawCall('/api/paw/subs', { method: 'POST', body: { scheduleId: onLineup.scheduleId, roleType: onLineup.roleType, reason } })
      : pawCall('/api/paw/excuses', { method: 'POST', body: { date, reason } })));
    if (done) { setFormFor(null); setReason(''); }
  };
  const takeBack = (e) => run(() => pawCall(`/api/paw/excuses?id=${encodeURIComponent(e.id)}`, { method: 'DELETE' }));
  const cancelSub = (s) => run(() => pawCall(`/api/paw/subs?id=${encodeURIComponent(s.id)}`, { method: 'DELETE' }));
  const takeSub = (s) => run(() => pawCall('/api/paw/subs', { method: 'PUT', body: { id: s.id, action: 'accept' } }));
  const sendThanks = (s) => run(() => pawCall('/api/paw/subs', { method: 'PUT', body: { id: s.id, action: 'thank', message: thanks[s.id] || '' } }));
  const saveLearn = (parts) => run(() => pawCall('/api/paw/learn', { method: 'PUT', body: { parts } }));
  // Song Leaders decide excuses and sub requests on the Sundays they lead.
  const decideExcuse = (e, approve) => run(() => pawCall('/api/paw/excuses', { method: 'PUT', body: { id: e.id, decision: approve ? 'approve' : 'reject', note: notes[e.id] || '' } }));
  const decideSub = (s, approve) => run(() => pawCall('/api/paw/subs', { method: 'PUT', body: { id: s.id, action: approve ? 'approve' : 'reject', note: notes[s.id] || '' } }));
  const noteBox = (id) => (
    <input className="pw-input" maxLength={300} placeholder="Note to them (optional)" aria-label="Note to them (optional)"
      value={notes[id] || ''} onChange={(ev) => setNotes((n) => ({ ...n, [id]: ev.target.value }))} />
  );

  const monthNav = (
    <div className="pw-monthnav">
      <button type="button" className="pw-iconbtn" onClick={() => setMonth((m) => addMonths(m, -1))} aria-label="Previous month"><i className="fas fa-chevron-left"></i></button>
      <span>{monthLabel(month)}</span>
      <button type="button" className="pw-iconbtn" onClick={() => setMonth((m) => addMonths(m, 1))} aria-label="Next month"><i className="fas fa-chevron-right"></i></button>
    </div>
  );

  let body = null;
  if (!shown) {
    body = loading ? <div className="pw-loading"><span className="pw-spin" /> Loading…</div> : <Empty icon="fa-wifi">{error || 'Could not load your schedule.'}</Empty>;
  } else if (tab === 'calendar') {
    const dates = [...new Set([...shown.sundays, ...shown.lineups.map((l) => l.date)])].sort();
    const ROLE_TYPE = (part) => (part === 'Song Leader' ? 'Song Leader' : part === 'Backup Singer' ? 'Backup Singer' : part === 'Dancer' ? 'Dancer'
      : ['Keyboard', 'Guitarist', 'Bass', 'Drummer'].includes(part) ? 'Instrumentalist' : 'Media');
    const learning = learn ?? me.learn ?? [];
    body = (
      <div className="pw-two">
        <div className="pw-rows grid">
          {dates.map((d) => {
            const l = shown.lineups.find((x) => x.date === d);
            const mine = l?.entries.find((e) => nk(e.name) === nk(me.name)) || null;
            const exc = shown.mine.excuses.filter((e) => e.date === d).sort((a, b) => (a.status === 'Rejected') - (b.status === 'Rejected'))[0] || null;
            const active = exc && exc.status !== 'Rejected' ? exc : null;
            const sub = shown.mine.subs.find((s) => s.date === d && s.mine && s.status !== 'Rejected') || null;
            const past = d < shown.today;
            const days = daysBetween(shown.today, d);
            let pill;
            if (!l) pill = <Pill tone="grey">{past ? 'No lineup' : 'Not planned'}</Pill>;
            else if (!mine) pill = <Pill tone="grey">Rest</Pill>;
            else if (mine.state === 'out') pill = <Pill>Excused</Pill>;
            else if (mine.state === 'pend') pill = <Pill tone="warn">Excuse waiting</Pill>;
            else pill = <Pill tone="ok">Serving · {PART_LABEL[mine.part] || mine.label}</Pill>;
            if (exc?.status === 'Rejected' && !active) pill = <>{pill} <Pill tone="bad">Excuse not approved</Pill></>;
            if (sub) pill = <>{pill} <Pill tone={sub.status === 'Accepted' ? 'ok' : 'warn'}>{sub.status === 'Accepted' ? `Covered by ${firstName(sub.substituteName)}` : 'Sub asked'}</Pill></>;
            const canFile = !past && !active && me.inTeam;
            const open = formFor === d && canFile;
            const onLineup = mine && mine.state === 'on' && !sub ? { scheduleId: l.scheduleId, roleType: ROLE_TYPE(mine.part) } : null;
            const group = mine ? l.entries.filter((e) => e.group === mine.group && nk(e.name) !== nk(me.name)) : [];
            const othersLeft = group.filter((e) => e.state !== 'out').length;
            const filedOthers = group.filter((e) => e.state !== 'on');
            return (
              <div key={d} className={`pw-row ${open || active ? 'open' : ''}`}>
                <DateBlock ymd={d} on={open || !!active} />
                <div><b>{longDay(d)}</b><div className="pw-pills">{pill}</div></div>
                {canFile ? (
                  <button type="button" className={`pw-btn sm ${open ? 'navy' : 'sec'}`} onClick={() => { setFormFor(open ? null : d); setKind('excuse'); }}>{open ? 'Close' : 'Can\'t make it'}</button>
                ) : <span />}
                {open && (
                  <div className="pw-inline">
                    {onLineup && (
                      <div className="pw-seg2" role="radiogroup" aria-label="What do you need?">
                        <button type="button" role="radio" aria-checked={kind === 'excuse'} onClick={() => setKind('excuse')}><b>Excuse me</b><small>The plotter takes you off or finds someone</small></button>
                        <button type="button" role="radio" aria-checked={kind === 'sub'} onClick={() => setKind('sub')}><b>Find a sub</b><small>Someone who holds your part takes your place</small></button>
                      </div>
                    )}
                    {mine && othersLeft === 0 && kind === 'excuse' && (
                      <Alert tone="warn">
                        {filedOthers.length ? `${filedOthers.map((e) => firstName(e.name)).join(' and ')} already filed for ${shortDay(d)}. ` : ''}
                        If yours is approved, <b>no {({ sing: 'singers', band: 'musicians', dance: 'dancers', media: 'media' })[mine.group]} are left</b>. The plotter and pastors will know.
                      </Alert>
                    )}
                    <Alert tone={days < LATE_DAYS ? 'warn' : 'ok'}>
                      {days < LATE_DAYS
                        ? <><b>Late notice.</b> {shortDay(d)} is {days === 0 ? 'today' : `${days} day${days === 1 ? '' : 's'} away`}. You can still file; it is marked late.</>
                        : <>{shortDay(d)} is {days} days away. Two weeks or more is on time.</>}
                      {!mine && l ? ' You are not on that lineup, but filing keeps you off it.' : ''}
                      {!l ? ' It is not planned yet; filing keeps you off it.' : ''}
                    </Alert>
                    <label className="pw-lb" htmlFor={`reason-${d}`}>Reason <small>Only that Sunday&apos;s Song Leader, the plotter, admins and pastors see it</small></label>
                    <textarea id={`reason-${d}`} className="pw-input" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Family wedding in Iloilo" />
                    <div className="pw-btns">
                      <button type="button" className="pw-btn" disabled={busy || !reason.trim()} onClick={() => file(d, kind === 'sub' ? onLineup : null)}>
                        {busy ? 'Sending…' : kind === 'sub' ? 'Ask for a sub' : 'File excuse'}
                      </button>
                      <button type="button" className="pw-btn sec" onClick={() => setFormFor(null)}>Cancel</button>
                    </div>
                  </div>
                )}
                {active && <div className="pw-inline"><Tracker e={active} onTakeBack={takeBack} busy={busy} /></div>}
              </div>
            );
          })}
        </div>
        <section className="pw-card pw-learn">
          <div className="pw-card-h"><h4><i className="fas fa-seedling" aria-hidden="true"></i> Parts I&apos;d like to learn</h4><small>Joy suggests Sundays to learn them</small></div>
          <div className="pw-chips">
            {ALL_PARTS.filter((p) => !me.positions.includes(p)).map((p) => {
              const on = learning.includes(p);
              return (
                <button key={p} type="button" className={`pw-toggle ${on ? 'on' : ''}`} aria-pressed={on}
                  onClick={() => setLearn(on ? learning.filter((x) => x !== p) : [...learning, p])}>{PART_LABEL[p]}</button>
              );
            })}
          </div>
          {learn && JSON.stringify(learn) !== JSON.stringify(me.learn || []) && (
            <div className="pw-btns"><button type="button" className="pw-btn sm" disabled={busy} onClick={async () => { if (await saveLearn(learn)) setLearn(null); }}>Save</button><button type="button" className="pw-btn sec sm" onClick={() => setLearn(null)}>Undo</button></div>
          )}
        </section>
      </div>
    );
  } else if (tab === 'requests') {
    const exs = shown.mine.excuses;
    const subs = shown.mine.subs;
    const items = [
      ...exs.map((e) => ({ kind: 'excuse', date: e.date, e })),
      ...subs.map((s) => ({ kind: 'sub', date: s.date, s })),
    ].sort((a, b) => b.date.localeCompare(a.date));
    body = items.length ? (
      <div className="pw-rows grid">
        {items.map((it) => (it.kind === 'excuse' ? (
          <div key={`e-${it.e.id}`} className={`pw-row ${it.e.status === 'Pending' ? 'new' : ''}`}>
            <DateBlock ymd={it.e.date} on={it.e.date >= shown.today} />
            <div><b>Excuse · {longDay(it.e.date)}</b><br /><small>{it.e.roleType} · {it.e.reason}</small></div>
            <Pill tone={it.e.status === 'Approved' ? 'ok' : it.e.status === 'Rejected' ? 'bad' : 'warn'}>{it.e.status === 'Pending' ? 'Waiting' : it.e.status === 'Rejected' ? 'Not approved' : 'Approved'}</Pill>
            {it.e.status === 'Pending' && it.e.date >= shown.today && <div className="pw-inline"><Tracker e={it.e} onTakeBack={takeBack} busy={busy} /></div>}
          </div>
        ) : (
          <div key={`s-${it.s.id}`} className="pw-row">
            <DateBlock ymd={it.s.date} on={it.s.date >= shown.today} />
            <div>
              <b>{it.s.coveredByMe ? `You cover ${firstName(it.s.requesterName)}` : 'Sub request'} · {longDay(it.s.date)}</b><br />
              <small>{it.s.roleType}{it.s.reason ? ` · ${it.s.reason}` : ''}{it.s.substituteName && !it.s.coveredByMe ? ` · covered by ${it.s.substituteName}` : ''}</small>
            </div>
            <Pill tone={it.s.status === 'Accepted' ? 'ok' : it.s.status === 'Rejected' ? 'bad' : 'warn'}>{it.s.coveredByMe ? 'You cover' : SUB_WORD[it.s.status] || it.s.status}</Pill>
            {it.s.mine && ACTIVE_SUB.includes(it.s.status) && it.s.date >= shown.today && (
              <div className="pw-inline"><button type="button" className="pw-btn sec sm" disabled={busy} onClick={() => cancelSub(it.s)}>Cancel request</button></div>
            )}
            {it.s.mine && it.s.status === 'Accepted' && !it.s.thanked && (
              <div className="pw-inline pw-thanks">
                <input className="pw-input" maxLength={300} placeholder={`Thank ${firstName(it.s.substituteName)}…`} value={thanks[it.s.id] || ''} onChange={(e) => setThanks((t) => ({ ...t, [it.s.id]: e.target.value }))} />
                <button type="button" className="pw-btn sm" disabled={busy} onClick={() => sendThanks(it.s)}>Send thanks</button>
              </div>
            )}
          </div>
        )))}
      </div>
    ) : <Empty icon="fa-inbox">No requests yet. Excuses and sub requests you make show here, with where each one stands.</Empty>;
  } else if (tab === 'lead') {
    const L = shown.leading || { pending: { excuses: [], subs: [] }, history: [] };
    const waiting = [
      ...L.pending.excuses.map((e) => ({ kind: 'excuse', date: e.date, x: e })),
      ...L.pending.subs.map((s) => ({ kind: 'sub', date: s.date, x: s })),
    ].sort((a, b) => a.date.localeCompare(b.date));
    const historyLine = (h) => {
      if (h.kind === 'excuse') return `${EXCUSE_WORD[h.status] || h.status}${h.reviewedBy ? ` by ${h.reviewedBy}` : ''}${h.adminNote ? ` · "${h.adminNote}"` : ''}`;
      if (h.status === 'Accepted') return `Covered by ${h.substituteName || 'a teammate'}${h.reviewedBy ? ` · approved by ${h.reviewedBy}` : ''}`;
      if (h.status === 'Open for Sub') return `Approved${h.reviewedBy ? ` by ${h.reviewedBy}` : ''} · open to the team`;
      return `Not approved${h.reviewedBy ? ` by ${h.reviewedBy}` : ''}`;
    };
    body = (
      <div className="pw-two lead">
        <section className="pw-card" aria-labelledby="pw-lead-wait">
          <div className="pw-card-h"><h4 id="pw-lead-wait"><i className="fas fa-inbox" aria-hidden="true"></i> Waiting for you</h4><small>Excuses and sub requests on the Sundays you lead</small></div>
          {!waiting.length && <small className="pw-note">Nothing waiting. When someone on a Sunday you lead files an excuse or asks for a sub, it shows here and in your bell.</small>}
          <div className="pw-rows">
            {waiting.map(({ kind: k, x }) => (
              <div key={`${k}-${x.id}`} className="pw-row new">
                <DateBlock ymd={x.date} on />
                <div>
                  <b>{k === 'excuse' ? `${x.name} · excuse` : `${x.requesterName} asks for a sub`}</b> {k === 'excuse' && x.late && <Pill tone="warn">Late notice</Pill>}
                  <br /><small>{x.roleType} · {longDay(x.date)}{x.reason ? ` · "${x.reason}"` : ''}</small>
                </div>
                <Pill tone="warn">Waiting</Pill>
                <div className="pw-inline">
                  {noteBox(x.id)}
                  <div className="pw-btns">
                    <button type="button" className="pw-btn ok sm" disabled={busy} onClick={() => (k === 'excuse' ? decideExcuse(x, true) : decideSub(x, true))}>{k === 'excuse' ? 'Approve' : 'Open to the team'}</button>
                    <button type="button" className="pw-btn sec sm" disabled={busy} onClick={() => (k === 'excuse' ? decideExcuse(x, false) : decideSub(x, false))}>Not approved</button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
        <section className="pw-card" aria-labelledby="pw-lead-hist">
          <div className="pw-card-h"><h4 id="pw-lead-hist"><i className="fas fa-clock-rotate-left" aria-hidden="true"></i> Substitute and excuse history</h4><small>Your Sundays, newest first</small></div>
          {!L.history.length && <small className="pw-note">No decided excuses or sub requests on your Sundays yet.</small>}
          <div className="pw-rows">
            {L.history.map((h) => (
              <div key={`h-${h.kind}-${h.id}`} className="pw-row">
                <DateBlock ymd={h.date} on={h.date >= shown.today} />
                <div>
                  <b>{h.kind === 'excuse' ? `${h.name} · excuse` : `${h.requesterName} · sub request`}</b>
                  <br /><small>{h.roleType}{h.reason ? ` · "${h.reason}"` : ''}</small>
                  <br /><small>{historyLine(h)}</small>
                </div>
                <Pill tone={['Approved', 'Accepted', 'Open for Sub'].includes(h.status) ? 'ok' : 'bad'}>{h.kind === 'excuse' ? EXCUSE_WORD[h.status] : SUB_WORD[h.status] || h.status}</Pill>
              </div>
            ))}
          </div>
        </section>
      </div>
    );
  } else {
    body = shown.openSubs.length ? (
      <div className="pw-rows grid">
        {shown.openSubs.map((s) => (
          <div key={s.id} className="pw-row new">
            <DateBlock ymd={s.date} on />
            <div><b>{s.requesterName} needs a {s.part}</b><br /><small>{longDay(s.date)}{s.reason ? ` · ${s.reason}` : ''}</small></div>
            <button type="button" className="pw-btn sm" disabled={busy} onClick={() => takeSub(s)}>I&apos;ll cover</button>
          </div>
        ))}
      </div>
    ) : <Empty icon="fa-people-arrows">No open requests for you. You see a request only when you hold that part, are free that Sunday and are not on its lineup. The first to take it gets it.</Empty>;
  }

  const pendingMine = shown ? shown.mine.excuses.filter((e) => e.status === 'Pending').length + shown.mine.subs.filter((s) => s.mine && s.status === 'Pending Admin').length : 0;
  const waitingLead = shown?.leading ? shown.leading.pending.excuses.length + shown.leading.pending.subs.length : 0;
  return (
    <PawShell title="My Schedule" role={roleWord(me)} onBellChanged={onBellChanged} right={tab === 'calendar' ? monthNav : null} onOpen={onOpen}
      tabs={[
        { key: 'calendar', label: 'My Sundays', icon: 'fa-calendar-days' },
        { key: 'requests', label: 'My requests', icon: 'fa-inbox', badge: pendingMine },
        { key: 'open', label: 'Open subs', icon: 'fa-people-arrows', badge: shown?.openSubs.length || 0 },
        ...(me?.leads ? [{ key: 'lead', label: 'Sundays I lead', icon: 'fa-microphone', badge: waitingLead }] : []),
      ]}
      tab={tab} onTab={setTab}>
      {shown && error && <Alert tone="warn">{error} Showing what was loaded last.</Alert>}
      {shown && !me.inTeam && <Alert tone="info">You have no part in Praise and Worship or Media yet, so there is nothing to excuse. Ask an admin to set your part in Ministry Roles.</Alert>}
      {body}
    </PawShell>
  );
}
