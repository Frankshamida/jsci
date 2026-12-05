'use client';

// Ask Joy, on Reports & Logs. A chat in a drawer, about the page it was
// opened from (Reports, Audit Logs or Cloudinary Usage; the Super Admin can
// switch between them). Joy only reads: an answer can carry a list of people,
// filters for the audit log, or a draft of the church report to edit and
// download - never a change.

import { useEffect, useRef, useState } from 'react';
import { Drawer, JOY_IMG, askJoy, initials } from './parts';

const SCOPES = [
  { key: 'reports', label: 'Reports' },
  { key: 'audit', label: 'Audit Logs' },
  { key: 'cloud', label: 'Cloudinary' },
];

export const CHIPS = {
  reports: [
    { label: 'Who is waiting to be verified?' },
    { label: 'Compare with last month', ask: 'How does this compare with the period before?' },
    { label: 'Write the monthly report', mode: 'report' },
    { label: 'How is attendance?' },
  ],
  audit: [
    { label: 'What changed today?' },
    { label: 'Show every delete this week' },
    { label: 'Who changed someone’s role?', ask: 'Show role changes in people this month' },
    { label: 'Anything unusual?' },
  ],
  cloud: [
    { label: 'When will the credits run out?' },
    { label: 'Where does the space go?' },
    { label: 'How can we save credits?' },
  ],
};

const PLACEHOLDER = { reports: 'Ask about the reports', audit: 'Ask about the log', cloud: 'Ask about the usage' };
const AREA_NAMES = { giving: 'Giving', events: 'Events', people: 'People & roles', publishing: 'Publishing', joy: 'Joy’s Knowledge', settings: 'Settings', downloads: 'Downloads', other: 'Other' };

function filterWords(f) {
  const parts = [];
  if (f.who) parts.push(f.who);
  if (f.area) parts.push(AREA_NAMES[f.area] || f.area);
  if (f.days) parts.push(f.days === 1 ? 'today' : `last ${f.days} days`);
  if (f.deletes) parts.push('deletes');
  if (f.flagged) parts.push('needs a look');
  return parts.join(' · ');
}

export default function AskJoyDrawer({
  open, onClose, actorId, scopes = ['reports'], scope, setScope, pending, period, days, onFilter, onDraft, go,
}) {
  const [msgs, setMsgs] = useState([]);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const chatRef = useRef(null);
  const msgsRef = useRef(msgs);
  msgsRef.current = msgs;
  const seen = useRef(null);

  useEffect(() => {
    chatRef.current?.scrollTo({ top: chatRef.current.scrollHeight, behavior: 'smooth' });
  }, [msgs, busy]);

  const send = async ({ text, mode }) => {
    const message = String(text || '').trim();
    if (!message || busy) return;
    const wantsReport = mode === 'report' || (scope === 'reports' && /\b(write|draft|make)\b.*\breport\b/i.test(message));
    const history = msgsRef.current.filter((m) => m.scope === scope).slice(-6).map((m) => ({ from: m.from, text: m.text }));
    setMsgs((list) => [...list, { id: `${Date.now()}-me`, from: 'me', scope, text: message }]);
    setBusy(true);
    try {
      const d = await askJoy(actorId, { scope, mode: wantsReport ? 'report' : 'ask', period, days, message, history });
      const reply = wantsReport
        ? { text: 'Here is a draft. Change anything you like before you download it.', draft: d }
        : { text: d.reply, list: d.list, section: d.section, filter: d.filter && Object.keys(d.filter).length ? d.filter : null };
      setMsgs((list) => [...list, { id: `${Date.now()}-joy`, from: 'joy', scope, by: d.by, ...reply }]);
    } catch (e) {
      setMsgs((list) => [...list, { id: `${Date.now()}-err`, from: 'joy', scope, text: e.message, error: true }]);
    } finally {
      setBusy(false);
    }
  };

  // A question asked from the page's Joy card: sent once, when it arrives.
  useEffect(() => {
    if (!open || !pending || seen.current === pending.nonce) return;
    seen.current = pending.nonce;
    send(pending);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, pending]);

  const submit = (e) => {
    e.preventDefault();
    send({ text: q });
    setQ('');
  };

  const shown = msgs.filter((m) => m.scope === scope);
  const allowed = SCOPES.filter((s) => scopes.includes(s.key));

  return (
    <div className="rl-layer">
      <Drawer
        open={open}
        onClose={onClose}
        title="Ask Joy"
        sub="Reports & Logs"
        img={JOY_IMG}
        strip={(
          <>
            <span><i className="fas fa-lock" aria-hidden="true"></i> Joy reads reports, logs and usage. She never changes or deletes anything.</span>
            {allowed.length > 1 && (
              <div className="rl-ctx" role="group" aria-label="Asking about">
                <span>Asking about</span>
                {allowed.map((s) => (
                  <button key={s.key} type="button" aria-pressed={scope === s.key} onClick={() => setScope(s.key)}>{s.label}</button>
                ))}
              </div>
            )}
          </>
        )}
        foot={(
          <div className="rl-drawer-foot">
            <div className="rl-chips">
              {(CHIPS[scope] || []).map((c) => (
                <button key={c.label} type="button" className="rl-chip" disabled={busy} onClick={() => send({ text: c.ask || c.label, mode: c.mode })}>{c.label}</button>
              ))}
            </div>
            <form onSubmit={submit} aria-label="Ask Joy">
              <input data-autofocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={PLACEHOLDER[scope]} aria-label="Your question" maxLength={500} />
              <button type="submit" className="rl-btn gold" disabled={busy || !q.trim()}>Ask</button>
            </form>
          </div>
        )}
      >
        <div className="rl-chat" ref={chatRef} aria-live="polite">
          {shown.length === 0 && !busy && (
            <div className="rl-joymsg">
              <img src={JOY_IMG} alt="" />
              <div>
                <span>Hi! Ask me anything about {scope === 'reports' ? 'these reports' : scope === 'audit' ? 'the audit log' : 'the Cloudinary usage'}. I answer from the real numbers only.</span>
              </div>
            </div>
          )}
          {shown.map((m) => (m.from === 'me' ? (
            <div key={m.id} className="rl-me">{m.text}</div>
          ) : (
            <div key={m.id} className="rl-joymsg">
              <img src={JOY_IMG} alt="" />
              <div>
                <span style={m.error ? { color: 'var(--rl-bad)' } : undefined}>{m.text}</span>
                {m.list?.people?.length > 0 && (
                  <div className="rl-plist" aria-label={m.list.title}>
                    {m.list.people.map((p, i) => (
                      // eslint-disable-next-line react/no-array-index-key -- two people may share a name
                      <div key={`${p.name}-${i}`}>
                        <span className="rl-av">{initials(p.name)}</span>
                        <span><b>{p.name}</b>{p.note && <small>{p.note}</small>}</span>
                      </div>
                    ))}
                  </div>
                )}
                {m.section && go && (
                  <div><button type="button" className="rl-btn line sm" onClick={() => { onClose(); go(m.section); }}>Open User Management</button></div>
                )}
                {m.filter && (
                  <div>
                    {onFilter ? (
                      <button type="button" className="rl-btn line sm" onClick={() => { onFilter(m.filter); onClose(); }}>
                        <i className="fas fa-filter" aria-hidden="true"></i> Show {filterWords(m.filter)} in the list
                      </button>
                    ) : go && (
                      <button type="button" className="rl-btn line sm" onClick={() => { onClose(); go('audit-logs'); }}>Open Audit Logs</button>
                    )}
                  </div>
                )}
                {m.draft && (
                  <>
                    <div className="rl-draft">
                      <span>CHURCH REPORT</span>
                      <b>{m.draft.title}</b>
                      {m.draft.sections.slice(0, 4).map((s) => <p key={s.heading}><b>{s.heading}.</b> {s.text}</p>)}
                      {m.draft.sections.length > 4 && <p className="rl-muted">…and {m.draft.sections.length - 4} more</p>}
                    </div>
                    <div className="rl-aside-act">
                      <button type="button" className="rl-btn gold sm" onClick={() => onDraft?.(m.draft)}><i className="fas fa-pen" aria-hidden="true"></i> Edit and download</button>
                    </div>
                  </>
                )}
                {m.by && !m.error && <span className="rl-by">{m.by === 'ai' ? 'Joy’s words · numbers checked' : 'From the counts'}</span>}
              </div>
            </div>
          )))}
          {busy && (
            <div className="rl-joymsg">
              <img src={JOY_IMG} alt="" />
              <div><span className="rl-typing" aria-label="Joy is writing"><span></span><span></span><span></span></span></div>
            </div>
          )}
        </div>
      </Drawer>
    </div>
  );
}
