'use client';

// Every download on Reports & Logs: pick what, set its options, see the first
// rows, pick PDF, Excel, Word or CSV. One exportDoc `spec` makes all four
// files, so they always say the same thing. Each download is written to the
// audit log (who, which report, which format).
//
//   church     the church report Joy drafts; every line can be edited first
//   directory  everyone by role and ministry (email and phone for Admins)
//   register   one month of attendance marks, person by service
//   audit      the audit log as filtered on the page
//   cloud      this month's Cloudinary credits and the daily readings
//   files      the largest Cloudinary files

import { useEffect, useMemo, useState } from 'react';
import { buildCsv, buildDocx, buildXlsx, downloadBlob, safeFilename } from '@/lib/exportDoc';
import { buildPdf, loadLogoJpeg } from '@/lib/pdfWriter';
import {
  PERIODS, fmtBytes, fmtCredits, manilaDay, monthKey, monthLabel, peso, shortDay,
} from '@/lib/reportsLogs';
import { api, askJoy, plural } from './parts';

const FORMATS = [
  { id: 'pdf', label: 'PDF', icon: 'fa-file-pdf', ext: 'pdf' },
  { id: 'docx', label: 'Word', icon: 'fa-file-word', ext: 'docx' },
  { id: 'xlsx', label: 'Excel', icon: 'fa-file-excel', ext: 'xlsx' },
  { id: 'csv', label: 'CSV', icon: 'fa-file-csv', ext: 'csv' },
];

export const KINDS = {
  church: { title: 'Church report', icon: 'fa-file-lines', desc: 'People, attendance, events and community for one period. Joy writes it; you edit it.' },
  directory: { title: 'Member directory', icon: 'fa-address-book', desc: 'Everyone by role and ministry.' },
  register: { title: 'Attendance register', icon: 'fa-clipboard-check', desc: 'Every person against every service of a month, with totals.' },
  audit: { title: 'Audit log', icon: 'fa-clock-rotate-left', desc: 'Who did what and when, with the filters you have on.' },
  cloud: { title: 'Cloudinary usage', icon: 'fa-cloud', desc: 'This month’s credits, and one reading a day.' },
  files: { title: 'Largest files', icon: 'fa-photo-film', desc: 'The biggest photos and videos, and their folders.' },
};

let logoPromise = null;
const logo = () => { logoPromise = logoPromise || loadLogoJpeg().catch(() => null); return logoPromise; };
const col = (key, label, width, value, align) => ({ key, label, width, value, align });
const cell = (row, c) => {
  const v = typeof c.value === 'function' ? c.value(row) : row[c.key];
  return v === null || v === undefined ? '' : String(v);
};
const stamp = () => new Date().toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
const thisMonth = () => monthKey(manilaDay());
const dated = (day) => (day ? `${shortDay(day)}, ${String(day).slice(0, 4)}` : '');

function churchFigures(f) {
  const p = f.period;
  const rows = [
    ['People with an account', `${f.people.total} (${f.people.verified} verified, ${f.people.verifiedPct}%)`],
    ['Waiting to be verified', String(f.people.waiting)],
    [`New accounts (${p.short})`, `${f.people.newInPeriod}${f.people.newBefore !== null ? ` (${f.people.newBefore} in ${p.prevShort})` : ''}`],
  ];
  if (f.attendance) rows.push(['Services with attendance', `${f.attendance.services} · about ${f.attendance.avgPerService} a service`]);
  rows.push(['Upcoming events', `${f.events.upcoming}${f.events.next ? ` · next: ${f.events.next.title}, ${shortDay(f.events.next.date)} (${f.events.next.registered} registered)` : ''}`]);
  rows.push([`Community posts (${p.short})`, String(f.community.postsInPeriod)]);
  rows.push(['Live announcements', String(f.announcements.live)]);
  if (f.visitors) rows.push([`Visit requests (${p.short})`, String(f.visitors.inPeriod)]);
  if (f.giving) {
    rows.push([`Confirmed giving (${p.short})`, `${peso(f.giving.confirmedTotal)} from ${plural(f.giving.gifts, 'gift')}`]);
    f.giving.funds.forEach((x) => rows.push([`  ${x.fund}`, peso(x.amount)]));
    rows.push(['Gifts to confirm', String(f.giving.pending)]);
  }
  return rows.map(([topic, text]) => ({ topic, text }));
}

export default function DownloadDialog({ open, onClose, actorId, userName, kinds, initial, isAdmin, audit, cloud }) {
  const [kind, setKind] = useState(kinds[0]);
  const [format, setFormat] = useState('pdf');
  const [period, setPeriod] = useState('month');
  const [draft, setDraft] = useState(null);
  const [facts, setFacts] = useState(null);
  const [contacts, setContacts] = useState(false);
  const [month, setMonth] = useState(thisMonth);
  const [data, setData] = useState({});
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // False until an opening has set its starting state, so nothing is loaded
  // with the last opening's draft or period.
  const [armed, setArmed] = useState(false);

  // Every opening starts from what was asked for.
  useEffect(() => {
    if (!open) { setArmed(false); return; }
    const k = initial?.kind && kinds.includes(initial.kind) ? initial.kind : kinds[0];
    setKind(k);
    setError('');
    setData({});
    if (initial?.period) setPeriod(initial.period);
    setDraft(initial?.draft ? { title: initial.draft.title, sections: initial.draft.sections.map((s) => ({ ...s })), period: initial.draft.period?.key || initial.period || 'month' } : null);
    setFacts(null);
    setArmed(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initial]);

  useEffect(() => {
    if (!open) return undefined;
    const esc = (e) => { if (e.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open, busy, onClose]);

  // What each kind needs, asked for when it is picked.
  const need = kind === 'church' ? `church:${period}`
    : kind === 'directory' ? `people:${contacts ? 1 : 0}`
      : kind === 'register' ? `register:${month}`
        : kind === 'files' ? 'files' : '';
  const have = kind === 'church' ? !!(facts?.period?.key === period && draft?.period === period) : !!data[need];
  useEffect(() => {
    if (!open || !armed || !need || have) return undefined;
    let gone = false;
    setLoading(true);
    setError('');
    const run = async () => {
      if (kind === 'church') {
        const [f, d] = await Promise.all([
          facts && facts.period?.key === period ? facts : api(`/api/reports?type=dashboard&period=${period}`, actorId),
          draft && draft.period === period ? draft : askJoy(actorId, { scope: 'reports', mode: 'report', period }),
        ]);
        if (gone) return;
        setFacts(f);
        // Edits already made to this period's draft are kept.
        setDraft((cur) => (cur && cur.period === period ? cur : { title: d.title, sections: d.sections, period, by: d.by }));
        return;
      }
      const url = kind === 'directory' ? `/api/reports?type=people${contacts ? '&contacts=1' : ''}`
        : kind === 'register' ? `/api/reports?type=register&month=${month}` : `/api/cloudinary/files?actorId=${actorId}`;
      const d = await api(url, actorId);
      if (!gone) setData((x) => ({ ...x, [need]: d }));
    };
    run().catch((e) => { if (!gone) { setError(e.message); setData((x) => ({ ...x, [need]: { failed: true } })); } })
      .finally(() => { if (!gone) setLoading(false); });
    return () => { gone = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, armed, need, have]);

  const table = useMemo(() => {
    const none = { title: KINDS[kind]?.title || '', subtitle: '', meta: [], columns: [], rows: [] };
    if (kind === 'church') {
      if (!facts || !draft) return none;
      const sections = draft.sections.filter((s) => s.heading.trim() || s.text.trim());
      return {
        title: draft.title || 'Church Report',
        subtitle: 'Prepared for the pastors',
        meta: [['Period', facts.period.label], ['Prepared by', userName], ['Figures as of', stamp()]],
        columns: [col('topic', 'Topic', 24), col('text', 'Report', 76)],
        rows: [
          ...sections.map((s) => ({ topic: s.heading, text: s.text })),
          { topic: 'KEY FIGURES', text: '', _fill: 'F4EDDC' },
          ...churchFigures(facts),
        ],
        count: sections.length,
        orientation: 'portrait',
      };
    }
    if (kind === 'directory') {
      const d = data[need];
      if (!d?.rows) return none;
      const withContacts = !!d.contacts;
      const verified = d.rows.filter((r) => r.status === 'Verified').length;
      return {
        title: 'Member Directory',
        subtitle: withContacts ? 'With email and phone - keep this private' : 'Names, roles and ministries',
        meta: [['Accounts', String(d.rows.length)], ['Verified', String(verified)], ['Prepared by', userName]],
        summary: `${plural(d.rows.length, 'account')}, ${verified} verified. Sorted by name.`,
        columns: [
          col('_no', 'No.', 5, (r) => r._no),
          col('name', 'Name', 22),
          col('memberId', 'Member ID', 11),
          col('roles', 'Roles', 18),
          col('ministry', 'Ministry', 14),
          col('position', 'Position', 12),
          col('status', 'Status', 10),
          col('joined', 'Joined', 10, (r) => dated(r.joined)),
          ...(withContacts ? [col('email', 'Email', 22), col('phone', 'Phone', 13)] : []),
        ],
        rows: d.rows.map((r, i) => ({ ...r, _no: i + 1 })),
        orientation: 'landscape',
      };
    }
    if (kind === 'register') {
      const d = data[need];
      if (!d?.people) return none;
      const tally = (p, m) => Object.values(p.marks).filter((x) => x === m).length;
      const dateCols = d.dates.map((day) => col(`d${day}`, shortDay(day), 6, (r) => (r._total ? r.marks[day] : r.marks[day] || ''), 'center'));
      const totals = { name: 'Came (present or late)', ministry: '', _total: true, _fill: 'F4EDDC', marks: {} };
      d.dates.forEach((day) => { totals.marks[day] = String(d.people.filter((p) => p.marks[day] === 'P' || p.marks[day] === 'L').length); });
      return {
        title: 'Attendance Register',
        subtitle: monthLabel(d.month, { month: 'long', year: 'numeric' }),
        meta: [['Services', String(d.dates.length)], ['People marked', String(d.people.length)], ['Prepared by', userName]],
        summary: d.dates.length ? 'P present · L late · A absent · E excused. A blank means no mark that day.' : 'No attendance was marked in this month.',
        columns: [
          col('name', 'Name', 22),
          col('ministry', 'Ministry', 14),
          ...dateCols,
          col('p', 'P', 4, (r) => (r._total ? '' : tally(r, 'P')), 'center'),
          col('l', 'L', 4, (r) => (r._total ? '' : tally(r, 'L')), 'center'),
          col('a', 'A', 4, (r) => (r._total ? '' : tally(r, 'A')), 'center'),
          col('e', 'E', 4, (r) => (r._total ? '' : tally(r, 'E')), 'center'),
        ],
        rows: d.people.length ? [...d.people, totals] : [],
        count: d.people.length,
        orientation: d.dates.length > 3 ? 'landscape' : 'portrait',
      };
    }
    if (kind === 'audit') {
      const list = audit?.entries || [];
      const flagged = audit?.flags || new Map();
      const tests = list.filter((e) => e.test).length;
      const legend = [];
      if (flagged.size) legend.push({ color: 'FDE2E1', label: 'Needs a look', count: list.filter((e) => flagged.has(e.id)).length });
      if (tests) legend.push({ color: 'EEEEEE', label: 'Test data', count: tests });
      return {
        title: 'Audit Log',
        subtitle: audit?.label || 'Every change',
        meta: [['Showing', audit?.label || ''], ['Entries', String(list.length)], ['Prepared by', userName]],
        summary: audit?.brief || '',
        legend: legend.length ? legend : undefined,
        columns: [
          col('date', 'Date', 10, (e) => dated(e.day)),
          col('time', 'Time', 8),
          col('who', 'Who', 16),
          col('role', 'Role', 12),
          col('area', 'Area', 11, (e) => e.areaLabel),
          col('text', 'What happened', 33),
          col('verb', 'Kind', 10),
        ],
        rows: list.map((e) => (flagged.has(e.id) ? { ...e, _fill: 'FDE2E1' } : e.test ? { ...e, _fill: 'EEEEEE' } : e)),
        orientation: 'landscape',
      };
    }
    if (kind === 'cloud') {
      const u = cloud?.usage;
      if (!u) return none;
      const limit = u.credits.limit || 25;
      const rows = (cloud.history?.rows || []).slice().reverse();
      const today = { day: manilaDay(), credits: u.credits.usage, storageBytes: u.storageBytes, bandwidthBytes: u.bandwidthBytes, transformations: u.transformations, assets: u.assets };
      return {
        title: 'Cloudinary Usage',
        subtitle: `${monthLabel(thisMonth(), { month: 'long', year: 'numeric' })} so far`,
        meta: [
          ['Plan', u.plan || 'Free'],
          ['Credits used', `${fmtCredits(u.credits.usage)} of ${limit} (${Math.round((u.credits.usage / limit) * 100)}%)`],
          ['Storage', `${fmtBytes(u.storageBytes)} · ${fmtCredits(u.storageCredits)} credits`],
          ['Delivery', `${fmtBytes(u.bandwidthBytes)} · ${fmtCredits(u.bandwidthCredits)} credits`],
          ['Transformations', `${u.transformations.toLocaleString('en-US')} · ${fmtCredits(u.transformationCredits)} credits`],
          ['Cloudinary counted on', u.lastUpdated || ''],
        ],
        summary: cloud.brief || '',
        columns: [
          col('day', 'Day', 16, (r) => dated(r.day)),
          col('credits', 'Credits used', 14, (r) => fmtCredits(r.credits), 'right'),
          col('storage', 'Storage', 14, (r) => fmtBytes(r.storageBytes), 'right'),
          col('delivery', 'Delivery', 14, (r) => fmtBytes(r.bandwidthBytes), 'right'),
          col('trans', 'Transformations', 16, (r) => Number(r.transformations || 0).toLocaleString('en-US'), 'right'),
          col('files', 'Files', 10, (r) => Number(r.assets || 0).toLocaleString('en-US'), 'right'),
        ],
        rows: rows.length ? rows : [today],
        orientation: 'portrait',
      };
    }
    if (kind === 'files') {
      const d = data[need];
      if (!d?.biggest) return none;
      return {
        title: 'Largest Cloudinary Files',
        subtitle: `The ${d.biggest.length} biggest of ${d.totalFiles.toLocaleString('en-US')} files`,
        meta: [['Videos', `${d.videos.count} · ${fmtBytes(d.videos.bytes)}`], ['Photos over 2 MB', `${d.bigPhotos.count} · ${fmtBytes(d.bigPhotos.bytes)}`], ['Prepared by', userName]],
        summary: 'Nothing has been deleted. Check each file is not used on the site before removing it in Cloudinary.',
        columns: [
          col('_no', 'No.', 5, (r) => r._no),
          col('name', 'Name', 22),
          col('folder', 'Folder', 18, (r) => r.folder || '(no folder)'),
          col('type', 'Type', 8, (r) => `${r.type}${r.format ? ` · ${r.format}` : ''}`),
          col('size', 'Size', 9, (r) => fmtBytes(r.bytes), 'right'),
          col('created', 'Uploaded', 10, (r) => (r.created ? dated(manilaDay(r.created)) : '')),
          col('url', 'Link', 28),
        ],
        rows: d.biggest.map((r, i) => ({ ...r, _no: i + 1 })),
        orientation: 'landscape',
      };
    }
    return none;
  }, [kind, facts, draft, data, need, userName, audit, cloud]);

  if (!open) return null;
  const fmt = FORMATS.find((f) => f.id === format);
  const fileName = `${safeFilename(table.title, table.subtitle)}.${fmt.ext}`;
  const ready = table.rows.length > 0;

  const download = async () => {
    setBusy(true);
    setError('');
    try {
      const spec = {
        title: table.title,
        subtitle: table.subtitle,
        meta: table.meta.filter(([, v]) => v),
        columns: table.columns.map(({ key, label, width, value, align }) => ({ key, label, width, value, align })),
        rows: table.rows,
        legend: table.legend,
        count: table.count,
        orientation: table.orientation,
        footNote: `Generated ${stamp()}${userName ? ` by ${userName}` : ''} · SanctuaryHub`,
        summary: format === 'csv' ? '' : table.summary || '',
      };
      let blob;
      if (format === 'pdf') blob = buildPdf(spec, await logo());
      else if (format === 'xlsx') blob = buildXlsx(spec);
      else if (format === 'docx') blob = buildDocx(spec);
      else blob = buildCsv(spec);
      downloadBlob(blob, fileName);
      api('/api/reports', actorId, {
        method: 'POST',
        body: { report: `${table.title} · ${table.subtitle}`, format, detail: `${plural(table.count ?? table.rows.length, 'row')}` },
      }).catch(() => null);
      onClose();
    } catch (e) {
      setError(e.message || 'Could not make the file.');
    } finally {
      setBusy(false);
    }
  };

  const editSection = (i, key, value) => setDraft((d) => ({ ...d, sections: d.sections.map((s, j) => (j === i ? { ...s, [key]: value } : s)) }));
  const preview = table.rows.slice(0, 5);

  return (
    <div className="rl-layer">
      <div className="rl-modal-bg" onClick={() => !busy && onClose()}>
        <div className="rl-modal" role="dialog" aria-modal="true" aria-label="Download" onClick={(e) => e.stopPropagation()}>
          <div className="rl-modal-head">
            <div>
              <h3><i className="fas fa-download" aria-hidden="true"></i> Download</h3>
              <p>PDF, Word, Excel or CSV. Every download is written to the audit log.</p>
            </div>
            <button type="button" className="rl-btn icon sm" onClick={onClose} disabled={busy} aria-label="Close"><i className="fas fa-xmark"></i></button>
          </div>

          <div className="rl-modal-body">
            {kinds.length > 1 && (
              <div>
                <span className="rl-lbl">1 · What to download</span>
                <div className="rl-kinds" role="radiogroup" aria-label="What to download">
                  {kinds.map((k) => (
                    <button key={k} type="button" role="radio" aria-checked={kind === k} className="rl-kind" onClick={() => { setKind(k); setError(''); }}>
                      <i className={`fas ${KINDS[k].icon}`} aria-hidden="true"></i>
                      <span><b>{KINDS[k].title}</b><small>{KINDS[k].desc}</small></span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {kind === 'church' && (
              <div>
                <span className="rl-lbl">Period</span>
                <div className="rl-seg" role="group" aria-label="Period">
                  {PERIODS.map((p) => (
                    <button key={p.key} type="button" aria-pressed={period === p.key} onClick={() => setPeriod(p.key)}>{p.label}</button>
                  ))}
                </div>
              </div>
            )}
            {kind === 'church' && draft && facts && !loading && (
              <div className="rl-draftedit">
                <span className="rl-lbl">Joy’s draft · change anything{draft.by === 'rules' ? ' (written from the counts)' : ''}</span>
                <label>
                  <span className="rl-muted" style={{ fontSize: 13 }}>Title</span>
                  <input value={draft.title} onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))} maxLength={120} />
                </label>
                {draft.sections.map((s, i) => (
                  // eslint-disable-next-line react/no-array-index-key -- the headings themselves can be edited
                  <label key={i}>
                    <input value={s.heading} onChange={(e) => editSection(i, 'heading', e.target.value)} aria-label={`Heading ${i + 1}`} maxLength={60} />
                    <textarea value={s.text} onChange={(e) => editSection(i, 'text', e.target.value)} aria-label={`${s.heading || 'Section'} text`} rows={3} maxLength={1200} />
                  </label>
                ))}
                <span className="rl-muted" style={{ fontSize: 13 }}>The key figures are added under it from the counts, as they are.</span>
              </div>
            )}

            {kind === 'directory' && (
              <div className="rl-opts">
                {isAdmin ? (
                  <label className="rl-toggle">
                    <span className="rl-switch">
                      <input type="checkbox" checked={contacts} onChange={(e) => setContacts(e.target.checked)} />
                      <span aria-hidden="true"></span>
                    </span>
                    Include email and phone
                  </label>
                ) : (
                  <span className="rl-muted" style={{ fontSize: 14 }}>Emails and phone numbers are only in an Admin’s copy.</span>
                )}
              </div>
            )}

            {kind === 'register' && (
              <div className="rl-opts">
                <label className="rl-field">
                  <span>Month</span>
                  <input type="month" value={month} max={thisMonth()} onChange={(e) => e.target.value && setMonth(e.target.value)} />
                </label>
              </div>
            )}

            {kind === 'audit' && (
              <p className="rl-muted" style={{ margin: 0, fontSize: 14 }}>
                {plural(audit?.entries?.length || 0, 'entry', 'entries')} · {audit?.label}. Change the filters on the page to download something else.
              </p>
            )}

            <div>
              <span className="rl-lbl">{kinds.length > 1 ? '2 · ' : ''}File type</span>
              <div className="rl-seg" role="group" aria-label="File type">
                {FORMATS.map((f) => (
                  <button key={f.id} type="button" aria-pressed={format === f.id} onClick={() => setFormat(f.id)}>
                    <i className={`fas ${f.icon}`} aria-hidden="true"></i>{f.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="rl-lbl">{kinds.length > 1 ? '3 · ' : ''}First rows</span>
              {loading ? (
                <div className="rl-skel" style={{ height: 120 }} aria-label="Loading"></div>
              ) : ready ? (
                <div className="rl-preview">
                  <table>
                    <thead><tr>{table.columns.map((c) => <th key={c.key} scope="col">{c.label}</th>)}</tr></thead>
                    <tbody>
                      {preview.map((r, i) => (
                        // eslint-disable-next-line react/no-array-index-key -- preview rows have no id of their own
                        <tr key={i}>{table.columns.map((c) => <td key={c.key} title={cell(r, c)}>{cell(r, c)}</td>)}</tr>
                      ))}
                    </tbody>
                    <caption>{table.rows.length > preview.length ? `…and ${plural(table.rows.length - preview.length, 'more row')}` : plural(table.rows.length, 'row')}</caption>
                  </table>
                </div>
              ) : (
                <p className="rl-muted" style={{ margin: 0 }}>{error ? '' : 'Nothing to download here yet.'}</p>
              )}
            </div>
            {error && <div className="rl-error" role="alert"><i className="fas fa-triangle-exclamation" aria-hidden="true"></i>{error}</div>}
          </div>

          <div className="rl-modal-foot">
            <span>{fileName}</span>
            <button type="button" className="rl-btn" onClick={onClose} disabled={busy}>Cancel</button>
            <button type="button" className="rl-btn gold" onClick={download} disabled={busy || loading || !ready}>
              {busy ? <><i className="fas fa-spinner fa-spin" aria-hidden="true"></i> Making it…</> : <><i className={`fas ${fmt.icon}`} aria-hidden="true"></i> Download {fmt.label}</>}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
