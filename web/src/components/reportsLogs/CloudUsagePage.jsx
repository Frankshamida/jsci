'use client';

// Dashboard > Reports & Logs > Cloudinary Usage (Super Admin).
// The photos and videos SanctuaryHub keeps and sends, against the plan's
// monthly credits: how much is used, what uses it, where it is heading (from
// one saved reading a day), Joy's ways to save, and warnings at 75% and 90%.
// Nothing is ever deleted from here: every tip is a list to look through.

import { useCallback, useEffect, useState } from 'react';
import { useSmartPoll, POLL_MS } from '@/lib/pollingConfig';
import { fmtBytes, fmtCredits, shortDay } from '@/lib/reportsLogs';
import { cloudBrief } from '@/lib/reportsJoy';
import JoyCard from './JoyCard';
import AskJoyDrawer, { CHIPS } from './AskJoyDrawer';
import DownloadDialog from './DownloadDialog';
import { JOY_IMG, Switch, api, plural } from './parts';

const R = 70;
const RING = 2 * Math.PI * R;
const isDay = (s) => /^\d{4}-\d{2}-\d{2}/.test(String(s || ''));
const TIP_ICON = { videos: 'fa-film', photos: 'fa-image', folder: 'fa-folder-open' };

function level(share) {
  if (share >= 90) return { tone: 'bad', label: 'Almost out', icon: 'fa-triangle-exclamation', color: 'var(--rl-bad)' };
  if (share >= 75) return { tone: 'warn', label: 'Getting full', icon: 'fa-circle-exclamation', color: 'var(--rl-warn)' };
  return { tone: 'ok', label: 'Plenty of room', icon: 'fa-circle-check', color: 'var(--rl-gold)' };
}

/* The files behind one of Joy's tips, to look through before anything is
   removed in Cloudinary itself. */
function FilesDialog({ tip, onClose }) {
  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  return (
    <div className="rl-layer">
      <div className="rl-modal-bg" onClick={onClose}>
        <div className="rl-modal" role="dialog" aria-modal="true" aria-label={tip.title} onClick={(e) => e.stopPropagation()}>
          <div className="rl-modal-head">
            <div>
              <h3><i className={`fas ${TIP_ICON[tip.id] || 'fa-photo-film'}`} aria-hidden="true"></i> {tip.title}</h3>
              <p>{tip.files.length < 40 ? plural(tip.files.length, 'file') : 'The 40 largest'}. Open one to check where it is used. Nothing is removed from here.</p>
            </div>
            <button type="button" className="rl-btn icon sm" onClick={onClose} aria-label="Close"><i className="fas fa-xmark"></i></button>
          </div>
          <div className="rl-modal-body">
            <div className="rl-files">
              {tip.files.map((f) => (
                <div key={f.id} className="rl-file">
                  {f.type === 'image' && f.url
                    ? <img src={f.url.replace('/upload/', '/upload/c_fill,w_104,h_80,q_auto,f_auto/')} alt="" loading="lazy" />
                    : <span className="ph"><i className={`fas ${f.type === 'video' ? 'fa-film' : 'fa-file'}`} aria-hidden="true"></i></span>}
                  <span>
                    <b style={{ overflowWrap: 'anywhere' }}>{f.name}</b>
                    <small>{f.folder || '(no folder)'}{f.width ? ` · ${f.width}×${f.height}` : ''}{f.seconds ? ` · ${Math.round(f.seconds / 60)} min` : ''}{f.created ? ` · ${shortDay(String(f.created).slice(0, 10))}` : ''}</small>
                  </span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <b>{fmtBytes(f.bytes)}</b>
                    {f.url && <a className="rl-btn icon sm" href={f.url} target="_blank" rel="noopener noreferrer" aria-label={`Open ${f.name}`}><i className="fas fa-arrow-up-right-from-square"></i></a>}
                  </span>
                </div>
              ))}
            </div>
          </div>
          <div className="rl-modal-foot">
            <span>To remove a file, do it in Cloudinary after checking it is not on the site.</span>
            <button type="button" className="rl-btn" onClick={onClose}>Close</button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function CloudUsagePage({ actorId, userName, active = true, go, canOpen }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const [files, setFiles] = useState(null);
  const [filesError, setFilesError] = useState('');
  const [alerts, setAlerts] = useState(null);
  const [alertNote, setAlertNote] = useState('');
  const [reload, setReload] = useState(0);
  const [tipOpen, setTipOpen] = useState(null);
  const [joyOpen, setJoyOpen] = useState(false);
  const [joyScope, setJoyScope] = useState('cloud');
  const [pending, setPending] = useState(null);
  const [dl, setDl] = useState(null);

  const load = useCallback(async (fresh = false) => {
    if (fresh) setChecking(true);
    try {
      const d = await api(`/api/cloudinary/usage?history=1${fresh ? '&fresh=1' : ''}`, actorId);
      setData(d);
      setAlerts((a) => a || d.alerts || null);
      setError('');
      if (fresh) setReload((n) => n + 1);
    } catch (e) {
      setError(e.message);
    } finally {
      setChecking(false);
    }
  }, [actorId]);

  useEffect(() => { load(false); }, [load]);
  useSmartPoll(() => load(false), POLL_MS.cloudinaryUsage, { enabled: active, immediate: false });

  useEffect(() => {
    let gone = false;
    api(`/api/cloudinary/files?actorId=${actorId}`, actorId)
      .then((d) => { if (!gone) setFiles(d); })
      .catch((e) => { if (!gone) setFilesError(e.message); });
    return () => { gone = true; };
  }, [actorId]);

  const saveAlert = async (key, value) => {
    const next = { ...(alerts || { at75: true, at90: true }), [key]: value };
    setAlerts(next);
    setAlertNote('');
    try {
      setAlerts(await api('/api/cloudinary/usage', actorId, { method: 'PUT', body: next }));
      setAlertNote('Saved.');
    } catch (e) {
      setAlertNote(e.message);
    }
  };

  const ask = (x) => { setJoyScope('cloud'); setPending({ ...x, nonce: Date.now() }); setJoyOpen(true); };

  const u = data;
  const limit = u?.credits?.limit || 25;
  const used = u?.credits?.usage || 0;
  const share = Math.round((used / limit) * 100);
  const lv = level(share);
  const fc = u?.forecast;
  const parts = u ? [
    { key: 's1', name: 'Storage', size: fmtBytes(u.storageBytes), credits: u.storageCredits, about: 'Every photo and video kept in the library. It only grows unless files are removed.' },
    { key: 's2', name: 'Delivery', size: fmtBytes(u.bandwidthBytes), credits: u.bandwidthCredits, about: 'Photos and videos sent to people’s screens this month.' },
    { key: 's3', name: 'Transformations', size: u.transformations.toLocaleString('en-US'), credits: u.transformationCredits, about: 'Resized and cropped copies made for phones, thumbnails and posters.' },
  ] : [];
  const history = (u?.history?.rows || []).slice(-30);
  const maxHist = Math.max(0.01, ...history.map((r) => r.credits));
  const maxFolder = Math.max(1, ...(files?.folders || []).map((f) => f.bytes));
  const saves = (files?.tips || []).reduce((t, x) => t + (x.saves || 0), 0);

  return (
    <div className="rl">
      <header className="rl-top">
        <div>
          <h1>Cloudinary Usage</h1>
          <p>The photos and videos SanctuaryHub keeps and sends, against the plan’s {limit} credits a month.</p>
        </div>
        <div className="rl-top-act">
          {u?.lastUpdated && (
            <span className="rl-stamp">
              <span>Cloudinary last counted on <b>{isDay(u.lastUpdated) ? shortDay(String(u.lastUpdated).slice(0, 10)) : u.lastUpdated}</b></span>
              <span>It counts about once a day</span>
            </span>
          )}
          <button type="button" className="rl-btn line" onClick={() => load(true)} disabled={checking}>
            <i className={`fas fa-rotate ${checking ? 'fa-spin' : ''}`} aria-hidden="true"></i> {checking ? 'Checking…' : 'Check again'}
          </button>
          <button type="button" className="rl-btn line" onClick={() => setDl({ kind: 'cloud', nonce: Date.now() })} disabled={!u}>
            <i className="fas fa-download" aria-hidden="true"></i> Download
          </button>
        </div>
      </header>

      {error && (
        <div className="rl-error" role="alert">
          <i className="fas fa-triangle-exclamation" aria-hidden="true"></i>{error}
          <button type="button" className="rl-btn sm" onClick={() => load(true)}>Try again</button>
        </div>
      )}

      <section className="rl-card rl-hero" aria-label="Credits this month">
        <div>
          {!u ? <div className="rl-skel" style={{ width: 170, height: 170, borderRadius: '50%' }}></div> : (
            <div className="rl-gauge" role="img" aria-label={`${share}% of the monthly credits used: ${fmtCredits(used)} of ${limit}`}>
              <svg viewBox="0 0 170 170" aria-hidden="true">
                <circle cx="85" cy="85" r={R} fill="none" stroke="var(--rl-seg)" strokeWidth="14" />
                <circle cx="85" cy="85" r={R} fill="none" stroke={lv.color} strokeWidth="14" strokeLinecap="round" strokeDasharray={`${(Math.min(100, share) / 100) * RING} ${RING}`} />
              </svg>
              <div><b>{share}%</b><span>{fmtCredits(used)} of {limit} credits</span></div>
            </div>
          )}
          {u && <span className={`rl-pill ${lv.tone}`}><i className={`fas ${lv.icon}`} aria-hidden="true"></i>{lv.label}</span>}
          {u && (
            fc?.ready ? (
              <p>
                {fc.daysToLimit !== null && fc.daysToLimit < 45
                  ? <>At this pace the credits run out in about <b>{plural(fc.daysToLimit, 'day')}</b>.</>
                  : <>At this pace, a month from now you would be near <b>{fmtCredits(fc.inMonth)} of {limit} credits</b> ({fc.inMonthPct}%).</>}
              </p>
            ) : (
              <small>
                {u.history?.ready === false
                  ? 'The forecast needs the daily readings table (supabase/migrations/reports_logs.sql).'
                  : `The forecast starts after readings on 3 different days (${fc?.readings || 0} so far). Each visit saves one.`}
              </small>
            )
          )}
        </div>
        <div>
          <div className="rl-cardhead">
            <h2 className="rl-h2">Where the credits go</h2>
            {u && <span>{fmtCredits(used)} credits used</span>}
          </div>
          {!u ? <div className="rl-skel" style={{ height: 220 }}></div> : (
            <>
              <div className="rl-stack" role="img" aria-label={parts.map((x) => `${x.name} ${fmtCredits(x.credits)} credits`).join('; ')}>
                {parts.filter((x) => x.credits > 0).map((x) => (
                  <span key={x.key} className={`${x.key} rl-tip`} tabIndex={0} data-tip={`${x.name}: ${fmtCredits(x.credits)} credits`} style={{ width: `${(x.credits / limit) * 100}%` }}></span>
                ))}
                <span className="rest" title={`${fmtCredits(Math.max(0, limit - used))} credits left`}></span>
              </div>
              {parts.map((x) => (
                <div key={x.key} className="rl-leg">
                  <span className={`rl-sq ${x.key}`} aria-hidden="true"></span>
                  <span><b>{x.name} · {x.size}</b><span>{x.about}</span></span>
                  <span><b>{fmtCredits(x.credits)}</b><span>credits · {used ? Math.round((x.credits / used) * 100) : 0}%</span></span>
                </div>
              ))}
            </>
          )}
        </div>
      </section>

      <JoyCard
        actorId={actorId}
        scope="cloud"
        title="Joy’s look at the usage"
        placeholder="Ask about the usage, e.g. What takes the most space?"
        chips={CHIPS.cloud}
        onAsk={ask}
        reloadKey={reload}
      />

      <section className="rl-card rl-pad" aria-label="Joy’s ways to save">
        <div className="rl-tipshead">
          <img src={JOY_IMG} alt="" />
          <div>
            <h2 className="rl-h2">Joy’s ways to save credits</h2>
            <span>Joy never deletes anything. Each one opens a list for you to check first.</span>
          </div>
          {saves > 0.05 && <span className="rl-pill soon">Could free about {fmtCredits(saves)} credits a month</span>}
        </div>
        {filesError ? (
          <p className="rl-note">Joy could not look through the files: {filesError}</p>
        ) : !files ? (
          <div className="rl-skel" style={{ height: 140 }}></div>
        ) : files.tips.length === 0 ? (
          <p className="rl-note">Nothing large to move or shrink right now. The library looks tidy.</p>
        ) : files.tips.map((t) => (
          <div key={t.id} className="rl-tiprow">
            <span className="rl-tic"><i className={`fas ${TIP_ICON[t.id] || 'fa-lightbulb'}`} aria-hidden="true"></i></span>
            <span>
              <b>{t.title}</b>
              <small>{t.text}{t.saves ? ` Saves about ${fmtCredits(t.saves)} credits a month.` : ''}</small>
            </span>
            <button type="button" className="rl-btn line sm" onClick={() => setTipOpen(t)}>Review {t.files.length < 40 ? plural(t.files.length, 'file') : 'the files'}</button>
          </div>
        ))}
        {files && <p className="rl-note">From the {files.scanned.toLocaleString('en-US')} largest of {files.totalFiles.toLocaleString('en-US')} files, read {new Date(files.readAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}.</p>}
      </section>

      <div className="rl-half">
        <section className="rl-card rl-pad" aria-label="Credits used, day by day">
          <div className="rl-cardhead">
            <h2 className="rl-h2">Credits used, day by day</h2>
            <span>Last {history.length > 1 ? plural(history.length, 'reading') : '30 days'}</span>
          </div>
          {!u ? <div className="rl-skel" style={{ height: 210 }}></div> : history.length < 2 ? (
            <div className="rl-empty" style={{ padding: '30px 10px' }}>
              <i className="fas fa-chart-column" aria-hidden="true"></i>
              <b>{u.history?.ready === false ? 'No daily readings yet' : 'The chart fills in day by day'}</b>
              <span>{u.history?.ready === false ? 'Run supabase/migrations/reports_logs.sql once, then each visit keeps that day’s reading.' : 'One reading is kept each day this page or the dashboard reads the usage.'}</span>
            </div>
          ) : (
            <>
              <div className="rl-cols" role="img" aria-label={`Credits used: ${history.map((r) => `${shortDay(r.day)} ${fmtCredits(r.credits)}`).join(', ')}`}>
                {history.map((r, i) => (
                  <div key={r.day} className="rl-col thin rl-tip" tabIndex={0} data-tip={`${shortDay(r.day)}: ${fmtCredits(r.credits)} credits · ${fmtBytes(r.storageBytes)} stored`}>
                    {i === history.length - 1 && <b>{fmtCredits(r.credits)}</b>}
                    <span style={{ height: `${(r.credits / maxHist) * 150}px` }}></span>
                  </div>
                ))}
              </div>
              <div className="rl-xlabels ends" aria-hidden="true">
                <span>{shortDay(history[0].day)}</span>
                <span>{shortDay(history[history.length - 1].day)}</span>
              </div>
              <p className="rl-note">Credits count up through Cloudinary’s month and start again with the next one.</p>
            </>
          )}
        </section>

        <section className="rl-card rl-pad" aria-label="What takes the most space">
          <div className="rl-cardhead">
            <h2 className="rl-h2">What takes the most space</h2>
            {u && <span>{fmtBytes(u.storageBytes)} in all</span>}
          </div>
          {filesError ? <p className="rl-note">{filesError}</p> : !files ? <div className="rl-skel" style={{ height: 210 }}></div> : (
            <>
              {files.folders.slice(0, 7).map((f) => (
                <div key={f.name} className="rl-folder">
                  <span title={f.name}>{f.name} <small className="rl-muted">· {plural(f.files, 'file')}</small></span>
                  <span>{fmtBytes(f.bytes)}</span>
                  <span className="rl-meter rl-tip" tabIndex={0} data-tip={`${f.name}: ${fmtBytes(f.bytes)}, ${plural(f.files, 'file')}`}><span style={{ width: `${Math.max(1.5, (f.bytes / maxFolder) * 100)}%` }}></span></span>
                </div>
              ))}
              <p className="rl-note">By the Cloudinary folder each upload went into, from the largest files.</p>
            </>
          )}
        </section>
      </div>

      <div className="rl-half">
        <section className="rl-card rl-pad" aria-label="Warn me">
          <h2 className="rl-h2">Warn me before it runs out</h2>
          <p className="rl-note" style={{ marginTop: 4 }}>A bell notice to the Super Admin, and an email when email is set up. Once a month at each step.</p>
          <label className="rl-alert">
            <span><b>At 75% (about {fmtCredits(limit * 0.75)} credits)</b><small>Time to tidy up.</small></span>
            <Switch checked={alerts?.at75 !== false} onChange={(v) => saveAlert('at75', v)} label="Warn at 75 percent" disabled={!alerts} />
          </label>
          <label className="rl-alert">
            <span><b>At 90% (about {fmtCredits(limit * 0.9)} credits)</b><small>New uploads may stop working soon.</small></span>
            <Switch checked={alerts?.at90 !== false} onChange={(v) => saveAlert('at90', v)} label="Warn at 90 percent" disabled={!alerts} />
          </label>
          {alertNote && <p className="rl-note" role="status">{alertNote}</p>}
        </section>

        <section className="rl-card rl-pad" aria-label="About the plan">
          <h2 className="rl-h2" style={{ marginBottom: 8 }}>About the plan</h2>
          <div className="rl-fact"><span>Plan</span><b>{u?.plan || 'Free'}</b></div>
          <div className="rl-fact"><span>Credits a month</span><b>{limit}</b></div>
          <div className="rl-fact"><span>Files kept</span><b>{u ? u.assets.toLocaleString('en-US') : '–'}</b></div>
          {u?.imageMaxBytes > 0 && <div className="rl-fact"><span>Biggest photo allowed</span><b>{fmtBytes(u.imageMaxBytes)}</b></div>}
          {u?.videoMaxBytes > 0 && <div className="rl-fact"><span>Biggest video allowed</span><b>{fmtBytes(u.videoMaxBytes)}</b></div>}
          <p className="rl-note"><b>One credit</b> is about 1 GB kept, or 1 GB sent to screens, or 1,000 resized copies. All three share the same {limit}.</p>
        </section>
      </div>

      {tipOpen && <FilesDialog tip={tipOpen} onClose={() => setTipOpen(null)} />}
      <AskJoyDrawer
        open={joyOpen}
        onClose={() => setJoyOpen(false)}
        actorId={actorId}
        scopes={['reports', 'audit', 'cloud']}
        scope={joyScope}
        setScope={setJoyScope}
        pending={pending}
        days={7}
        go={(id) => canOpen?.(id) && go?.(id)}
        onDraft={(draft) => { setJoyOpen(false); setDl({ kind: 'church', draft, period: draft.period?.key || 'month', nonce: Date.now() }); }}
      />
      <DownloadDialog
        open={!!dl}
        onClose={() => setDl(null)}
        actorId={actorId}
        userName={userName}
        kinds={dl?.kind === 'church' ? ['church'] : ['cloud', 'files']}
        initial={dl}
        isAdmin
        cloud={{ usage: u, history: u?.history, brief: u ? cloudBrief(u, fc, files) : '' }}
      />
    </div>
  );
}
