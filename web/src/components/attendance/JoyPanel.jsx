'use client';

// Joy at the Attendance desk: a chat that slides in from the right. She reads
// the day's marks through /api/attendance/joy and answers; when asked to mark
// people she proposes it, and nothing changes until Confirm is tapped (the
// desk then saves it, with Undo).

import { useCallback, useEffect, useRef, useState } from 'react';

const JOY_IMG = '/assets/Joy_Mascot_still.webp';
const SUGGESTIONS = [
  'Who from the lineup is missing?',
  'Who came late?',
  'Mark the Media team present',
  'Who needs a follow-up?',
  'Write a summary for the Pastor',
  'Mark the rest absent',
];
const VERB = { Present: 'Present', Late: 'Late', Absent: 'Absent', Excused: 'Excused', Clear: 'cleared' };

export default function JoyPanel({ open, onClose, actorId, date, service, greeting, ask, onAsked, onApply }) {
  const [msgs, setMsgs] = useState([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const chatRef = useRef(null);
  const inputRef = useRef(null);
  const msgsRef = useRef(msgs);
  msgsRef.current = msgs;

  // A new day or service is a new conversation.
  useEffect(() => { setMsgs([]); }, [date, service]);
  useEffect(() => {
    if (open && !msgsRef.current.length && greeting) setMsgs([{ from: 'joy', text: greeting }]);
    if (open) setTimeout(() => inputRef.current?.focus(), 320);
  }, [open, greeting]);
  useEffect(() => { chatRef.current?.scrollTo({ top: chatRef.current.scrollHeight, behavior: 'smooth' }); }, [msgs, busy]);

  const send = useCallback(async (message) => {
    const m = String(message || '').trim();
    if (!m || busy) return;
    const history = msgsRef.current.filter((x) => x.text).slice(-6).map((x) => ({ from: x.from, text: x.text }));
    setMsgs((list) => [...list, { from: 'me', text: m }]);
    setBusy(true);
    try {
      const res = await fetch('/api/attendance/joy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actorId, date, service, message: m, history }),
      });
      const json = await res.json().catch(() => ({}));
      if (!json.success) throw new Error(json.message || 'Joy could not answer right now.');
      setMsgs((list) => [...list, { from: 'joy', text: json.data.reply, action: json.data.action || null, by: json.data.by }]);
    } catch (e) {
      setMsgs((list) => [...list, { from: 'joy', text: e.message, error: true }]);
    } finally {
      setBusy(false);
    }
  }, [actorId, date, service, busy]);

  // A question asked from outside (an insight's button).
  useEffect(() => {
    if (open && ask) { send(ask); onAsked?.(); }
  }, [open, ask, send, onAsked]);

  const apply = async (i) => {
    const msg = msgsRef.current[i];
    if (!msg?.action || msg.done) return;
    setMsgs((list) => list.map((x, k) => (k === i ? { ...x, done: 'working' } : x)));
    const ok = await onApply(msg.action);
    setMsgs((list) => {
      const next = list.map((x, k) => (k === i ? { ...x, done: ok ? 'yes' : undefined } : x));
      if (ok) {
        const n = msg.action.people.length;
        next.push({ from: 'joy', text: `Done. ${n} ${n === 1 ? 'person' : 'people'} ${msg.action.status === 'Clear' ? 'cleared' : `marked ${VERB[msg.action.status]}`}. Undo is at the bottom of the screen for a few seconds.` });
      }
      return next;
    });
  };
  const decline = (i) => {
    setMsgs((list) => [...list.map((x, k) => (k === i ? { ...x, done: 'no' } : x)), { from: 'joy', text: 'Okay, I left everyone as they are.' }]);
  };

  const copy = async (t, i) => {
    try { await navigator.clipboard.writeText(t); setMsgs((list) => list.map((x, k) => (k === i ? { ...x, copied: true } : x))); } catch { /* the text is on screen to select */ }
  };

  return (
    <>
      <div className={`ad-jscrim ${open ? 'show' : ''}`} onClick={onClose} aria-hidden="true" />
      <aside className={`ad-sheet ${open ? 'open' : ''}`} aria-label="Ask Joy" aria-hidden={!open} inert={open ? undefined : ''}>
        <div className="ad-sh-head">
          <img src={JOY_IMG} alt="" />
          <div><b>Joy</b><span>Your attendance helper</span></div>
          <button type="button" onClick={onClose} aria-label="Close"><i className="fas fa-xmark"></i></button>
        </div>
        <div className="ad-chat" ref={chatRef} aria-live="polite">
          {msgs.map((m, i) => (
            <div key={i} className={`ad-msg ${m.from}${m.error ? ' err' : ''}`}>
              <div className="ad-msg-text">{m.text}</div>
              {m.action && (
                <div className="ad-msg-action">
                  <div className="ad-msg-people">{m.action.people.slice(0, 12).map((p) => p.name).join(', ')}{m.action.people.length > 12 ? ` and ${m.action.people.length - 12} more` : ''}</div>
                  {!m.done && (
                    <div className="ad-acts">
                      <button type="button" className={`ad-btn ad-sm ${m.action.status === 'Absent' || m.action.status === 'Clear' ? 'red' : 'gold'}`} onClick={() => apply(i)}>
                        <i className="fas fa-check"></i> Confirm: {m.action.status === 'Clear' ? 'clear' : m.action.status} ({m.action.people.length})
                      </button>
                      <button type="button" className="ad-btn ad-sm" onClick={() => decline(i)}>No</button>
                    </div>
                  )}
                  {m.done === 'working' && <div className="ad-msg-note">Saving…</div>}
                  {m.done === 'yes' && <div className="ad-msg-note ok"><i className="fas fa-check"></i> Done</div>}
                  {m.done === 'no' && <div className="ad-msg-note">Not done</div>}
                </div>
              )}
              {m.from === 'joy' && /summary/i.test(m.text.split('\n')[0]) && m.text.includes('\n') && (
                <div className="ad-acts"><button type="button" className="ad-btn ad-sm" onClick={() => copy(m.text.split('\n').slice(1).join('\n').trim(), i)}><i className="fas fa-copy"></i> {m.copied ? 'Copied' : 'Copy'}</button></div>
              )}
              {m.by === 'rules' && i === msgs.length - 1 && <div className="ad-msg-by">Answered without the AI</div>}
            </div>
          ))}
          {busy && <div className="ad-msg joy ad-typing" aria-label="Joy is typing"><i /><i /><i /></div>}
        </div>
        <div className="ad-sugs">
          {SUGGESTIONS.map((s) => <button type="button" key={s} className="ad-sug" onClick={() => send(s)} disabled={busy}>{s}</button>)}
        </div>
        <form className="ad-jform" onSubmit={(e) => { e.preventDefault(); const v = text; setText(''); send(v); }}>
          <input ref={inputRef} value={text} onChange={(e) => setText(e.target.value)} placeholder="Tell Joy what to do" aria-label="Message Joy" maxLength={500} />
          <button type="submit" className="ad-btn gold" disabled={busy || !text.trim()}><i className="fas fa-paper-plane"></i><span className="ad-hide-sm"> Send</span></button>
        </form>
      </aside>
    </>
  );
}
