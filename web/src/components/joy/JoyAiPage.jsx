'use client';

// Dashboard > Joy AI (the Super Admin) and Joy's Knowledge (an Admin): where
// Joy is taught, tested and told what she may do.
//
//   Overview     this week's questions, how many she answered from the
//                church's documents, Test Joy (her answer for a visitor, a
//                member or a leader, and what she read), her most-used documents
//   Knowledge    the documents (components/JoyKnowledgeManager), each for
//                Everyone, Members or Leaders, and the ones worth adding
//   Unanswered   questions she wasn't sure about, no names: write the answer
//                once and she uses it from then on
//   Starters     (Super Admin) the "Try asking" cards on each page
//   Behaviour    (Super Admin) on or off, tone, length, languages, a daily limit
//   Memory       (Super Admin) what she may remember
//
// Server side: /api/joy/*, /api/joy-knowledge, lib/joyAi(Server).

import { useCallback, useEffect, useMemo, useState } from 'react';
import JoyKnowledgeManager from '@/components/JoyKnowledgeManager';
import { loadJoySettings } from '@/components/joy/JoyGuide';
import { useJoySrc } from '@/components/chat/chatUi';
import {
  AUDIENCES, JOY_PAGES, KEEP_DAYS, LANGUAGES, STARTER_PAGES, SUGGESTED_DOCS, TONES, hasSuggested, suggestedStarters,
} from '@/lib/joyAi';
import './joyAi.css';

const TABS = [
  { key: 'overview', label: 'Overview', icon: 'fa-chart-simple' },
  { key: 'knowledge', label: 'Knowledge', icon: 'fa-book-open' },
  { key: 'unanswered', label: 'Unanswered', icon: 'fa-circle-question' },
  { key: 'starters', label: 'Starters', icon: 'fa-comment-dots', sa: true },
  { key: 'behaviour', label: 'Behaviour', icon: 'fa-sliders', sa: true },
  { key: 'memory', label: 'Memory', icon: 'fa-brain', sa: true },
];
const AS = [['visitor', 'a visitor (homepage)'], ['member', 'a member'], ['leader', 'a ministry leader']];
const AUDIENCE_LABEL = Object.fromEntries(AUDIENCES.map((a) => [a.key, a.label]));

const ago = (iso) => {
  const t = new Date(iso).getTime();
  if (!t) return '';
  const d = Math.floor((Date.now() - t) / 86400000);
  if (d <= 0) return 'today';
  if (d === 1) return 'yesterday';
  if (d < 7) return `${d} days ago`;
  return new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};
const change = (now, before, unit = '') => {
  if (now == null || before == null || (!before && !now)) return null;
  const diff = unit === '%' ? now - before : before ? Math.round(((now - before) / before) * 100) : 100;
  if (!diff) return { text: 'same as last week', up: null };
  return { text: `${diff > 0 ? '▲' : '▼'} ${Math.abs(diff)}${unit === '%' ? ' points' : '%'} on last week`, up: diff > 0 };
};
// **bold** in Joy's test answer, as text.
const bold = (text) => String(text || '').split(/(\*\*[^*]+\*\*)/g)
  .map((part, i) => (part.startsWith('**') ? <em key={i}>{part.slice(2, -2)}</em> : part));

export default function JoyAiPage({ viewer, isSuperAdmin = false, active = true, showToast, onBadge }) {
  const joy = useJoySrc();
  const actorId = viewer?.id;
  const [tab, setTab] = useState('overview');
  const [overview, setOverview] = useState(null);
  const [setup, setSetup] = useState('');
  const [list, setList] = useState(null);
  const [settings, setSettings] = useState(null);
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const toast = (m, t = 'success') => showToast?.(m, t);

  // ---- loading ----
  const loadOverview = useCallback(async () => {
    if (!actorId) return;
    const res = await fetch(`/api/joy/overview?actorId=${encodeURIComponent(actorId)}`, { cache: 'no-store' });
    const j = await res.json().catch(() => ({}));
    if (j.setup) setSetup(j.setup);
    if (j.success) { setOverview(j.data); onBadge?.(j.data?.open || 0); }
  }, [actorId, onBadge]);
  const loadList = useCallback(async () => {
    if (!actorId) return;
    const res = await fetch(`/api/joy/unanswered?actorId=${encodeURIComponent(actorId)}`, { cache: 'no-store' });
    const j = await res.json().catch(() => ({}));
    if (j.setup) setSetup(j.setup);
    if (j.success) {
      const rows = j.data || [];
      setList(rows);
      onBadge?.(rows.filter((r) => r.status === 'open').length);
    }
  }, [actorId, onBadge]);
  const loadSettings = useCallback(async () => {
    if (!actorId) return;
    const res = await fetch(`/api/joy/settings?actorId=${encodeURIComponent(actorId)}`, { cache: 'no-store' });
    const j = await res.json().catch(() => ({}));
    if (j.success) { setSettings(j.data); setDraft(j.data); }
  }, [actorId]);
  useEffect(() => { if (active) { loadOverview(); loadList(); if (isSuperAdmin) loadSettings(); } }, [active, loadOverview, loadList, loadSettings, isSuperAdmin]);
  useEffect(() => { if (!isSuperAdmin && TABS.find((t) => t.key === tab)?.sa) setTab('overview'); }, [isSuperAdmin, tab]);

  const saveSettings = async (next, message = 'Saved. Joy uses it on her next answer.') => {
    setSaving(true);
    try {
      const res = await fetch('/api/joy/settings', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actorId, settings: next }),
      });
      const j = await res.json().catch(() => ({}));
      if (!j.success) throw new Error(j.message || 'Could not save.');
      setSettings(j.data);
      setDraft(j.data);
      toast(message);
    } catch (err) {
      toast(err.message, 'danger');
    } finally {
      setSaving(false);
    }
  };
  const dirty = settings && draft && JSON.stringify(settings) !== JSON.stringify(draft);
  const open = (list || []).filter((r) => r.status === 'open').length;
  // "Open Joy" opens the dashboard's Joy, who is not there when she is
  // switched off ("Joy in the dashboard" in Settings). The Super Admin's own
  // saved settings are the latest; everyone else asks once per page load.
  const [dashShared, setDashShared] = useState(true);
  useEffect(() => {
    let alive = true;
    loadJoySettings().then((s) => { if (alive) setDashShared(s?.dash !== false); });
    return () => { alive = false; };
  }, []);
  const joyInDash = (settings ? settings.dash : dashShared) !== false;

  return (
    <div className="ja">
      <header className="ja-head">
        <div className="ja-title">
          <img src={joy} alt="" width={48} height={48} />
          <div>
            <h2>{isSuperAdmin ? 'Joy AI' : 'Joy’s Knowledge'}</h2>
            <p>{isSuperAdmin ? 'Teach Joy, test her, and set what she may do.' : 'The documents Joy answers from. The Super Admin sets how she behaves.'}</p>
          </div>
        </div>
        <button type="button" className="ja-btn is-soft" disabled={!joyInDash} onClick={() => window.dispatchEvent(new Event('sh-joy-open'))}
          title={joyInDash ? undefined : 'Joy is switched off in the dashboard (Settings > Joy in the dashboard).'}>
          <i className="fas fa-comment-dots"></i> {joyInDash ? 'Open Joy' : 'Joy is off'}
        </button>
      </header>

      <div className="ja-tabs" role="tablist" aria-label="Joy AI">
        {TABS.map((t) => {
          const locked = t.sa && !isSuperAdmin;
          return (
            <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} disabled={locked} onClick={() => setTab(t.key)} title={locked ? 'Only the Super Admin can change this' : undefined}>
              <i className={`fas ${t.icon}`}></i> {t.label}
              {t.key === 'unanswered' && open > 0 && <span className="ja-n">{open}</span>}
              {locked && <span className="ja-lock">Super Admin</span>}
            </button>
          );
        })}
      </div>

      {setup && <p className="ja-setup"><i className="fas fa-triangle-exclamation"></i> {setup}</p>}

      {tab === 'overview' && <Overview actorId={actorId} data={overview} onUnanswered={() => setTab('unanswered')} />}
      {tab === 'knowledge' && (
        <div className="ja-stack">
          <JoyKnowledgeManager actorId={actorId} uses={overview?.uses || null} showTest={false} onChange={loadOverview} />
          <Suggested docs={overview?.docs || []} />
        </div>
      )}
      {tab === 'unanswered' && <Unanswered actorId={actorId} list={list} reload={() => { loadList(); loadOverview(); }} toast={toast} />}
      {tab === 'starters' && isSuperAdmin && draft && (
        <Starters draft={draft} setDraft={setDraft} save={() => saveSettings(draft, 'Saved. Joy shows the new starters on that page.')} saving={saving} dirty={dirty} />
      )}
      {tab === 'behaviour' && isSuperAdmin && draft && (
        <Behaviour draft={draft} setDraft={setDraft} save={() => saveSettings(draft)} saving={saving} dirty={dirty} />
      )}
      {tab === 'memory' && isSuperAdmin && draft && (
        <Memory draft={draft} setDraft={setDraft} save={() => saveSettings(draft)} saving={saving} dirty={dirty} />
      )}
      {['starters', 'behaviour', 'memory'].includes(tab) && isSuperAdmin && !draft && <p className="ja-empty"><i className="fas fa-spinner fa-spin"></i> Loading…</p>}
    </div>
  );
}

// ---- Overview ----
function Overview({ actorId, data, onUnanswered }) {
  const [q, setQ] = useState('');
  const [as, setAs] = useState('member');
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState(null);
  const test = async (e) => {
    e.preventDefault();
    if (!q.trim() || busy) return;
    setBusy(true);
    try {
      const res = await fetch('/api/joy/test', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actorId, question: q, as }),
      });
      const j = await res.json().catch(() => ({}));
      setOut(j.success ? j.data : { error: j.message || 'Joy could not answer just now.' });
    } catch {
      setOut({ error: 'Could not reach Joy just now.' });
    } finally {
      setBusy(false);
    }
  };
  const week = change(data?.week, data?.lastWeek);
  const docs = change(data?.fromDocs, data?.fromDocsLast, '%');
  const top = data?.top || [];
  const most = Math.max(1, ...top.map((t) => t.uses));
  return (
    <div className="ja-stack">
      <div className="ja-cards">
        <div className="ja-card"><small>Questions this week</small><b>{data ? data.week : '…'}</b>{week && <em className={week.up === false ? 'down' : ''}>{week.text}</em>}</div>
        <div className="ja-card"><small>Answered from documents</small><b>{data?.fromDocs == null ? '–' : `${data.fromDocs}%`}</b>{docs && <em className={docs.up === false ? 'down' : ''}>{docs.text}</em>}</div>
        <button type="button" className={`ja-card ${data?.open ? 'is-warn' : ''}`} onClick={onUnanswered}><small>Couldn’t answer</small><b>{data ? data.open : '…'}</b><span>waiting in Unanswered</span></button>
        <div className="ja-card"><small>Documents on</small><b>{data ? `${data.docsOn} of ${data.docsTotal}` : '…'}</b><span>{data ? `${data.sections} sections` : ''}</span></div>
      </div>
      <div className="ja-two">
        <section className="ja-panel">
          <h3>Test Joy <span>Her answer, and what she read</span></h3>
          <form className="ja-test" onSubmit={test}>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. How do I ask for a substitute?" maxLength={300} aria-label="A question to test" />
            <select value={as} onChange={(e) => setAs(e.target.value)} aria-label="Ask as">
              {AS.map(([k, l]) => <option key={k} value={k}>Ask as {l}</option>)}
            </select>
            <button type="submit" className="ja-btn" disabled={!q.trim() || busy}>{busy ? <i className="fas fa-spinner fa-spin"></i> : 'Ask'}</button>
          </form>
          {out?.error && <p className="ja-err">{out.error}</p>}
          {out && !out.error && (
            <div className="ja-answer">
              {String(out.answer).split('\n').filter(Boolean).map((p, i) => <p key={i}>{bold(p)}</p>)}
              <div className="ja-used">
                {out.used.length
                  ? out.used.map((u) => <span key={`${u.docId}-${u.idx}`}>Read: {u.title} §{(u.idx || 0) + 1}</span>)
                  : <span>Read: no document</span>}
                {out.unsure && <span className="is-warn">She wasn’t sure</span>}
                {(out.held || []).map((h) => <span key={h.title} className="is-held">Not for this person: {h.title} ({AUDIENCE_LABEL[h.audience] || h.audience})</span>)}
              </div>
            </div>
          )}
          {!out && <p className="ja-hint">Ask the same question as a visitor and as a leader: documents for Leaders are never given to visitors. Tests are not counted.</p>}
        </section>
        <section className="ja-panel">
          <h3>Documents Joy used most <span>Last 30 days</span></h3>
          {top.length === 0 && <p className="ja-hint">Once people ask Joy questions, the documents she answers from show here.</p>}
          <div className="ja-bars">
            {top.map((t) => (
              <div key={t.id}><span>{t.title}</span><i style={{ width: `${Math.max(6, (t.uses / most) * 100)}%` }}></i><b>{t.uses}</b></div>
            ))}
          </div>
          {data && <p className="ja-hint">{data.month} questions in the last 30 days. Joy keeps no words and no names for these.</p>}
        </section>
      </div>
    </div>
  );
}

// ---- The documents worth adding ----
function Suggested({ docs }) {
  const missing = SUGGESTED_DOCS.filter((s) => !hasSuggested(s, docs)).length;
  return (
    <section className="ja-panel">
      <h3>Suggested documents <span>{missing ? `${missing} missing` : 'All there'}</span></h3>
      <ul className="ja-check">
        {SUGGESTED_DOCS.map((s) => {
          const ok = hasSuggested(s, docs);
          return (
            <li key={s.title} className={ok ? 'ok' : ''}>
              <i className={`fas ${ok ? 'fa-circle-check' : 'fa-circle'}`}></i>
              <span>{s.title}<small>For {AUDIENCE_LABEL[s.audience]}</small></span>
            </li>
          );
        })}
      </ul>
      <p className="ja-hint">“How to use SanctuaryHub” guides, one for each role, help Joy most in the dashboard. Keep out member lists, phone numbers, account numbers, prayer requests and passwords.</p>
    </section>
  );
}

// ---- Unanswered ----
function Unanswered({ actorId, list, reload, toast }) {
  const [editing, setEditing] = useState(null);
  const [answer, setAnswer] = useState('');
  const [audience, setAudience] = useState('everyone');
  const [busy, setBusy] = useState(false);
  const act = async (row, action) => {
    const res = await fetch('/api/joy/unanswered', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actorId, id: row.id, action }),
    }).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    if (!j?.success) { toast(j?.message || 'Could not change that.', 'danger'); return; }
    reload();
  };
  const save = async (row) => {
    if (answer.trim().length < 10 || busy) { toast('Write the answer in a sentence or two.', 'warning'); return; }
    setBusy(true);
    try {
      const res = await fetch('/api/joy-knowledge', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actorId, kind: 'answer', questionId: row.id, answer, audience }),
      });
      const j = await res.json().catch(() => ({}));
      if (!j.success) throw new Error(j.message || 'Could not save the answer.');
      setEditing(null);
      setAnswer('');
      toast('Saved. Joy answers this from now on.');
      reload();
    } catch (err) {
      toast(err.message, 'danger');
    } finally {
      setBusy(false);
    }
  };
  if (!list) return <p className="ja-empty"><i className="fas fa-spinner fa-spin"></i> Loading…</p>;
  return (
    <div className="ja-stack">
      <p className="ja-hint">Questions Joy said she wasn’t sure about, with no names, kept 30 days from the last time someone asked. Write the answer once and she uses it from then on; it is added to Knowledge as a note.</p>
      {list.length === 0 && <div className="ja-none"><i className="fas fa-circle-check"></i><p>Nothing waiting. Joy has answered everything she was asked.</p></div>}
      {list.map((r) => (
        <div key={r.id} className={`ja-q is-${r.status}`}>
          <div className="ja-q-main">
            <b>{r.question}</b>
            <small>Asked {r.asked_count} {r.asked_count === 1 ? 'time' : 'times'} · {r.place || 'Homepage'} · {ago(r.last_asked_at)}</small>
          </div>
          <div className="ja-q-acts">
            {r.status === 'open' && editing !== r.id && (
              <>
                <button type="button" className="ja-btn is-small" onClick={() => { setEditing(r.id); setAnswer(''); setAudience('everyone'); }}>Write an answer</button>
                <button type="button" className="ja-btn is-soft is-small" onClick={() => act(r, 'ignore')}>Ignore</button>
              </>
            )}
            {r.status === 'answered' && <span className="ja-ok"><i className="fas fa-check"></i> Joy knows now</span>}
            {r.status === 'ignored' && <button type="button" className="ja-link" onClick={() => act(r, 'reopen')}>Ignored · Bring back</button>}
          </div>
          {editing === r.id && (
            <div className="ja-edit">
              <textarea value={answer} onChange={(e) => setAnswer(e.target.value)} rows={3} maxLength={4000} placeholder="The answer, in plain sentences, the way Joy should give it." aria-label="The answer" autoFocus />
              <div className="ja-edit-row">
                <select value={audience} onChange={(e) => setAudience(e.target.value)} aria-label="Who Joy may use it for">
                  {AUDIENCES.map((a) => <option key={a.key} value={a.key}>For {a.label}</option>)}
                </select>
                <button type="button" className="ja-btn" disabled={busy} onClick={() => save(r)}>{busy ? 'Saving…' : 'Save to Joy’s Knowledge'}</button>
                <button type="button" className="ja-btn is-soft" onClick={() => setEditing(null)}>Cancel</button>
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

// ---- Starters (Super Admin) ----
function Starters({ draft, setDraft, save, saving, dirty }) {
  const [page, setPage] = useState('home');
  const [text, setText] = useState('');
  const own = draft.starters?.[page];
  const items = own || suggestedStarters(page);
  const set = (next) => setDraft({ ...draft, starters: { ...draft.starters, [page]: next } });
  const reset = () => { const s = { ...draft.starters }; delete s[page]; setDraft({ ...draft, starters: s }); };
  const pages = useMemo(() => STARTER_PAGES.filter((p) => JOY_PAGES[p]), []);
  return (
    <section className="ja-panel">
      <h3>
        Starter prompts
        <select value={page} onChange={(e) => setPage(e.target.value)} aria-label="Page">
          {pages.map((p) => <option key={p} value={p}>{JOY_PAGES[p]}</option>)}
        </select>
      </h3>
      <p className="ja-hint">The “Try asking” cards under Joy’s greeting on this page, up to 4. {own ? 'You changed these.' : page === 'home' ? 'Home’s suggested ones differ by role; saving your own uses them for everyone.' : 'These are the suggested ones.'}</p>
      <ol className="ja-starters">
        {items.map((s, i) => (
          <li key={`${s}-${i}`}>
            <span>{s}</span>
            <button type="button" disabled={i === 0} onClick={() => { const n = [...items]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; set(n); }} aria-label="Move up"><i className="fas fa-arrow-up"></i></button>
            <button type="button" onClick={() => set(items.filter((_, j) => j !== i))} aria-label="Remove"><i className="fas fa-xmark"></i></button>
          </li>
        ))}
      </ol>
      <form className="ja-test" onSubmit={(e) => { e.preventDefault(); const v = text.trim(); if (!v || items.length >= 4) return; set([...items, v]); setText(''); }}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={80} placeholder={items.length >= 4 ? 'Four is the most; remove one first' : 'Add a starter, like “When is practice?”'} disabled={items.length >= 4} aria-label="New starter" />
        <button type="submit" className="ja-btn is-soft" disabled={!text.trim() || items.length >= 4}>Add</button>
      </form>
      <div className="ja-save">
        <button type="button" className="ja-btn" onClick={save} disabled={!dirty || saving}>{saving ? 'Saving…' : 'Save changes'}</button>
        {own && <button type="button" className="ja-link" onClick={reset}>Use the suggested ones</button>}
      </div>
    </section>
  );
}

function Switch({ on, onChange, label }) {
  return <button type="button" className="ja-switch" aria-pressed={!!on} aria-label={label} onClick={() => onChange(!on)}></button>;
}

// ---- Behaviour (Super Admin) ----
function Behaviour({ draft, setDraft, save, saving, dirty }) {
  const set = (k, v) => setDraft({ ...draft, [k]: v });
  return (
    <div className="ja-stack">
      <section className="ja-panel">
        <div className="ja-set"><b>Joy on the homepage</b><small>Visitors can ask her about the church.</small><Switch on={draft.home} onChange={(v) => set('home', v)} label="Joy on the homepage" /></div>
        <div className="ja-set"><b>Joy in the dashboard</b><small>Signed-in people get her on every page.</small><Switch on={draft.dash} onChange={(v) => set('dash', v)} label="Joy in the dashboard" /></div>
        <div className="ja-set"><b>How she sounds</b><small>Warm and brief is how she talks today.</small>
          <select value={draft.tone} onChange={(e) => set('tone', e.target.value)} aria-label="How she sounds">{TONES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}</select></div>
        <div className="ja-set"><b>Longest answer in the dashboard: {draft.len} sentences</b><small>Shorter answers use less of the AI’s free quota.</small>
          <input type="range" min={2} max={6} value={draft.len} onChange={(e) => set('len', Number(e.target.value))} aria-label="Longest answer" /></div>
        <div className="ja-set"><b>Languages</b><small>She answers in the language people write in.</small>
          <span className="ja-langs">{LANGUAGES.map((l) => (
            <label key={l}><input type="checkbox" checked={draft.langs.includes(l)} onChange={(e) => set('langs', e.target.checked ? [...draft.langs, l] : draft.langs.filter((x) => x !== l))} disabled={l === 'English'} /> {l}</label>
          ))}</span></div>
        <div className="ja-set"><b>Questions per person, per day</b><small>After that she asks them to come back tomorrow. Visitors on the homepage get three times this, by address.</small>
          <input type="number" min={5} max={300} value={draft.perDay} onChange={(e) => set('perDay', Number(e.target.value) || 40)} aria-label="Questions per person, per day" /></div>
      </section>
      <section className="ja-panel">
        <h3>Always on <span>Can’t be switched off</span></h3>
        <ul className="ja-locked">
          <li>Never asks for passwords, codes or payment details</li>
          <li>Never shares account numbers or anyone else’s private details</li>
          <li>Never changes anything in an account; she points to the page</li>
          <li>Heavy words: she answers gently and offers a Pastor</li>
          <li>Documents for Members or Leaders are never given to visitors</li>
        </ul>
      </section>
      <div className="ja-save"><button type="button" className="ja-btn" onClick={save} disabled={!dirty || saving}>{saving ? 'Saving…' : 'Save changes'}</button></div>
    </div>
  );
}

// ---- Memory (Super Admin) ----
function Memory({ draft, setDraft, save, saving, dirty }) {
  const set = (k, v) => setDraft({ ...draft, [k]: v });
  return (
    <div className="ja-stack">
      <section className="ja-panel">
        <div className="ja-set"><b>Remember the conversation across pages</b><small>Until the person signs out, on that device. Nothing is stored on the server.</small><Switch on={draft.memPages} onChange={(v) => set('memPages', v)} label="Remember the conversation across pages" /></div>
        <div className="ja-set"><b>Tell Joy who is asking</b><small>Their role, where they serve, their next Sundays on a lineup and the events they registered for, read from their account each time.</small><Switch on={draft.memAccount} onChange={(v) => set('memAccount', v)} label="Tell Joy who is asking" /></div>
        <div className="ja-set"><b>Let people ask Joy to remember things</b><small>“Remember I prefer Tagalog.” Short notes each person sees and forgets in Joy’s ⋯ menu.</small><Switch on={draft.memNotes} onChange={(v) => set('memNotes', v)} label="Let people ask Joy to remember things" /></div>
        <div className="ja-set"><b>Keep notes for</b><small>Notes older than this are forgotten by themselves.</small>
          <select value={draft.keepDays} onChange={(e) => set('keepDays', Number(e.target.value))} disabled={!draft.memNotes} aria-label="Keep notes for">
            {KEEP_DAYS.map((d) => <option key={d} value={d}>{d === 365 ? '1 year' : `${d} days`}</option>)}
          </select></div>
      </section>
      <section className="ja-panel">
        <h3>Never kept <span>Whatever is switched on</span></h3>
        <ul className="ja-locked">
          <li>Passwords, codes and payment details</li>
          <li>Long numbers, like account or phone numbers</li>
          <li>Prayer requests, care notes and anything heavy</li>
          <li>Anything about other people</li>
          <li>Questions in Unanswered keep no names</li>
        </ul>
      </section>
      <div className="ja-save"><button type="button" className="ja-btn" onClick={save} disabled={!dirty || saving}>{saving ? 'Saving…' : 'Save changes'}</button></div>
    </div>
  );
}
