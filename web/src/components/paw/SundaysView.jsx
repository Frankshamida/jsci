'use client';

import { useEffect, useMemo, useState } from 'react';
import PawShell, { roleWord } from './PawShell';
import { Chip, Alert, Empty, Pill, SongSource } from './parts';
import { usePawMonth, pawCall, pawChanged, thisMonth, addMonths, monthLabel, dayNum, fmt, daysBetween, nk, firstName, clock, GROUPS, PART_LABEL } from './pawClient';

// ============================================================
// SUNDAYS - one Sunday at a glance, for everyone in My Ministry.
// Pick a Sunday from the strip: your part, practice and call time, the whole
// team by part (excused people struck through, excuses waiting striped), the
// songs, and anything missing - a part with nobody left shows in red, and
// pastors get a bell notice when that happens.
// ============================================================

const pickDefault = (data) => {
  if (!data) return null;
  const up = data.sundays.find((d) => d >= data.today);
  return up || data.sundays[0] || null;
};

// "musicians (the only one is excused)" / "dancers" for the one Missing line.
function missingWord(g, lineup) {
  const c = lineup.coverage.groups[g.key];
  const word = g.label.toLowerCase();
  return c.planned ? `${word} (${c.planned === 1 ? 'the only one is' : `all ${c.planned} are`} excused)` : word;
}
const andList = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);

export default function SundaysView({ nav, onOpen, onBellChanged, showToast }) {
  const [month, setMonth] = useState(() => (nav?.date ? nav.date.slice(0, 7) : thisMonth()));
  const [date, setDate] = useState(nav?.date || null);
  const { data, error, loading } = usePawMonth(month);
  const [busy, setBusy] = useState('');

  // A notice or another page asked for a Sunday.
  useEffect(() => {
    if (nav?.date) { setMonth(nav.date.slice(0, 7)); setDate(nav.date); }
  }, [nav?.at]); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = data && data.month === month ? data : null;
  const sel = shown && date && date.startsWith(month) ? date : pickDefault(shown);
  const lineup = shown?.lineups.find((l) => l.date === sel) || null;
  const me = shown?.me;
  const mine = lineup && me ? lineup.entries.find((e) => nk(e.name) === nk(me.name)) : null;

  const groups = useMemo(() => {
    if (!lineup) return [];
    return GROUPS.map((g) => ({ ...g, list: lineup.entries.filter((e) => e.group === g.key) }))
      .filter((g) => g.key !== 'media' || g.list.length || lineup.hasMediaColumn);
  }, [lineup]);

  const take = async (sub) => {
    setBusy(sub.id);
    try {
      const json = await pawCall('/api/paw/subs', { method: 'PUT', body: { id: sub.id, action: 'accept' } });
      showToast?.(json.message, 'success');
      pawChanged();
    } catch (err) {
      showToast?.(err.message, 'danger');
    } finally {
      setBusy('');
    }
  };

  const strip = shown ? (
    <div className="pw-strip" role="group" aria-label="Sundays this month">
      {shown.sundays.map((d) => {
        const l = shown.lineups.find((x) => x.date === d);
        const dot = !l ? '' : l.coverage.empty.length ? 'bad' : l.entries.some((e) => e.state === 'pend') ? 'warn' : 'ok';
        const songs = l ? l.slowSongs.length + l.fastSongs.length : 0;
        return (
          <button key={d} type="button" className="pw-ds" aria-pressed={sel === d} onClick={() => setDate(d)}>
            <b>{dayNum(d)}</b>
            <span><small>{fmt(d, { weekday: 'short', month: 'short' })}</small><small>{l ? (songs ? `${songs} songs` : 'Planned') : d < shown.today ? 'No lineup' : 'Not planned'}</small></span>
            <i className={`pw-sd ${dot}`} aria-hidden="true"></i>
          </button>
        );
      })}
    </div>
  ) : null;

  let body;
  if (!shown) {
    body = loading ? <div className="pw-loading"><span className="pw-spin" /> Loading the month…</div> : <Empty icon="fa-wifi">{error || 'Could not load this month.'}</Empty>;
  } else if (!lineup) {
    body = (
      <Empty icon="fa-calendar-plus" action={me.canPlot && sel >= shown.today ? <button type="button" className="pw-btn" onClick={() => onOpen(`create-lineup?tab=month&date=${sel}`)}>Plan it</button> : null}>
        {sel ? <>{fmt(sel, { weekday: 'long', month: 'long', day: 'numeric' })} is not planned yet.{me.canPlot ? '' : ' You will be told when you are on it.'}</> : 'No Sundays in this month.'}
      </Empty>
    );
  } else {
    const away = daysBetween(shown.today, lineup.date);
    const meText = me.isPastor && !mine ? 'Pastor view'
      : !mine ? (me.inTeam ? 'Rest day: you are not on this lineup' : 'The team this Sunday')
        : mine.state === 'out' ? 'You are excused'
          : mine.state === 'pend' ? `${PART_LABEL[mine.part] || mine.label}, excuse waiting`
            : mine.part === 'Song Leader' ? 'You lead worship'
              : mine.group === 'band' ? `You play ${(PART_LABEL[mine.part] || mine.label).toLowerCase()}`
                : mine.group === 'media' ? `You run ${(PART_LABEL[mine.part] || mine.label).toLowerCase()}`
                  : mine.part === 'Dancer' ? 'You dance' : 'You sing backup';
    const upcoming = lineup.date >= shown.today;
    const songCount = lineup.slowSongs.length + lineup.fastSongs.length;
    const actions = [];
    if (upcoming && mine && mine.state === 'on') actions.push(<button key="x" type="button" className="pw-btn onnavy" onClick={() => onOpen(`paw-schedule?tab=calendar&date=${lineup.date}`)}>I can&apos;t make it</button>);
    if (mine?.part === 'Song Leader' || (me.canPlot && upcoming)) actions.push(<button key="s" type="button" className={`pw-btn ${actions.length ? 'ghostnavy' : 'onnavy'}`} onClick={() => onOpen(`song-playlist?tab=list&date=${lineup.date}`)}>{songCount ? 'Song list' : mine?.part === 'Song Leader' ? 'Build song list' : 'Song list'}</button>);
    if (me.canPlot) actions.push(<button key="p" type="button" className="pw-btn ghostnavy" onClick={() => onOpen(`create-lineup?tab=month&date=${lineup.date}`)}>Open in planner</button>);
    if (me.canEditLyrics && songCount && !me.canPlot) actions.push(<button key="l" type="button" className="pw-btn ghostnavy" onClick={() => onOpen('song-playlist?tab=lyrics')}>Lyrics</button>);

    const pending = lineup.entries.filter((e) => e.state === 'pend');
    const subsHere = (shown.openSubs || []).filter((x) => x.date === lineup.date);
    body = (
      <>
        <section className="pw-sunhero">
          <div className="pw-sh-date"><small>Sunday</small><b>{dayNum(lineup.date)}</b><span>{fmt(lineup.date, { month: 'long', year: 'numeric' })}</span></div>
          <div className="pw-sh-main">
            <div className="pw-sh-me">{meText}</div>
            <div className="pw-sh-meta">
              {lineup.practiceDate && <span><i className="fas fa-clock" aria-hidden="true"></i>Practice {fmt(lineup.practiceDate, { weekday: 'short', month: 'short', day: 'numeric' })}{lineup.practiceTime ? `, ${clock(lineup.practiceTime)}` : ''}</span>}
              {lineup.callTime && <span><i className="fas fa-location-dot" aria-hidden="true"></i>Call time {clock(lineup.callTime)}</span>}
              <span><i className="fas fa-hourglass-half" aria-hidden="true"></i>{away > 1 ? `${away} days away` : away === 1 ? 'Tomorrow' : away === 0 ? 'Today' : 'Done'}</span>
              {lineup.originalSongLeader && <span><i className="fas fa-people-arrows" aria-hidden="true"></i>{firstName(lineup.songLeader)} covers {firstName(lineup.originalSongLeader)}</span>}
            </div>
          </div>
          {actions.length > 0 && <div className="pw-sh-act">{actions}</div>}
        </section>

        {lineup.coverage.empty.length > 0 && (
          <Alert tone="bad">
            <span className="pw-missing">
              <b>Missing this Sunday:</b> {andList(lineup.coverage.empty.map((k) => missingWord(GROUPS.find((x) => x.key === k), lineup)))}. Worship goes on with the rest of the team.
              {me.isPastor ? ' You were told in your bell.' : me.canPlot && upcoming
                ? <button type="button" className="pw-link" onClick={() => onOpen(`create-lineup?tab=month&date=${lineup.date}`)}>Pick someone in the Lineup Planner</button>
                : ''}
            </span>
          </Alert>
        )}
        {(me.canPlot || me.isPastor) && pending.length > 0 && (
          <Alert tone="warn">
            <b>{pending.length} excuse{pending.length === 1 ? '' : 's'} waiting:</b> {pending.map((e) => `${firstName(e.name)} (${PART_LABEL[e.part] || e.label})`).join(', ')}.
            {me.canPlot ? <> <button type="button" className="pw-link" onClick={() => onOpen('create-lineup?tab=requests')}>Decide in Requests</button></> : ' You hear if a part ends up empty.'}
          </Alert>
        )}
        {subsHere.map((x) => (
          <Alert key={x.id} tone="info" icon="fa-people-arrows">
            <b>{x.requesterName} needs a {x.part}.</b> You hold that part and are free this Sunday.
            <div className="pw-btns"><button type="button" className="pw-btn sm" disabled={busy === x.id} onClick={() => take(x)}>{busy === x.id ? 'Taking…' : `I'll cover for ${firstName(x.requesterName)}`}</button></div>
          </Alert>
        ))}

        <div className="pw-sungrid">
        <div className="pw-team">
          {groups.map((g) => {
            const live = g.list.filter((e) => e.state !== 'out').length;
            const chip = (e) => (
              <Chip key={`${e.part}-${e.name}`} name={e.name} picture={e.picture} group={g.key} state={e.state}
                tag={e.state === 'out' ? 'Excused' : e.state === 'pend' ? 'Excuse waiting' : e.needsSub ? 'Needs a sub' : g.key === 'band' || g.key === 'media' ? PART_LABEL[e.part] : ''} />
            );
            return (
              <section key={g.key} className={`pw-tp g-${g.key}`}>
                <header>
                  <i className={`fas ${g.icon}`} aria-hidden="true"></i>
                  <b>{g.label}</b>
                  <span className={`pw-tp-n ${live ? '' : 'bad'}`}>{live ? `${live} serving` : 'None'}</span>
                </header>
                {g.key === 'sing' ? (
                  <>
                    <div className="pw-sl">Song Leader</div>
                    <div className="pw-chips">{g.list.filter((e) => e.part === 'Song Leader').map(chip)}</div>
                    <div className="pw-sl">Backup</div>
                    <div className="pw-chips">{g.list.filter((e) => e.part === 'Backup Singer').map(chip)}{!g.list.some((e) => e.part === 'Backup Singer') && <small className="pw-none">None</small>}</div>
                  </>
                ) : (
                  <div className="pw-chips">{g.list.map(chip)}{!g.list.length && <small className="pw-none">None on this lineup</small>}</div>
                )}
              </section>
            );
          })}
        </div>

        <section className="pw-card">
          <div className="pw-card-h"><h4>Songs</h4>{songCount > 0 && <small>Checked as worship songs</small>}</div>
          {songCount ? (
            <div className="pw-songs">
              {[...lineup.slowSongs.map((s) => ({ ...s, pace: 'Slow' })), ...lineup.fastSongs.map((s) => ({ ...s, pace: 'Fast' }))].map((s, i) => (
                <div key={`${s.pace}-${i}`} className="pw-sr">
                  <span className={`pw-pace ${s.pace === 'Fast' ? 'fast' : ''}`}>{s.pace}</span>
                  <div><b>{s.title || 'Untitled'}</b><br /><SongSource link={s.link} />{s.instructions && <small className="pw-note"> · {s.instructions}</small>}</div>
                  {s.link ? <a className="pw-btn sec sm" href={s.link} target="_blank" rel="noopener noreferrer"><i className="fas fa-play" aria-hidden="true"></i>Play</a> : <span />}
                </div>
              ))}
            </div>
          ) : (
            <p className="pw-none">{firstName(lineup.songLeader) || 'The Song Leader'} has not added songs yet.</p>
          )}
        </section>
        </div>
      </>
    );
  }

  const monthNav = (
    <div className="pw-monthnav">
      <button type="button" className="pw-iconbtn" onClick={() => { setMonth((m) => addMonths(m, -1)); setDate(null); }} aria-label="Previous month"><i className="fas fa-chevron-left"></i></button>
      <span>{monthLabel(month)}</span>
      <button type="button" className="pw-iconbtn" onClick={() => { setMonth((m) => addMonths(m, 1)); setDate(null); }} aria-label="Next month"><i className="fas fa-chevron-right"></i></button>
    </div>
  );

  return (
    <PawShell title="Sundays" role={roleWord(me)} onBellChanged={onBellChanged} right={monthNav} onOpen={onOpen}>
      {strip}
      {shown && error && <Alert tone="warn">{error} Showing what was loaded last.</Alert>}
      {body}
      {shown && me && !me.inTeam && !me.canPlot && !me.isPastor && (
        <p className="pw-foot"><Pill tone="grey">Tip</Pill> Ask an admin to add your part in Ministry Roles to be put on lineups.</p>
      )}
    </PawShell>
  );
}
