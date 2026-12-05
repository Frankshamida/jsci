'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import PawShell, { roleWord } from './PawShell';
import { Avatar, Chip, Alert, Empty, Pill, DateBlock } from './parts';
import LineupAttendance from '@/components/lineup/LineupAttendance';
import {
  usePawMonth, pawCall, pawChanged, thisMonth, addMonths, addDaysTo, monthLabel, longDay, shortDay, clock, nk, firstName, PART_LABEL,
} from './pawClient';

// ============================================================
// LINEUP PLANNER - the Schedule Plotter's (and admins') page.
//   This month  every Sunday as a card: pick people per part (Singers,
//               Musicians, Dancers, Media). Only people who hold a part show
//               in its list; anyone excused that Sunday is locked. Changes
//               stay as a draft until Save (or Save all). Joy's rotation tips
//               sit on the right with "Use this".
//   Requests    excuses (with what approving leaves on that Sunday), sub
//               requests, songs waiting for an OK, and what was decided.
// The server checks everything again: positions, one person one part,
// excuses, one lineup per Sunday.
// ============================================================

const INSTR_ICON = { Keyboard: 'fa-keyboard', Guitarist: 'fa-guitar', Bass: 'fa-guitar', Drummer: 'fa-drum' };
const MEDIA_ICON = { Lyrics: 'fa-closed-captioning', 'Media Live': 'fa-video', Technical: 'fa-sliders' };
const GROUP_WORD = { sing: 'Singers', band: 'Musicians', dance: 'Dancers', media: 'Media' };
const HIDDEN_TIPS = 'pw-hidden-tips';

// Drafts live outside the page, so going to another page and back keeps them.
const draftStore = { drafts: {} };

function partsList(parts) {
  const instruments = parts?.instruments || [];
  const media = parts?.media || [];
  return [
    { part: 'Song Leader', group: 'sing', icon: 'fa-microphone', label: 'Song Leader', one: true },
    { part: 'Backup Singer', group: 'sing', icon: 'fa-users', label: 'Backup' },
    ...instruments.map((i) => ({ part: i.token, group: 'band', icon: INSTR_ICON[i.token] || 'fa-music', label: PART_LABEL[i.token] || i.label })),
    { part: 'Dancer', group: 'dance', icon: 'fa-person-running', label: 'Dancers' },
    ...media.map((m) => ({ part: m.token, group: 'media', icon: MEDIA_ICON[m.token] || 'fa-display', label: m.label })),
  ];
}

function fromLineup(l, list) {
  const parts = {};
  list.forEach(({ part }) => { parts[part] = []; });
  parts['Song Leader'] = l.songLeader ? [l.songLeader] : [];
  parts['Backup Singer'] = [...(l.backupSingers || [])];
  Object.entries(l.musicians || {}).forEach(([t, names]) => { parts[t] = [...names]; });
  parts.Dancer = [...(l.dancers || [])];
  Object.entries(l.media || {}).forEach(([t, names]) => { parts[t] = [...names]; });
  return { scheduleId: l.scheduleId, date: l.date, practiceDate: l.practiceDate || '', practiceTime: l.practiceTime || '', callTime: l.callTime || '', parts };
}
function blank(date, list) {
  const parts = {};
  list.forEach(({ part }) => { parts[part] = []; });
  return { scheduleId: null, date, practiceDate: addDaysTo(date, -1), practiceTime: '', callTime: '', parts };
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const clone = (d) => JSON.parse(JSON.stringify(d));
function toBody(d, list) {
  const pick = (p) => d.parts[p] || [];
  const groupOf = (g) => Object.fromEntries(list.filter((x) => x.group === g).map((x) => [x.part, pick(x.part)]));
  return {
    scheduleId: d.scheduleId || undefined,
    date: d.date,
    practiceDate: d.practiceDate || null,
    practiceTime: d.practiceTime || null,
    callTime: d.callTime || null,
    songLeader: pick('Song Leader')[0] || '',
    backupSingers: pick('Backup Singer'),
    musicians: groupOf('band'),
    dancers: pick('Dancer'),
    media: groupOf('media'),
  };
}
const ytOrSpotify = (key) => {
  const [kind, id] = String(key || '').split(':');
  if (kind === 'yt' && id) return `https://www.youtube.com/watch?v=${id}`;
  if (kind === 'sp' && id) return `https://open.spotify.com/track/${id}`;
  return null;
};
function readHidden() {
  try { return JSON.parse(localStorage.getItem(HIDDEN_TIPS) || '[]'); } catch { return []; }
}

export default function PlannerView({ nav, onOpen, onBellChanged, showToast, confirm }) {
  const [tab, setTab] = useState(nav?.tab === 'requests' ? 'requests' : 'month');
  const [month, setMonth] = useState(() => (nav?.date ? nav.date.slice(0, 7) : thisMonth()));
  const [focus, setFocus] = useState(nav?.date || null);
  const [drafts, setDraftsState] = useState(() => draftStore.drafts);
  const [picker, setPicker] = useState(null); // { date, part }
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState('');
  const [notes, setNotes] = useState({});
  const [hidden, setHidden] = useState(() => readHidden());
  const [attendance, setAttendance] = useState(null);
  const cards = useRef({});
  const { data, error, loading } = usePawMonth(month);

  const setDrafts = (fn) => setDraftsState((cur) => {
    const next = typeof fn === 'function' ? fn(cur) : fn;
    draftStore.drafts = next;
    return next;
  });

  useEffect(() => {
    if (nav?.tab) setTab(nav.tab === 'requests' ? 'requests' : 'month');
    if (nav?.date) { setMonth(nav.date.slice(0, 7)); setFocus(nav.date); }
  }, [nav?.at]); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = data && data.month === month ? data : null;
  const me = shown?.me;
  const list = useMemo(() => partsList(shown?.parts), [shown?.parts]);

  // Every lineup we know (this month and the first Sunday after), by date.
  const lineupByDate = useMemo(() => {
    const m = {};
    if (shown) [...shown.lineups, ...(shown.nextLineups || [])].forEach((l) => { m[l.date] = l; });
    return m;
  }, [shown]);
  // Excuses by date: name (lower case) -> 'Approved' | 'Pending'.
  const excusedOn = useMemo(() => {
    const m = {};
    if (!shown) return m;
    const byId = Object.fromEntries(shown.team.map((t) => [t.id, nk(t.name)]));
    shown.excuses.forEach((e) => {
      const k = byId[e.userId] || nk(e.name);
      m[e.date] ||= {};
      if (m[e.date][k] !== 'Approved') m[e.date][k] = e.status;
    });
    return m;
  }, [shown]);
  // How often each person served in each part this month (fair turns first).
  const turns = useMemo(() => {
    const m = {};
    shown?.lineups.forEach((l) => l.entries.forEach((e) => { const k = `${nk(e.name)}|${e.part}`; m[k] = (m[k] || 0) + 1; }));
    return m;
  }, [shown]);

  // Scroll to the Sunday a notice or a tip points at, once (not on every refresh).
  const scrolledTo = useRef(null);
  useEffect(() => {
    if (!focus || !shown || tab !== 'month' || scrolledTo.current === focus) return;
    const el = cards.current[focus];
    if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); scrolledTo.current = focus; }
  }, [focus, shown, tab]);
  useEffect(() => { if (nav?.at) scrolledTo.current = null; }, [nav?.at]);

  const baseOf = (date) => (lineupByDate[date] ? fromLineup(lineupByDate[date], list) : blank(date, list));
  const draftOf = (date) => drafts[date] || baseOf(date);
  const isDirty = (date) => !!drafts[date] && !same(drafts[date], baseOf(date));
  const edit = (date, fn) => setDrafts((cur) => {
    const d = clone(cur[date] || baseOf(date));
    fn(d);
    return { ...cur, [date]: d };
  });
  const forget = (date) => setDrafts((cur) => { const next = { ...cur }; delete next[date]; return next; });

  const whereIs = (d, name) => Object.entries(d.parts).find(([, names]) => names.some((n) => nk(n) === nk(name)))?.[0] || null;
  const addTo = (date, part, name) => edit(date, (d) => {
    const from = whereIs(d, name);
    if (from) d.parts[from] = d.parts[from].filter((n) => nk(n) !== nk(name));
    d.parts[part] = part === 'Song Leader' ? [name] : [...(d.parts[part] || []), name];
  });
  const removeFrom = (date, part, name) => edit(date, (d) => { d.parts[part] = d.parts[part].filter((n) => nk(n) !== nk(name)); });

  const run = async (key, fn) => {
    setBusy(key);
    try {
      const json = await fn();
      showToast?.(json.message, 'success');
      pawChanged();
      return json;
    } catch (err) {
      showToast?.(err.message, 'danger');
      return null;
    } finally {
      setBusy('');
    }
  };
  const save = async (date) => {
    const d = draftOf(date);
    const json = await run(`save:${date}`, () => pawCall('/api/paw/lineup', { method: d.scheduleId ? 'PUT' : 'POST', body: toBody(d, list) }));
    if (json) forget(date);
    return !!json;
  };
  const saveAll = async () => {
    const dates = Object.keys(drafts).filter((d) => isDirty(d)).sort();
    let okCount = 0;
    setBusy('all');
    for (const date of dates) {
      try {
        const d = drafts[date];
        await pawCall('/api/paw/lineup', { method: d.scheduleId ? 'PUT' : 'POST', body: toBody(d, list) });
        forget(date);
        okCount += 1;
      } catch (err) {
        showToast?.(`${shortDay(date)}: ${err.message}`, 'danger');
        setFocus(date);
        break;
      }
    }
    setBusy('');
    if (okCount) { showToast?.(`${okCount} lineup${okCount === 1 ? '' : 's'} saved. Everyone affected was told.`, 'success'); pawChanged(); }
  };
  const remove = (l) => {
    const go = () => run(`del:${l.date}`, () => pawCall(`/api/paw/lineup?scheduleId=${encodeURIComponent(l.scheduleId)}`, { method: 'DELETE' })).then((j) => { if (j) forget(l.date); });
    const msg = `Remove the ${longDay(l.date)} lineup? Everyone on it is told, and open sub requests for that Sunday are closed.`;
    if (confirm) confirm(msg, go, { title: 'Remove lineup', confirmLabel: 'Remove' });
    else if (window.confirm(msg)) go();
  };
  const decideExcuse = (e, approve) => run(`x:${e.id}`, () => pawCall('/api/paw/excuses', { method: 'PUT', body: { id: e.id, decision: approve ? 'approve' : 'reject', note: notes[e.id] || '' } }));
  const decideSub = (s, approve) => run(`s:${s.id}`, () => pawCall('/api/paw/subs', { method: 'PUT', body: { id: s.id, action: approve ? 'approve' : 'reject', note: notes[s.id] || '' } }));
  const decideSong = (w, okIt) => run(`k:${w.key}`, () => pawCall('/api/paw/songs', { method: 'PATCH', body: { key: w.key, verdict: okIt ? 'ok' : 'no' } }));

  const hideTip = (id) => {
    const next = [...new Set([...hidden, id])].slice(-60);
    setHidden(next);
    try { localStorage.setItem(HIDDEN_TIPS, JSON.stringify(next)); } catch { /* fine: hidden for now */ }
  };
  const applyTip = (t) => {
    const a = t.apply;
    if (!a) return;
    edit(a.date, (d) => {
      const strip = (name) => { Object.keys(d.parts).forEach((p) => { d.parts[p] = d.parts[p].filter((n) => nk(n) !== nk(name)); }); };
      strip(a.out);
      strip(a.in);
      d.parts[a.part] = a.part === 'Song Leader' ? [a.in] : [...(d.parts[a.part] || []), a.in];
      if (a.moveTo) d.parts[a.moveTo] = a.moveTo === 'Song Leader' ? [a.out] : [...(d.parts[a.moveTo] || []), a.out];
    });
    hideTip(t.id);
    if (a.date.slice(0, 7) !== month) setMonth(a.date.slice(0, 7));
    setFocus(a.date);
    showToast?.(`Put into the ${shortDay(a.date)} draft. Check it, then Save.`, 'info');
  };

  // ---------------------------------------------------------------- one Sunday
  const sundayCard = (date) => {
    const l = lineupByDate[date] || null;
    const d = draftOf(date);
    const dirty = isDirty(date);
    const past = date < shown.today;
    const ex = excusedOn[date] || {};
    const live = (g) => list.filter((x) => x.group === g).reduce((n, x) => n + (d.parts[x.part] || []).filter((name) => ex[nk(name)] !== 'Approved').length, 0);
    const editable = !past;
    if (past && !l) {
      return (
        <section key={date} ref={(el) => { cards.current[date] = el; }} className="pw-sunday past">
          <header className="pw-sunday-h"><DateBlock ymd={date} /><div><h4>{longDay(date)}</h4><div className="pw-pills"><Pill tone="grey">No lineup</Pill></div></div></header>
        </section>
      );
    }
    const savingThis = busy === `save:${date}` || busy === 'all';
    const partRow = (x) => {
      const names = d.parts[x.part] || [];
      const open = picker && picker.date === date && picker.part === x.part;
      const lacking = x.one ? !names.length : false;
      return (
        <div key={x.part} className="pw-part">
          <div className={`pw-part-l g-${x.group}`}><i className={`fas ${x.icon}`} aria-hidden="true"></i>{x.label}{lacking && <small>needed</small>}</div>
          <div className="pw-chips">
            {names.map((n) => {
              const st = ex[nk(n)];
              const member = shown.team.find((t) => nk(t.name) === nk(n));
              return (
                <Chip key={n} name={n} picture={member?.picture} group={x.group}
                  state={st === 'Approved' ? 'out' : st === 'Pending' ? 'pend' : 'on'}
                  tag={st === 'Approved' ? 'Excused' : st === 'Pending' ? 'Excuse waiting' : null}
                  onClick={editable ? () => removeFrom(date, x.part, n) : undefined}
                  title={editable ? `Remove ${n} from ${x.label}` : n}
                  short={<>{firstName(n)}{editable && <i className="fas fa-xmark pw-x" aria-hidden="true"></i>}</>} />
              );
            })}
            {!names.length && !editable && <small className="pw-none">None</small>}
            {editable && (
              <button type="button" className="pw-add" aria-expanded={!!open} onClick={() => { setPicker(open ? null : { date, part: x.part }); setSearch(''); }}>
                <i className={`fas ${open ? 'fa-xmark' : 'fa-plus'}`} aria-hidden="true"></i>{open ? 'Close' : x.one && names.length ? 'Change' : 'Add'}
              </button>
            )}
          </div>
          {open && picker && (() => {
            const holders = shown.team.filter((t) => t.positions.includes(x.part) && !names.some((n) => nk(n) === nk(t.name)));
            const q = nk(search);
            const people = holders
              .filter((t) => !q || nk(t.name).includes(q))
              .map((t) => {
                const st = ex[nk(t.name)];
                const elsewhere = whereIs(d, t.name);
                return { t, st, elsewhere, n: turns[`${nk(t.name)}|${x.part}`] || 0 };
              })
              .sort((a, b) => (!!a.st - !!b.st) || (!!a.elsewhere - !!b.elsewhere) || (a.n - b.n) || a.t.name.localeCompare(b.t.name));
            return (
              <div className="pw-picker">
                {holders.length > 8 && <input className="pw-input" placeholder="Search a name" value={search} onChange={(e) => setSearch(e.target.value)} autoFocus />}
                <div className="pw-chips">
                  {people.map(({ t, st, elsewhere, n }) => (
                    <Chip key={t.id} name={t.name} picture={t.picture} group={x.group}
                      state={st ? 'locked' : elsewhere ? 'busy' : 'pick'}
                      tag={st === 'Approved' ? 'Excused' : st === 'Pending' ? 'Excuse waiting' : elsewhere ? `from ${PART_LABEL[elsewhere] || elsewhere}` : n ? `${n}× this month` : 'Not yet'}
                      title={st ? `${t.name} is excused on ${shortDay(date)}` : elsewhere ? `Move ${t.name} from ${PART_LABEL[elsewhere] || elsewhere}` : `Put ${t.name} in ${x.label}`}
                      onClick={() => { addTo(date, x.part, t.name); if (x.one) setPicker(null); }} />
                  ))}
                  {!people.length && <small className="pw-none">{holders.length ? 'No one by that name.' : shown.team.some((t) => t.positions.includes(x.part)) ? `Everyone who holds ${x.label} is already here.` : `No one holds ${x.label} yet. Admins set parts in Ministry Roles.`}</small>}
                </div>
                <small>Fewest turns this month first. Excused people are locked.</small>
              </div>
            );
          })()}
        </div>
      );
    };

    return (
      <section key={date} ref={(el) => { cards.current[date] = el; }} className={`pw-sunday ${focus === date ? 'focus' : ''} ${past ? 'past' : ''}`}>
        <header className="pw-sunday-h">
          <DateBlock ymd={date} on={!past} />
          <div>
            <h4>{longDay(date)}</h4>
            <div className="pw-pills pw-cov" aria-label="Who serves after excuses">
              {!l && <Pill tone="grey">{past ? 'No lineup' : 'Not planned'}</Pill>}
              {l && <Pill tone="ok">Planned</Pill>}
              {dirty && <Pill tone="warn"><span className="pw-dirty" /> Not saved</Pill>}
              {l && (l.slowSongs.length + l.fastSongs.length > 0) && <Pill tone="info">{l.slowSongs.length + l.fastSongs.length} songs</Pill>}
              {['sing', 'band', 'dance', 'media'].map((g) => {
                const n = live(g);
                const planned = list.filter((x) => x.group === g).some((x) => (d.parts[x.part] || []).length);
                return <span key={g} className={n ? 'ok' : (g === 'media' && !planned ? '' : 'bad')}>{GROUP_WORD[g]} {n}</span>;
              })}
            </div>
          </div>
          {editable && (
            <div className="pw-sunday-meta">
              <label>Practice day<input type="date" className="pw-input" value={d.practiceDate || ''} max={date} onChange={(e) => edit(date, (x) => { x.practiceDate = e.target.value; })} /></label>
              <label>Practice time<input type="time" className="pw-input" value={/^\d{2}:\d{2}$/.test(d.practiceTime) ? d.practiceTime : ''} onChange={(e) => edit(date, (x) => { x.practiceTime = e.target.value; })} /></label>
              <label>Call time<input type="time" className="pw-input" value={/^\d{2}:\d{2}$/.test(d.callTime) ? d.callTime : ''} onChange={(e) => edit(date, (x) => { x.callTime = e.target.value; })} /></label>
            </div>
          )}
          {!editable && (d.practiceDate || d.callTime) && (
            <p className="pw-sunday-meta note">
              {d.practiceDate ? `Practice ${shortDay(d.practiceDate)}${d.practiceTime ? `, ${clock(d.practiceTime)}` : ''}` : ''}{d.callTime ? ` · Call time ${clock(d.callTime)}` : ''}
            </p>
          )}
          <div className="pw-btns">
            {dirty && <button type="button" className="pw-btn sec sm" onClick={() => forget(date)} disabled={savingThis}>Undo</button>}
            {editable && (dirty || !l) && (
              <button type="button" className="pw-btn sm" disabled={savingThis || !(d.parts['Song Leader'] || []).length} onClick={() => save(date)}
                title={(d.parts['Song Leader'] || []).length ? '' : 'Pick the Song Leader first'}>
                {savingThis ? 'Saving…' : l ? 'Save' : 'Save lineup'}
              </button>
            )}
            {l && me.isAdmin && <button type="button" className="pw-btn sec sm" onClick={() => setAttendance(l)}><i className="fas fa-clipboard-check" aria-hidden="true"></i>Attendance</button>}
            {l && editable && <button type="button" className="pw-btn danger sm" disabled={busy === `del:${date}`} onClick={() => remove(l)} aria-label={`Remove the ${shortDay(date)} lineup`}><i className="fas fa-trash" aria-hidden="true"></i></button>}
          </div>
        </header>

        <div className="pw-parts">
          {l && !l.hasMediaColumn && <Alert tone="warn">Media parts save once the database update (my_ministry_end_to_end.sql) is run.</Alert>}
          {/* Singers and musicians on the left, dancers and media on the right. */}
          {[['sing', 'band'], ['dance', 'media']].map((col) => (
            <div key={col.join('-')} className="pw-parts-col">
              {col.map((g) => {
                const rows = list.filter((x) => x.group === g);
                if (!rows.length) return null;
                return (
                  <div key={g}>
                    <div className={`pw-gh g-${g}`}>{GROUP_WORD[g]}</div>
                    {rows.map(partRow)}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </section>
    );
  };

  // ---------------------------------------------------------------- requests
  const excuseReq = (e, compact) => {
    const im = e.impact;
    const bad = im?.onLineup && im.after === 0;
    return (
      <div key={e.id} className="pw-req">
        <Avatar name={e.name} picture={e.picture} size={38} />
        <div>
          <b>{e.name}</b> · {shortDay(e.date)} {e.late && <Pill tone="warn">Late notice</Pill>}
          <br /><small>{im?.onLineup ? `${im.part} on that lineup` : im === null ? 'That Sunday is not planned yet' : 'Not on that lineup'}{e.reason ? ` · "${e.reason}"` : ''}</small>
          {im?.onLineup && (
            <div className={`pw-impact ${bad ? 'bad' : ''}`}>
              <span>{GROUP_WORD[im.group]}</span>
              <span className="pw-impact-bar" aria-hidden="true">
                <i style={{ width: `${(im.after / Math.max(im.before, 1)) * 100}%` }} />
                <i className="lost" style={{ width: `${((im.before - im.after) / Math.max(im.before, 1)) * 100}%` }} />
              </span>
              <b>{im.before} → {im.after}</b>
              {bad && <b>None left. Pastors are told.</b>}
            </div>
          )}
        </div>
        <div className="pw-btns">
          <button type="button" className="pw-btn ok sm" disabled={busy === `x:${e.id}`} onClick={() => decideExcuse(e, true)}>Approve</button>
          <button type="button" className="pw-btn sec sm" disabled={busy === `x:${e.id}`} onClick={() => decideExcuse(e, false)}>Not approved</button>
        </div>
        {!compact && <input className="pw-input pw-note-in" maxLength={300} placeholder="Note to them (optional)" value={notes[e.id] || ''} onChange={(ev) => setNotes((n) => ({ ...n, [e.id]: ev.target.value }))} />}
      </div>
    );
  };
  const subReq = (s) => (
    <div key={s.id} className="pw-req">
      <DateBlock ymd={s.date} on />
      <div><b>{s.requesterName} asks for a sub</b><br /><small>{s.roleType} · {longDay(s.date)}{s.reason ? ` · "${s.reason}"` : ''}</small></div>
      <div className="pw-btns">
        <button type="button" className="pw-btn ok sm" disabled={busy === `s:${s.id}`} onClick={() => decideSub(s, true)}>Open to the team</button>
        <button type="button" className="pw-btn sec sm" disabled={busy === `s:${s.id}`} onClick={() => decideSub(s, false)}>Not approved</button>
      </div>
      <input className="pw-input pw-note-in" maxLength={300} placeholder="Note to them (optional)" value={notes[s.id] || ''} onChange={(ev) => setNotes((n) => ({ ...n, [s.id]: ev.target.value }))} />
    </div>
  );
  const songReq = (w) => {
    const link = ytOrSpotify(w.key);
    return (
      <div key={w.key} className="pw-req">
        <span className="pw-dblock" aria-hidden="true"><i className={`fab ${w.key.startsWith('sp:') ? 'fa-spotify' : 'fa-youtube'}`} style={{ fontSize: 20, color: w.key.startsWith('sp:') ? '#1a9e4b' : '#d4221c' }}></i></span>
        <div>
          <b>{w.title || 'A song'}</b>{w.artist ? ` · ${w.artist}` : ''}
          <br /><small>{w.askedBy ? `${firstName(w.askedBy)} asks for an OK` : 'Waiting for an OK'}{w.reason ? ` · ${w.reason}` : ''}</small>
          {link && <><br /><a className="pw-link" href={link} target="_blank" rel="noopener noreferrer">Listen first</a></>}
        </div>
        <div className="pw-btns">
          <button type="button" className="pw-btn ok sm" disabled={busy === `k:${w.key}`} onClick={() => decideSong(w, true)}>OK for worship</button>
          <button type="button" className="pw-btn danger sm" disabled={busy === `k:${w.key}`} onClick={() => decideSong(w, false)}>Not for worship</button>
        </div>
      </div>
    );
  };

  // ---------------------------------------------------------------- page
  let body;
  if (!shown) {
    body = loading ? <div className="pw-loading"><span className="pw-spin" /> Loading the month…</div> : <Empty icon="fa-wifi">{error || 'Could not load this month.'}</Empty>;
  } else if (!me.canPlot) {
    body = <Empty icon="fa-lock">The Lineup Planner is for the Schedule Plotter and admins.</Empty>;
  } else if (tab === 'month') {
    const dates = [...new Set([...shown.sundays, ...shown.lineups.map((l) => l.date)])].sort();
    const dirtyHere = Object.keys(drafts).filter((dt) => isDirty(dt));
    const p = shown.pending || { excuses: [], subs: [], songs: [] };
    const waiting = p.excuses.length + p.subs.length + p.songs.length;
    const tips = (shown.tips || []).filter((t) => !hidden.includes(t.id));
    body = (
      <div className="pw-plan">
        <div className="pw-plan-main">
          {dates.map(sundayCard)}
          {dirtyHere.length > 0 && (
            <div className="pw-savebar" role="status">
              <span>{dirtyHere.length} Sunday{dirtyHere.length === 1 ? '' : 's'} not saved: {dirtyHere.sort().map(shortDay).join(', ')}</span>
              <div className="pw-btns">
                <button type="button" className="pw-btn ghostnavy sm" disabled={busy === 'all'} onClick={() => dirtyHere.forEach(forget)}>Undo all</button>
                <button type="button" className="pw-btn onnavy sm" disabled={busy === 'all'} onClick={saveAll}>{busy === 'all' ? 'Saving…' : 'Save all'}</button>
              </div>
            </div>
          )}
        </div>
        <aside className="pw-rail">
          <section className="pw-card">
            <div className="pw-card-h"><h4><i className="fas fa-inbox" aria-hidden="true"></i> To decide</h4>{waiting > 0 && <button type="button" className="pw-link" onClick={() => setTab('requests')}>All requests</button>}</div>
            {!waiting && <small style={{ color: 'var(--pw-soft)' }}>Nothing waiting. New excuses, sub requests and songs to OK show here and in your bell.</small>}
            {p.excuses.slice(0, 3).map((e) => (
              <div key={e.id} className="pw-rail-item">
                <b>{e.name}</b> · {shortDay(e.date)} {e.late && <Pill tone="warn">Late</Pill>}
                <br /><small>{e.impact?.onLineup ? `${e.impact.part}: ${GROUP_WORD[e.impact.group]} ${e.impact.before} → ${e.impact.after}` : 'Not on that lineup'}</small>
                <div className="pw-btns" style={{ marginTop: 6 }}>
                  <button type="button" className="pw-btn ok sm" disabled={busy === `x:${e.id}`} onClick={() => decideExcuse(e, true)}>Approve</button>
                  <button type="button" className="pw-btn sec sm" disabled={busy === `x:${e.id}`} onClick={() => decideExcuse(e, false)}>Not approved</button>
                </div>
              </div>
            ))}
            {(p.subs.length > 0 || p.songs.length > 0 || p.excuses.length > 3) && (
              <div className="pw-rail-item"><small>{[p.excuses.length > 3 && `${p.excuses.length - 3} more excuses`, p.subs.length && `${p.subs.length} sub request${p.subs.length === 1 ? '' : 's'}`, p.songs.length && `${p.songs.length} song${p.songs.length === 1 ? '' : 's'} to OK`].filter(Boolean).join(' · ')}</small></div>
            )}
          </section>
          {tips.map((t) => (
            <div key={t.id} className="pw-tip">
              <div className="pw-tip-h"><i className="fas fa-wand-magic-sparkles" aria-hidden="true"></i> Joy suggests</div>
              <b>{t.title}</b>
              <p>{t.text}</p>
              <div className="pw-btns">
                {t.apply && <button type="button" className="pw-btn sm" onClick={() => applyTip(t)}>Use this</button>}
                <button type="button" className="pw-btn sec sm" onClick={() => hideTip(t.id)}>Not now</button>
              </div>
            </div>
          ))}
          {!tips.length && (
            <div className="pw-tip">
              <div className="pw-tip-h"><i className="fas fa-wand-magic-sparkles" aria-hidden="true"></i> Joy</div>
              <p>No rotation tips right now. Joy speaks up when someone has had the same part three Sundays in a row, or 5 of the last 8, and when someone wants to learn a part.</p>
            </div>
          )}
        </aside>
      </div>
    );
  } else {
    const p = shown.pending || { excuses: [], subs: [], songs: [] };
    body = (
      <>
        {/* Excuses, sub requests and songs to OK side by side. */}
        <div className="pw-req3">
          <section>
            <h5 className="pw-sec-h"><i className="fas fa-user-clock" aria-hidden="true"></i> Excuses ({p.excuses.length})</h5>
            {p.excuses.length ? <div className="pw-rows">{p.excuses.map((e) => excuseReq(e, false))}</div> : <Empty icon="fa-circle-check">No excuses waiting.</Empty>}
          </section>
          <section>
            <h5 className="pw-sec-h"><i className="fas fa-people-arrows" aria-hidden="true"></i> Sub requests ({p.subs.length})</h5>
            {p.subs.length ? <div className="pw-rows">{p.subs.map(subReq)}</div> : <Empty icon="fa-circle-check">No sub requests waiting. Approved ones open to everyone who holds that part and is free.</Empty>}
          </section>
          <section>
            <h5 className="pw-sec-h"><i className="fas fa-music" aria-hidden="true"></i> Songs to OK ({p.songs.length})</h5>
            {p.songs.length ? <div className="pw-rows">{p.songs.map(songReq)}</div> : <Empty icon="fa-circle-check">No songs waiting. Songs the check could not decide show here when a Song Leader asks.</Empty>}
          </section>
        </div>
        {(shown.decided || []).length > 0 && (
          <section className="pw-card">
            <div className="pw-card-h"><h4><i className="fas fa-clock-rotate-left" aria-hidden="true"></i> Decided lately</h4></div>
            {shown.decided.map((x) => (
              <div key={`${x.kind}-${x.id}`} className="pw-rail-item">
                <b>{x.kind === 'excuse' ? x.name : x.requesterName}</b> · {x.kind === 'excuse' ? 'excuse' : 'sub request'} for {shortDay(x.date)}{' '}
                <Pill tone={x.status === 'Approved' || x.status === 'Accepted' || x.status === 'Open for Sub' ? 'ok' : 'bad'}>
                  {x.status === 'Open for Sub' ? 'Open to the team' : x.status === 'Accepted' ? `Covered by ${firstName(x.substituteName)}` : x.status === 'Rejected' ? 'Not approved' : x.status}
                </Pill>
                {x.reviewedBy && <small> by {x.reviewedBy}</small>}
              </div>
            ))}
          </section>
        )}
      </>
    );
  }

  const waitingCount = shown?.pending ? shown.pending.excuses.length + shown.pending.subs.length + shown.pending.songs.length : 0;
  const monthNav = (
    <div className="pw-monthnav">
      <button type="button" className="pw-iconbtn" onClick={() => { setMonth((m) => addMonths(m, -1)); setFocus(null); setPicker(null); }} aria-label="Previous month"><i className="fas fa-chevron-left"></i></button>
      <span>{monthLabel(month)}</span>
      <button type="button" className="pw-iconbtn" onClick={() => { setMonth((m) => addMonths(m, 1)); setFocus(null); setPicker(null); }} aria-label="Next month"><i className="fas fa-chevron-right"></i></button>
    </div>
  );
  return (
    <PawShell title="Lineup Planner" role={roleWord(me)} onBellChanged={onBellChanged} right={tab === 'month' ? monthNav : null} onOpen={onOpen}
      tabs={[
        { key: 'month', label: 'This month', icon: 'fa-table-cells-large' },
        { key: 'requests', label: 'Requests', icon: 'fa-inbox', badge: waitingCount },
      ]}
      tab={tab} onTab={setTab}>
      {shown && error && <Alert tone="warn">{error} Showing what was loaded last.</Alert>}
      {body}
      {attendance && (
        <LineupAttendance
          lineup={{ scheduleId: attendance.scheduleId, scheduleDate: attendance.date, practiceDate: attendance.practiceDate, practiceTime: attendance.practiceTime }}
          actorId={me?.id}
          onClose={() => setAttendance(null)}
          onSaved={(message) => showToast?.(message, 'success')}
        />
      )}
    </PawShell>
  );
}
