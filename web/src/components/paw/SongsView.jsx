'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PawShell, { roleWord } from './PawShell';
import { Alert, Empty, SongSource } from './parts';
import LineupAttendance from '@/components/lineup/LineupAttendance';
import { usePawMonth, pawCall, pawChanged, thisMonth, addMonths, monthLabel, dayNum, fmt, longDay, nk, firstName } from './pawClient';

// ============================================================
// SONGS & LYRICS
//   Song list  the Song Leader (or a plotter / admin) builds a Sunday's songs.
//              Each song: YouTube or Spotify, paste the link, and it is
//              checked right away. Submit stays off until every song is a
//              worship song. "Not sure" songs can be OK'd by the Schedule
//              Plotter or an admin. The server checks every song again.
//   Lyrics     Media's lyrics library (the dashboard's own block)
//   Practice   practice recordings (anyone on that Sunday may record)
//   Library    the church's Song Library
// ============================================================

const MAX_SONGS = 8;
const YT_LINK = /(?:youtube\.com|youtu\.be)\//i;
const SP_LINK = /(?:open\.spotify\.com|spotify:)/i;
let uid = 0;
const newId = () => { uid += 1; return `s${Date.now().toString(36)}${uid}`; };
const srcOf = (link) => (SP_LINK.test(link || '') ? 'sp' : 'yt');
const keyOf = (song) => {
  const link = String(song.link || '').trim();
  if (link) return `l:${link}`;
  const t = nk(song.title);
  return t.length >= 3 ? `t:${t}` : '';
};
const toRow = (x) => ({ id: newId(), title: x.title || '', link: x.link || '', instructions: x.instructions || '', src: srcOf(x.link) });
const plain = (list) => list.map((x) => ({ title: x.title.trim(), link: x.link.trim(), instructions: x.instructions.trim() })).filter((x) => x.title || x.link);
const searchUrl = (src, title) => (src === 'sp'
  ? `https://open.spotify.com/search/${encodeURIComponent(title)}`
  : `https://www.youtube.com/results?search_query=${encodeURIComponent(title)}`);

// The church's Spotify Song List, loaded once per visit.
let libraryCache = null;
async function loadLibrary() {
  if (libraryCache) return libraryCache;
  const res = await fetch('/api/song-playlist/spotify', { cache: 'no-store' });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.success) throw new Error(json.message || 'Could not load the Song Library.');
  libraryCache = (json.data || []).filter((s) => s.spotify_id).map((s) => ({ title: s.title, artist: s.artists || '', link: `https://open.spotify.com/track/${s.spotify_id}` }));
  return libraryCache;
}

function Verdict({ c, canOk, onAsk, onOk, onRetry, onChange, busy }) {
  if (!c) return null;
  if (c.status === 'checking') return <div className="pw-verdict"><span className="pw-spin sm" /> Checking if it is a worship song…</div>;
  if (c.status === 'error') return <div className="pw-verdict unsure"><i className="fas fa-wifi" aria-hidden="true"></i><span>{c.message} <button type="button" className="pw-link" onClick={onRetry}>Check again</button></span></div>;
  const r = c.result;
  if (r.verdict === 'ok') {
    return <div className="pw-verdict ok"><i className="fas fa-circle-check" aria-hidden="true"></i><span><b>Worship song.</b> {r.okBy ? `OK'd by ${r.okBy}.` : r.reason}</span></div>;
  }
  if (r.verdict === 'no') {
    return <div className="pw-verdict no"><i className="fas fa-ban" aria-hidden="true"></i><span><b>Not for worship.</b> {r.reason} <button type="button" className="pw-link" onClick={onChange}>Pick another song</button></span></div>;
  }
  return (
    <div className="pw-verdict unsure">
      <i className="fas fa-circle-question" aria-hidden="true"></i>
      <span>
        <b>Not sure.</b> {r.reason}{' '}
        {canOk && r.key && <button type="button" className="pw-link" disabled={busy} onClick={onOk}>OK it for worship</button>}
        {!canOk && r.key && !r.asked && <button type="button" className="pw-link" disabled={busy} onClick={onAsk}>Ask for an OK</button>}
        {!canOk && r.asked && <>Asked: waiting for the Schedule Plotter or an admin. <button type="button" className="pw-link" onClick={onRetry}>Check again</button></>}
        {!r.key && <button type="button" className="pw-link" onClick={onRetry}>Check again</button>}
      </span>
    </div>
  );
}

export default function SongsView({ nav, onOpen, onBellChanged, showToast, lyricsAllowed, renderLyrics, onLyricsOpen, renderPractice, onPracticeOpen, renderLibrary }) {
  const [tab, setTab] = useState(nav?.tab || 'list');
  const [month, setMonth] = useState(() => (nav?.date ? nav.date.slice(0, 7) : thisMonth()));
  const [picked, setPicked] = useState(nav?.date || null);
  const [edits, setEdits] = useState({}); // scheduleId -> { slow: [], fast: [] }
  const [checks, setChecks] = useState({}); // song key -> { status, result?, message? }
  const [libFor, setLibFor] = useState(null); // song row id
  const [lib, setLib] = useState({ list: null, error: '', q: '' });
  const [busy, setBusy] = useState('');
  const [attendance, setAttendance] = useState(null);
  const { data, error, loading } = usePawMonth(tab === 'list' ? month : null, { enabled: tab === 'list' });
  // Lyrics and Practice keep their own loading; tell the dashboard when they open.
  useEffect(() => { if (tab === 'lyrics') onLyricsOpen?.(); if (tab === 'practice') onPracticeOpen?.(); }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (nav?.tab) setTab(nav.tab);
    if (nav?.date) { setMonth(nav.date.slice(0, 7)); setPicked(nav.date); }
  }, [nav?.at]); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = data && data.month === month ? data : null;
  const me = shown?.me;
  const lineups = useMemo(() => (shown ? shown.lineups : []), [shown]);
  const canEdit = useCallback((l) => !!me && !!l && (nk(l.songLeader) === nk(me.name) || me.canPlot), [me]);
  const sel = useMemo(() => {
    if (!shown) return null;
    const byDate = lineups.find((l) => l.date === picked);
    if (byDate) return byDate;
    const upcoming = lineups.filter((l) => l.date >= shown.today);
    return upcoming.find((l) => nk(l.songLeader) === nk(me.name)) || upcoming.find(canEdit) || upcoming[0] || lineups[lineups.length - 1] || null;
  }, [shown, lineups, picked, me, canEdit]);
  const editable = sel && canEdit(sel) && sel.date >= shown.today;

  const saved = useMemo(() => (sel ? { slow: sel.slowSongs.map(toRow), fast: sel.fastSongs.map(toRow) } : null), [sel]);
  const draft = sel ? (edits[sel.scheduleId] || saved) : null;
  const dirty = !!(sel && edits[sel.scheduleId] && JSON.stringify({ s: plain(draft.slow), f: plain(draft.fast) }) !== JSON.stringify({ s: plain(saved.slow), f: plain(saved.fast) }));
  const change = (fn) => {
    if (!sel) return;
    setEdits((cur) => {
      const base = cur[sel.scheduleId] || saved;
      const next = { slow: base.slow.map((x) => ({ ...x })), fast: base.fast.map((x) => ({ ...x })) };
      fn(next);
      return { ...cur, [sel.scheduleId]: next };
    });
  };
  const setField = (pace, id, field, value) => change((d) => {
    const row = d[pace].find((x) => x.id === id);
    if (!row) return;
    row[field] = value;
    if (field === 'link' && value.trim()) row.src = srcOf(value);
  });

  // ---- the worship check: each new link (or title without a link) once,
  // a short pause after typing, three at a time.
  const queue = useRef([]);
  const inflight = useRef(0);
  const timers = useRef({});
  const wanted = useRef(new Set());
  const pending = useRef(new Set()); // waiting for its pause, queued or being checked
  const allSongs = draft ? [...draft.slow, ...draft.fast] : [];
  const songKeys = allSongs.map(keyOf).filter(Boolean);
  wanted.current = new Set(songKeys);
  const pump = useCallback(() => {
    while (inflight.current < 3 && queue.current.length) {
      const job = queue.current.shift();
      if (!wanted.current.has(job.key)) { pending.current.delete(job.key); continue; }
      inflight.current += 1;
      setChecks((c) => ({ ...c, [job.key]: { status: 'checking' } }));
      pawCall('/api/paw/songs', { method: 'POST', body: { action: 'check', link: job.link, title: job.title } })
        .then((json) => {
          setChecks((c) => ({ ...c, [job.key]: { status: 'done', result: json.data } }));
          // Fill in the title from the video or track when it is empty.
          if (json.data?.title) {
            setEdits((cur) => {
              let touched = false;
              const fix = (list) => list.map((x) => {
                if (keyOf(x) !== job.key || x.title.trim()) return x;
                touched = true;
                return { ...x, title: json.data.title };
              });
              const next = Object.fromEntries(Object.entries(cur).map(([k, v]) => [k, { slow: fix(v.slow), fast: fix(v.fast) }]));
              return touched ? next : cur;
            });
          }
        })
        .catch((err) => setChecks((c) => ({ ...c, [job.key]: { status: 'error', message: err.status === 429 ? err.message : 'Could not check just now.' } })))
        .finally(() => { inflight.current -= 1; pending.current.delete(job.key); pump(); });
    }
  }, []);
  const keysSig = songKeys.join('\n');
  useEffect(() => {
    if (!draft) return;
    const songs = [...draft.slow, ...draft.fast];
    songs.forEach((x) => {
      const key = keyOf(x);
      if (!key || checks[key] || pending.current.has(key)) return;
      pending.current.add(key);
      timers.current[key] = setTimeout(() => {
        delete timers.current[key];
        if (!wanted.current.has(key)) { pending.current.delete(key); return; }
        queue.current.push({ key, link: x.link.trim(), title: x.title.trim() });
        pump();
      }, x.link ? 450 : 900);
    });
  }, [keysSig, checks]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { Object.values(timers.current).forEach(clearTimeout); }, []);
  // When the month refreshes, look again at songs that were waiting for an OK.
  useEffect(() => {
    setChecks((c) => {
      const stale = Object.entries(c).filter(([, v]) => v.status === 'done' && v.result?.verdict === 'unsure' && v.result?.asked);
      if (!stale.length) return c;
      const next = { ...c };
      stale.forEach(([k]) => { delete next[k]; });
      return next;
    });
  }, [data]);
  const recheck = (key) => setChecks((c) => { const n = { ...c }; delete n[key]; return n; });

  const ask = async (key) => {
    const row = allSongs.find((x) => keyOf(x) === key);
    if (!row) return;
    setBusy(`ask:${key}`);
    try {
      const json = await pawCall('/api/paw/songs', { method: 'POST', body: { action: 'ask', link: row.link.trim(), title: row.title.trim() } });
      setChecks((c) => ({ ...c, [key]: { status: 'done', result: json.data } }));
      showToast?.(json.message, 'success');
    } catch (err) {
      showToast?.(err.message, 'danger');
    } finally { setBusy(''); }
  };
  const okIt = async (key) => {
    const r = checks[key]?.result;
    if (!r?.key) return;
    setBusy(`ok:${key}`);
    try {
      const json = await pawCall('/api/paw/songs', { method: 'PATCH', body: { key: r.key, verdict: 'ok' } });
      setChecks((c) => ({ ...c, [key]: { status: 'done', result: { ...r, verdict: 'ok', okBy: me.name } } }));
      showToast?.(json.message, 'success');
      pawChanged();
    } catch (err) {
      showToast?.(err.message, 'danger');
    } finally { setBusy(''); }
  };

  const openLibrary = async (rowId) => {
    setLibFor((cur) => (cur === rowId ? null : rowId));
    if (lib.list) return;
    try {
      const list = await loadLibrary();
      setLib((l) => ({ ...l, list, error: '' }));
    } catch (err) {
      setLib((l) => ({ ...l, error: err.message }));
    }
  };
  const pickFromLibrary = (pace, id, song) => {
    change((d) => {
      const row = d[pace].find((x) => x.id === id);
      if (row) Object.assign(row, { title: song.title, link: song.link, src: 'sp' });
    });
    setLibFor(null);
  };

  const submit = async () => {
    if (!sel) return;
    setBusy('save');
    const slowSongs = plain(draft.slow);
    const fastSongs = plain(draft.fast);
    try {
      const json = await pawCall('/api/paw/songs', { method: 'PUT', body: { scheduleId: sel.scheduleId, slowSongs, fastSongs } });
      setEdits((cur) => { const n = { ...cur }; delete n[sel.scheduleId]; return n; });
      showToast?.(json.message, 'success');
      pawChanged();
    } catch (err) {
      // The server's own check: show its answer on each song.
      const list = [...slowSongs, ...fastSongs];
      if (Array.isArray(err.data?.checks)) {
        setChecks((c) => {
          const n = { ...c };
          err.data.checks.forEach((r, i) => { const k = keyOf({ title: list[i]?.title || '', link: list[i]?.link || '' }); if (k) n[k] = { status: 'done', result: r }; });
          return n;
        });
      }
      showToast?.(err.message, 'danger');
    } finally { setBusy(''); }
  };

  // ---------------------------------------------------------------- Song list
  const songRow = (pace, x, i, list) => {
    const key = keyOf(x);
    const c = key ? checks[key] : null;
    const v = c?.status === 'done' ? c.result.verdict : '';
    const link = x.link.trim();
    return (
      <div key={x.id} className={`pw-songrow ${v ? `v-${v}` : ''}`}>
        <span className="pw-songnum">{i + 1}</span>
        <div className="pw-songbody">
          <div className="pw-songtop">
            <input className="pw-input pw-songtitle" maxLength={200} placeholder="Song title (filled in from the link)" aria-label="Song title" value={x.title} onChange={(e) => setField(pace, x.id, 'title', e.target.value)} />
            <div className="pw-srcseg" role="group" aria-label="Where the song is">
              <button type="button" aria-pressed={x.src === 'yt'} onClick={() => setField(pace, x.id, 'src', 'yt')}><i className="fab fa-youtube" aria-hidden="true"></i>YouTube</button>
              <button type="button" aria-pressed={x.src === 'sp'} onClick={() => setField(pace, x.id, 'src', 'sp')}><i className="fab fa-spotify" aria-hidden="true"></i>Spotify</button>
            </div>
            <div className="pw-songtools-row">
              <button type="button" className="pw-iconbtn" aria-label="Move up" title="Move up" disabled={i === 0} onClick={() => change((d) => { const a = d[pace]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; })}><i className="fas fa-arrow-up"></i></button>
              <button type="button" className="pw-iconbtn" aria-label="Move down" title="Move down" disabled={i === list.length - 1} onClick={() => change((d) => { const a = d[pace]; [a[i + 1], a[i]] = [a[i], a[i + 1]]; })}><i className="fas fa-arrow-down"></i></button>
              <button type="button" className="pw-iconbtn" aria-label="Pick from the Song Library" title="Song Library" onClick={() => openLibrary(x.id)}><i className="fas fa-book-open"></i></button>
              <button type="button" className="pw-iconbtn" aria-label="Remove song" title="Remove" onClick={() => change((d) => { d[pace] = d[pace].filter((r) => r.id !== x.id); })}><i className="fas fa-trash"></i></button>
            </div>
          </div>
          <div className="pw-paste">
            <input className="pw-input" inputMode="url" autoComplete="off" spellCheck={false} maxLength={500}
              aria-label={`${pace === 'slow' ? 'Slow' : 'Fast'} song ${i + 1} link`}
              placeholder={x.src === 'sp' ? 'Paste the Spotify song link (Share > Copy link)' : 'Paste the YouTube link (Share > Copy)'}
              value={x.link} onChange={(e) => setField(pace, x.id, 'link', e.target.value)}
              onPaste={(e) => { const t = e.clipboardData?.getData('text'); if (t) { e.preventDefault(); setField(pace, x.id, 'link', t.trim()); } }} />
            {link
              ? <a className="pw-btn sec sm" href={link} target="_blank" rel="noopener noreferrer" title={`Open in ${YT_LINK.test(link) ? 'YouTube' : SP_LINK.test(link) ? 'Spotify' : 'a new tab'}`}><i className={`fab ${SP_LINK.test(link) ? 'fa-spotify' : 'fa-youtube'}`} aria-hidden="true"></i>Open</a>
              : x.title.trim() && <a className="pw-btn sec sm" href={searchUrl(x.src, x.title.trim())} target="_blank" rel="noopener noreferrer"><i className="fas fa-magnifying-glass" aria-hidden="true"></i>Find</a>}
            <input className="pw-input pw-songnote" maxLength={300} placeholder="Note for the team (key, who starts…)" aria-label="Note for the team" value={x.instructions} onChange={(e) => setField(pace, x.id, 'instructions', e.target.value)} />
          </div>
          {!key && <div className="pw-verdict"><i className="fas fa-link" aria-hidden="true"></i>Paste a YouTube or Spotify link. It is checked as a worship song right away.</div>}
          <Verdict c={c} canOk={me.canPlot} busy={busy === `ask:${key}` || busy === `ok:${key}`}
            onAsk={() => ask(key)} onOk={() => okIt(key)} onRetry={() => recheck(key)} onChange={() => openLibrary(x.id)} />
          {libFor === x.id && (
            <div className="pw-songtools">
              <input className="pw-input" placeholder="Search the Song Library" value={lib.q} onChange={(e) => setLib((l) => ({ ...l, q: e.target.value }))} autoFocus />
              {lib.error && <Alert tone="warn">{lib.error}</Alert>}
              {!lib.list && !lib.error && <div className="pw-loading" style={{ padding: 12 }}><span className="pw-spin sm" /> Loading the library…</div>}
              {lib.list && (
                <div className="pw-libpick">
                  {lib.list.filter((s) => !lib.q || nk(`${s.title} ${s.artist}`).includes(nk(lib.q))).slice(0, 60).map((s) => (
                    <button key={s.link} type="button" onClick={() => pickFromLibrary(pace, x.id, s)}>
                      <i className="fab fa-spotify" style={{ color: '#1a9e4b' }} aria-hidden="true"></i><b>{s.title}</b><small>{s.artist}</small>
                    </button>
                  ))}
                  {!lib.list.length && <p className="pw-bell-empty">The Song Library has no Spotify songs yet.</p>}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  let listBody = null;
  if (tab === 'list') {
    if (!shown) {
      listBody = loading ? <div className="pw-loading"><span className="pw-spin" /> Loading…</div> : <Empty icon="fa-wifi">{error || 'Could not load the song lists.'}</Empty>;
    } else if (!lineups.length) {
      listBody = <Empty icon="fa-calendar-plus">No lineups in {monthLabel(month)} yet. Song lists open once the Schedule Plotter plans a Sunday.</Empty>;
    } else {
      const filled = draft ? plain([...draft.slow, ...draft.fast]) : [];
      const states = filled.map((x) => checks[keyOf({ title: x.title, link: x.link })]);
      const checking = states.some((c) => !c || c.status === 'checking');
      const notOk = states.filter((c) => c && (c.status === 'error' || (c.status === 'done' && c.result.verdict !== 'ok'))).length;
      const canSubmit = editable && dirty && filled.length > 0 && !checking && !notOk && busy !== 'save';
      const mineToLead = nk(sel.songLeader) === nk(me.name);
      listBody = (
        <>
          <div className="pw-picksun" role="group" aria-label="Sundays">
            {lineups.map((l) => (
              <button key={l.scheduleId} type="button" className="pw-ds" aria-pressed={sel.scheduleId === l.scheduleId} onClick={() => { setPicked(l.date); setLibFor(null); }}>
                <b>{dayNum(l.date)}</b>
                <span><small>{fmt(l.date, { weekday: 'short', month: 'short' })}</small><small>{nk(l.songLeader) === nk(me.name) ? 'You lead' : firstName(l.songLeader) || 'No leader'}</small></span>
                <i className={`pw-sd ${l.slowSongs.length + l.fastSongs.length ? 'ok' : l.date >= shown.today ? 'warn' : ''}`} aria-hidden="true"></i>
              </button>
            ))}
          </div>
          <section className="pw-card">
            <div className="pw-card-h">
              <h4><i className="fas fa-list-ol" aria-hidden="true"></i> {longDay(sel.date)}</h4>
              <small>{mineToLead ? 'You lead worship' : `Led by ${sel.songLeader || 'no one yet'}`}</small>
              {(mineToLead || me.isAdmin) && <button type="button" className="pw-btn sec sm" onClick={() => setAttendance(sel)}><i className="fas fa-clipboard-check" aria-hidden="true"></i>Attendance</button>}
            </div>
            {!editable && (
              <Alert tone="info">
                {sel.date < shown.today ? 'This Sunday is done; its songs stay as they were.' : `Only ${firstName(sel.songLeader) || 'the Song Leader'}, the Schedule Plotter or an admin can change these songs.`}
              </Alert>
            )}
            {editable ? (
              <div className="pw-songb">
                <div className="pw-songcols">
                {[['slow', 'Slow songs'], ['fast', 'Fast songs']].map(([pace, label]) => (
                  <div key={pace} className="pw-songb">
                    <h5 className="pw-sec-h"><span className={`pw-pace ${pace === 'fast' ? 'fast' : ''}`}>{pace === 'fast' ? 'Fast' : 'Slow'}</span> {label} ({draft[pace].length}/{MAX_SONGS})</h5>
                    {draft[pace].map((x, i, list) => songRow(pace, x, i, list))}
                    {draft[pace].length < MAX_SONGS && (
                      <button type="button" className="pw-add" style={{ alignSelf: 'flex-start' }} onClick={() => change((d) => { d[pace].push({ id: newId(), title: '', link: '', instructions: '', src: 'yt' }); })}>
                        <i className="fas fa-plus" aria-hidden="true"></i>Add a {pace} song
                      </button>
                    )}
                  </div>
                ))}
                </div>
                <div className="pw-submitbar">
                  <span>
                    {!filled.length ? 'Add at least one song.'
                      : checking ? 'Checking the songs…'
                        : notOk ? `${notOk} song${notOk === 1 ? '' : 's'} can't go yet. Change ${notOk === 1 ? 'it' : 'them'}, or get an OK.`
                          : dirty ? `All ${filled.length} checked as worship songs. Media and the team are told when you submit.`
                            : 'Saved. Change a song to submit again.'}
                  </span>
                  <div className="pw-btns">
                    {dirty && <button type="button" className="pw-btn sec" disabled={busy === 'save'} onClick={() => setEdits((cur) => { const n = { ...cur }; delete n[sel.scheduleId]; return n; })}>Undo</button>}
                    <button type="button" className="pw-btn" disabled={!canSubmit} onClick={submit}
                      title={canSubmit ? '' : notOk ? 'Every song must be a worship song first' : ''}>
                      {busy === 'save' ? 'Submitting…' : (sel.slowSongs.length + sel.fastSongs.length) ? 'Submit changes' : 'Submit song list'}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              (sel.slowSongs.length + sel.fastSongs.length) ? (
                <div className="pw-songs">
                  {[...sel.slowSongs.map((s) => ({ ...s, pace: 'Slow' })), ...sel.fastSongs.map((s) => ({ ...s, pace: 'Fast' }))].map((s, i) => (
                    <div key={`${s.pace}-${i}`} className="pw-sr">
                      <span className={`pw-pace ${s.pace === 'Fast' ? 'fast' : ''}`}>{s.pace}</span>
                      <div><b>{s.title || 'Untitled'}</b><br /><SongSource link={s.link} />{s.instructions && <small className="pw-note"> · {s.instructions}</small>}</div>
                      {s.link ? <a className="pw-btn sec sm" href={s.link} target="_blank" rel="noopener noreferrer"><i className="fas fa-play" aria-hidden="true"></i>Play</a> : <span />}
                    </div>
                  ))}
                </div>
              ) : <Empty icon="fa-music">No songs yet for this Sunday.</Empty>
            )}
          </section>
        </>
      );
    }
  }

  const tabs = [
    { key: 'list', label: 'Song list', icon: 'fa-list-ol' },
    ...(lyricsAllowed ? [{ key: 'lyrics', label: 'Lyrics', icon: 'fa-closed-captioning' }] : []),
    { key: 'practice', label: 'Practice', icon: 'fa-microphone' },
    { key: 'library', label: 'Song Library', icon: 'fa-book-open' },
  ];
  const current = tabs.some((t) => t.key === tab) ? tab : 'list';
  const monthNav = (
    <div className="pw-monthnav">
      <button type="button" className="pw-iconbtn" onClick={() => { setMonth((m) => addMonths(m, -1)); setPicked(null); setLibFor(null); }} aria-label="Previous month"><i className="fas fa-chevron-left"></i></button>
      <span>{monthLabel(month)}</span>
      <button type="button" className="pw-iconbtn" onClick={() => { setMonth((m) => addMonths(m, 1)); setPicked(null); setLibFor(null); }} aria-label="Next month"><i className="fas fa-chevron-right"></i></button>
    </div>
  );
  return (
    <PawShell title="Songs & Lyrics" role={roleWord(me)} onBellChanged={onBellChanged} right={current === 'list' ? monthNav : null} onOpen={onOpen}
      tabs={tabs} tab={current} onTab={setTab}>
      {current === 'list' && shown && error && <Alert tone="warn">{error} Showing what was loaded last.</Alert>}
      {current === 'list' && listBody}
      {current === 'lyrics' && <div className="pw-legacy">{renderLyrics?.()}</div>}
      {current === 'practice' && <div className="pw-legacy">{renderPractice?.()}</div>}
      {current === 'library' && <div className="pw-legacy">{renderLibrary?.()}</div>}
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
