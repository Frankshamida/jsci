'use client';

// Export on the Events RFID page: pick what, who, which columns and the file
// type, see the first rows, download. One exportDoc `spec` makes the PDF, the
// Excel sheet, the Word file and the CSV, so all four say the same thing.
// The short summary on top comes from the counts (lib/rfidInsights), never
// from the AI, and can be edited before it downloads.

import { useEffect, useMemo, useState } from 'react';
import { buildXlsx, buildDocx, buildCsv, downloadBlob, safeFilename } from '@/lib/exportDoc';
import { buildPdf, loadLogoJpeg } from '@/lib/pdfWriter';
import { formatUid } from '@/lib/rfid';
import { eventTodayKey } from '@/lib/eventFormat';
import {
  cameOn, doorFacts, doorSummary, eventSpan, eventTapResult, eventTiming, eventsBrief, manilaDayKey, manilaTime, memberFacts, memberSummary, shortDate, tapResult,
} from '@/lib/rfidInsights';
import { JOY_IMG } from './parts';

const FORMATS = [
  { id: 'pdf', label: 'PDF', icon: 'fa-file-pdf', ext: 'pdf' },
  { id: 'xlsx', label: 'Excel', icon: 'fa-file-excel', ext: 'xlsx' },
  { id: 'docx', label: 'Word', icon: 'fa-file-word', ext: 'docx' },
  { id: 'csv', label: 'CSV', icon: 'fa-file-csv', ext: 'csv' },
];

let logoPromise = null;
const logo = () => { logoPromise = logoPromise || loadLogoJpeg().catch(() => null); return logoPromise; };

const NO_DAYS = [];
const when = (iso) => (iso ? `${shortDate(iso)}, ${manilaTime(iso)}` : '');
const col = (key, label, width, value, on = true) => ({ key, label, width, value, on });

// What can be exported from each view.
function kindsFor(type, hasList) {
  const list = hasList ? [{ id: 'joy', title: 'Joy’s list', desc: 'The people Joy just named, as a list.' }] : [];
  if (type === 'event') {
    return [
      ...list,
      { id: 'door', title: 'Door list', desc: 'Each person, their card and when they came each day.' },
      { id: 'cards', title: 'Cards', desc: 'Who has which card, and who still needs one.' },
      { id: 'taps', title: 'Tap log', desc: 'Every tap at this event’s door, with time and result.' },
      { id: 'returns', title: 'Card returns', desc: 'Cards taken back, and when.' },
    ];
  }
  if (type === 'members') {
    return [
      ...list,
      { id: 'members', title: 'Members and cards', desc: 'Every member, their card and their last tap.' },
      { id: 'mtaps', title: 'Tap log', desc: 'The latest member-card taps.' },
    ];
  }
  return [...list, { id: 'events', title: 'All events', desc: 'Each event with its verified, carded and checked-in counts.' }];
}

// Who can be picked, per kind. Nothing until the counts it needs are there:
// the kind left over from the last opening can belong to another view for
// the one render before the opening effect resets it.
function whoFor(kind, ctx, facts) {
  if (kind === 'door' && facts?.inDay) {
    const dl = facts.multiDay ? ` · ${facts.dayLabel}` : '';
    return [['all', `Everyone ${facts.total}`], ['in', `Came${dl} ${facts.inDay.length}`], ['notin', `Not in${dl} ${facts.notIn.length}`], ['nocard', `No card ${facts.noCard.length}`]];
  }
  if (kind === 'cards' && facts?.noCard) return [['all', `Everyone ${facts.total}`], ['has', `Has a card ${facts.carded}`], ['nocard', `No card ${facts.noCard.length}`]];
  if (kind === 'taps') return [['today', 'Today'], ['all', 'Every day']];
  if (kind === 'members' && ctx.mfacts) {
    const f = ctx.mfacts;
    return [['all', `Everyone ${f.total}`], ['nocard', `No card ${f.noCard.length}`], ['quiet', `Not seen in 4 weeks ${f.quiet.length}`], ['lost', `Marked lost ${f.lost.length}`]];
  }
  return [];
}

export default function RfidExportDialog({ open, onClose, ctx, preset, actorId, by }) {
  const type = ctx?.type || 'event';
  const facts = useMemo(() => (type === 'event' && ctx
    ? doorFacts({ regs: ctx.regs || [], summary: ctx.summary, days: ctx.days || [], dayNumber: ctx.day, scans: ctx.scans || [] })
    : null), [type, ctx]);
  const mfacts = useMemo(() => (type === 'members' && ctx ? memberFacts(ctx.members || [], ctx.memberScans || []) : null), [type, ctx]);
  const kinds = useMemo(() => kindsFor(type, !!preset?.list?.people?.length), [type, preset]);

  const [kind, setKind] = useState('door');
  const [who, setWho] = useState('all');
  const [dayScope, setDayScope] = useState('all');
  // Columns turned on or off by hand: { key: true|false }. Anything not in
  // here shows its default.
  const [picked, setPicked] = useState({});
  const [format, setFormat] = useState('pdf');
  const [withSummary, setWithSummary] = useState(true);
  const [summary, setSummary] = useState('');
  const [fetched, setFetched] = useState({});
  const [loadingKind, setLoadingKind] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Every opening starts from what was asked for.
  useEffect(() => {
    if (!open) return;
    const first = preset?.kind && kinds.some((k) => k.id === preset.kind) ? preset.kind : (preset?.list ? 'joy' : kinds[0].id);
    setKind(first);
    setWho(preset?.filter && preset.filter !== 'all' ? preset.filter : (first === 'taps' ? 'today' : 'all'));
    setDayScope('all');
    setPicked({});
    setError('');
    setFetched({});
    setSummary(type === 'event' ? doorSummary(facts, ctx?.event?.title)
      : type === 'members' ? memberSummary(mfacts)
        : eventsBrief(ctx?.cards || []));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, preset]);

  useEffect(() => {
    if (!open) return undefined;
    const esc = (e) => { if (e.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open, busy, onClose]);

  // The tap log and the returns are not on the page; they are asked for the
  // first time they are picked, once per opening. A failure is kept as an
  // empty list with the error showing, so it is not asked again in a loop.
  const eventId = ctx?.event?.id || '';
  const have = !!fetched[kind];
  const kindOk = kinds.some((k) => k.id === kind);
  useEffect(() => {
    if (!open || !kindOk || !['taps', 'returns', 'mtaps'].includes(kind) || have) return undefined;
    let gone = false;
    const url = kind === 'returns'
      ? `/api/rfid/card-returns?eventId=${encodeURIComponent(eventId)}`
      : kind === 'taps'
        ? `/api/rfid/scan?eventId=${encodeURIComponent(eventId)}&limit=2000`
        : '/api/rfid/scan?scope=members&limit=200';
    setLoadingKind(kind);
    fetch(url, { headers: actorId ? { 'x-actor-id': String(actorId) } : {} })
      .then((r) => r.json())
      .then((j) => {
        if (gone) return;
        if (!j.success) throw new Error(j.message || 'Could not load that list.');
        setFetched((f) => ({ ...f, [kind]: j.data || [] }));
      })
      .catch((e) => {
        if (gone) return;
        setError(e.message || 'Could not load that list.');
        setFetched((f) => ({ ...f, [kind]: [] }));
      })
      .finally(() => { if (!gone) setLoadingKind(''); });
    return () => { gone = true; };
  }, [open, kind, kindOk, have, eventId, actorId]);

  const days = ctx?.days || NO_DAYS;
  const hasDays = ctx?.summary?.hasDays !== false;

  // The table: columns and rows for the chosen kind.
  const table = useMemo(() => {
    if (!ctx) return { columns: [], rows: [], label: '' };
    const num = (rows) => rows.map((r, i) => ({ ...r, _no: i + 1 }));
    if (kind === 'joy') {
      return {
        label: preset?.list?.title || 'Joy’s list',
        columns: [col('_no', 'No.', 6, (r) => r._no), col('name', 'Name', 40, (r) => r.name), col('note', 'Note', 54, (r) => r.note || '')],
        rows: num(preset?.list?.people || []),
      };
    }
    if (kind === 'door' && facts) {
      const base = who === 'in' ? facts.inDay : who === 'notin' ? facts.notIn : who === 'nocard' ? facts.noCard : ctx.regs || [];
      const shownDays = dayScope === 'all' ? days : days.filter((d) => d.number === Number(dayScope));
      const dayCols = shownDays.map((d) => col(`day${d.number}`, days.length > 1 ? d.label : 'Checked in', 14, (r) => {
        const c = cameOn(r, d.number, hasDays);
        return c ? (c.attended_at ? manilaTime(c.attended_at) : 'Yes') : '';
      }));
      const noCardFill = who === 'all' && facts.noCard.length > 0;
      return {
        label: `Door list${who === 'in' ? ' · came' : who === 'notin' ? ' · not in yet' : who === 'nocard' ? ' · no card yet' : ''}${dayScope !== 'all' && days.length > 1 ? ` · ${shownDays[0]?.label || ''}` : ''}`,
        columns: [
          col('_no', 'No.', 6, (r) => r._no),
          col('name', 'Name', 30, (r) => r.attendee_name),
          col('church', 'Church', 26, (r) => r.church_name || ''),
          col('mobile', 'Mobile', 16, (r) => r.attendee_mobile || '', false),
          col('card', 'Card number', 18, (r) => (r.card ? formatUid(r.card.uid) : '')),
          ...dayCols,
        ],
        rows: num(base).map((r) => (noCardFill && !r.card ? { ...r, _fill: 'FFF3CD' } : r)),
        legend: noCardFill ? [{ color: 'FFF3CD', label: 'No card yet', count: facts.noCard.length }] : undefined,
      };
    }
    if (kind === 'cards' && facts) {
      const base = who === 'has' ? (ctx.regs || []).filter((r) => r.card) : who === 'nocard' ? facts.noCard : ctx.regs || [];
      return {
        label: `Cards${who === 'has' ? ' · given out' : who === 'nocard' ? ' · still needed' : ''}`,
        columns: [
          col('_no', 'No.', 6, (r) => r._no),
          col('name', 'Name', 32, (r) => r.attendee_name),
          col('church', 'Church', 26, (r) => r.church_name || ''),
          col('mobile', 'Mobile', 16, (r) => r.attendee_mobile || '', false),
          col('card', 'Card number', 18, (r) => (r.card ? formatUid(r.card.uid) : 'No card yet')),
          col('given', 'Given', 18, (r) => (r.card?.assigned_at ? when(r.card.assigned_at) : '')),
        ],
        rows: num(base),
      };
    }
    if (kind === 'taps') {
      const all = fetched.taps || [];
      const todayKey = eventTodayKey();
      const base = who === 'today' ? all.filter((s) => manilaDayKey(s.scanned_at) === todayKey) : all;
      return {
        label: `Tap log${who === 'today' ? ' · today' : ''}`,
        columns: [
          col('time', 'Time', 20, (s) => when(s.scanned_at)),
          col('name', 'Name', 30, (s) => s.registration?.attendee_name || (s.registration_id ? 'Attendee' : 'Unknown card')),
          col('card', 'Card number', 18, (s) => formatUid(s.uid)),
          col('result', 'Result', 16, (s) => eventTapResult(s.result).label),
          col('source', 'Reader', 12, (s) => s.source || '', false),
        ],
        rows: base,
      };
    }
    if (kind === 'returns') {
      return {
        label: 'Card returns',
        columns: [
          col('time', 'Returned', 20, (r) => when(r.returned_at)),
          col('name', 'Name', 32, (r) => r.event_registrations?.attendee_name || ''),
          col('church', 'Church', 26, (r) => r.event_registrations?.church_name || ''),
          col('card', 'Card number', 18, (r) => formatUid(r.uid)),
        ],
        rows: fetched.returns || [],
      };
    }
    if (kind === 'members' && mfacts) {
      const base = who === 'nocard' ? mfacts.noCard : who === 'quiet' ? mfacts.quiet : who === 'lost' ? mfacts.lost : ctx.members || [];
      return {
        label: `Members and cards${who === 'nocard' ? ' · no card yet' : who === 'quiet' ? ' · not seen in 4 weeks' : who === 'lost' ? ' · marked lost' : ''}`,
        columns: [
          col('_no', 'No.', 6, (r) => r._no),
          col('name', 'Name', 30, (r) => r.name),
          col('ministry', 'Ministry', 22, (r) => r.user.ministry || ''),
          col('email', 'Email', 26, (r) => r.user.email || '', false),
          col('card', 'Card number', 18, (r) => (r.card ? formatUid(r.card.uid) : '')),
          col('status', 'Card', 12, (r) => (r.active ? 'Working' : r.card ? 'Marked lost' : 'None')),
          col('last', 'Last tap', 18, (r) => (r.card?.last_seen_at ? when(r.card.last_seen_at) : 'Never')),
        ],
        rows: num(base),
      };
    }
    if (kind === 'mtaps') {
      return {
        label: 'Member tap log',
        columns: [
          col('time', 'Time', 20, (s) => when(s.scanned_at)),
          col('name', 'Name', 30, (s) => (s.users ? `${s.users.firstname || ''} ${s.users.lastname || ''}`.trim() : 'Unknown card')),
          col('card', 'Card number', 18, (s) => formatUid(s.uid)),
          col('result', 'Result', 16, (s) => (s.result === 'unknown' ? 'Not linked' : tapResult(s.result).label)),
        ],
        rows: fetched.mtaps || [],
      };
    }
    if (kind === 'events') {
      return {
        label: 'All events',
        columns: [
          col('title', 'Event', 32, (e) => e.title),
          col('when', 'Dates', 22, (e) => eventSpan(e.event_date, e.end_date)),
          col('status', 'Status', 14, (e) => eventTiming(e).label),
          col('location', 'Venue', 22, (e) => e.location || '', false),
          col('verified', 'Verified', 10, (e) => e.summary?.verified ?? 0),
          col('carded', 'Have a card', 11, (e) => e.summary?.carded ?? 0),
          col('attended', 'Checked in', 11, (e) => e.summary?.attended ?? 0),
          col('missing', 'Need a card', 11, (e) => Math.max(0, (e.summary?.verified || 0) - (e.summary?.carded || 0))),
        ],
        rows: ctx.cards || [],
      };
    }
    return { columns: [], rows: [], label: '' };
  }, [ctx, kind, who, dayScope, facts, mfacts, fetched, preset, days, hasDays]);

  const isShown = (c) => (c.key in picked ? picked[c.key] : c.on);
  const columns = table.columns.filter(isShown);
  const toggleCol = (c) => setPicked((p) => ({ ...p, [c.key]: !isShown(c) }));

  const title = type === 'event' ? (ctx?.event?.title || 'Event') : type === 'members' ? 'Members’ cards' : 'Events RFID';
  const fmt = FORMATS.find((f) => f.id === format);
  const fileName = `${safeFilename(title, table.label.replace(/ · /g, ' '))}.${fmt.ext}`;
  const whoOptions = open && ctx ? whoFor(kind, { ...ctx, mfacts }, facts) : [];
  const fetching = loadingKind === kind;

  const download = async () => {
    if (!columns.length) { setError('Pick at least one column.'); return; }
    setBusy(true);
    setError('');
    try {
      const meta = [];
      if (type === 'event') {
        meta.push(['Dates', eventSpan(ctx.event?.event_date, ctx.event?.end_date)]);
        if (ctx.event?.location) meta.push(['Venue', ctx.event.location]);
      }
      meta.push(['Records', String(table.rows.length)]);
      const spec = {
        title,
        subtitle: table.label,
        meta,
        columns: columns.map(({ key, label, width, value }) => ({ key, label, width, value })),
        rows: table.rows,
        legend: table.legend,
        orientation: columns.length > 6 ? 'landscape' : 'portrait',
        footNote: `Generated ${new Date().toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })}${by ? ` by ${by}` : ''}`,
        summary: withSummary && format !== 'csv' ? summary : '',
      };
      let blob;
      if (format === 'pdf') blob = buildPdf(spec, await logo());
      else if (format === 'xlsx') blob = buildXlsx(spec);
      else if (format === 'docx') blob = buildDocx(spec);
      else blob = buildCsv(spec);
      downloadBlob(blob, fileName);
      onClose();
    } catch (e) {
      setError(e.message || 'Could not make the file.');
    } finally {
      setBusy(false);
    }
  };

  if (!open || !ctx) return null;
  const preview = table.rows.slice(0, 4);

  return (
    <div className="evt-modal-overlay" onClick={() => !busy && onClose()}>
      <div className="evt-modal rp-x" role="dialog" aria-modal="true" aria-label="Export" onClick={(e) => e.stopPropagation()}>
        <div className="evt-modal-head">
          <div>
            <h3><i className="fas fa-download"></i> Export</h3>
            <p>{title}</p>
          </div>
          <button type="button" className="evt-modal-close" onClick={onClose} disabled={busy} aria-label="Close"><i className="fas fa-times"></i></button>
        </div>
        <div className="evt-modal-body">
          {kinds.length > 1 && (
            <div className="rp-x-sec">
              <span className="rp-lbl">1 · What to export</span>
              <div className="rp-x-kinds" role="radiogroup" aria-label="What to export">
                {kinds.map((k) => (
                  <button
                    key={k.id}
                    type="button"
                    role="radio"
                    aria-checked={kind === k.id}
                    className={`rp-x-opt ${kind === k.id ? 'on' : ''}`}
                    onClick={() => { setKind(k.id); setWho(k.id === 'taps' ? 'today' : 'all'); setPicked({}); setError(''); }}
                  >
                    <span className="rp-x-radio" aria-hidden="true"></span>
                    <span><b>{k.title}</b><span>{k.desc}</span></span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {(whoOptions.length > 0 || (kind === 'door' && days.length > 1)) && (
            <div className="rp-x-row">
              {whoOptions.length > 0 && (
                <div className="rp-x-sec">
                  <span className="rp-lbl">{kind === 'taps' ? 'Which taps' : 'Who'}</span>
                  <div className="rp-seg" role="group" aria-label="Who">
                    {whoOptions.map(([k, label]) => (
                      <button key={k} type="button" className={who === k ? 'on' : ''} aria-pressed={who === k} onClick={() => setWho(k)}>{label}</button>
                    ))}
                  </div>
                </div>
              )}
              {kind === 'door' && days.length > 1 && (
                <div className="rp-x-sec">
                  <span className="rp-lbl">Days</span>
                  <div className="rp-seg" role="group" aria-label="Days">
                    <button type="button" className={dayScope === 'all' ? 'on' : ''} onClick={() => setDayScope('all')}>Every day</button>
                    {days.map((d) => (
                      <button key={d.number} type="button" className={Number(dayScope) === d.number ? 'on' : ''} onClick={() => setDayScope(String(d.number))}>{d.label}</button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="rp-x-sec">
            <span className="rp-lbl">{kinds.length > 1 ? '2 · ' : ''}Columns</span>
            <div className="rp-x-cols">
              {table.columns.map((c) => (
                <label key={c.key} className={`rp-x-col ${isShown(c) ? 'on' : ''}`}>
                  <input type="checkbox" checked={isShown(c)} onChange={() => toggleCol(c)} />{c.label}
                </label>
              ))}
            </div>
          </div>

          <div className="rp-x-sec">
            <span className="rp-lbl">{kinds.length > 1 ? '3 · ' : ''}File type</span>
            <div className="rp-seg" role="group" aria-label="File type">
              {FORMATS.map((f) => (
                <button key={f.id} type="button" className={format === f.id ? 'on' : ''} aria-pressed={format === f.id} onClick={() => setFormat(f.id)}>
                  <i className={`fas ${f.icon}`}></i>{f.label}
                </button>
              ))}
            </div>
            {format !== 'csv' && (
              <div className="rp-x-joy">
                <label>
                  <img src={JOY_IMG} alt="" />
                  <span>
                    <b>Add a short summary from Joy</b>
                    <small>A few lines above the table, from the counts. You can edit it.</small>
                  </span>
                  <input type="checkbox" checked={withSummary} onChange={(e) => setWithSummary(e.target.checked)} />
                </label>
                {withSummary && (
                  <textarea value={summary} onChange={(e) => setSummary(e.target.value)} maxLength={2000} aria-label="Summary" />
                )}
              </div>
            )}
          </div>

          <div className="rp-x-sec">
            <span className="rp-lbl">Preview · {fetching ? 'loading…' : `${table.rows.length} ${table.rows.length === 1 ? 'row' : 'rows'}`}</span>
            <div className="rp-x-preview">
              {fetching ? (
                <p className="rp-empty"><span className="rp-spin"></span> Loading…</p>
              ) : !preview.length ? (
                <p className="rp-empty">Nothing to export with these choices.</p>
              ) : (
                <table>
                  <thead><tr>{columns.map((c) => <th key={c.key}>{c.label}</th>)}</tr></thead>
                  <tbody>
                    {preview.map((r, i) => (
                      <tr key={r.id || i}>{columns.map((c) => <td key={c.key}>{String(c.value(r) ?? '')}</td>)}</tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
          {error && <p className="rp-entry-err" role="alert" style={{ margin: 0 }}>{error}</p>}
        </div>
        <div className="evt-modal-foot">
          <span className="rp-x-foot-note">Saves as <code>{fileName}</code></span>
          <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className="btn-primary" onClick={download} disabled={busy || fetching || !table.rows.length || !columns.length}>
            {busy ? <><span className="rp-spin"></span> Making the file…</> : <><i className={`fas ${fmt.icon}`}></i> Download {fmt.label}</>}
          </button>
        </div>
      </div>
    </div>
  );
}
