'use client';

// Ask Joy on the Events RFID page: a chat that slides in from the right. She
// reads one event's door, every event's counts (scope 'events', the Events
// home) or the members' cards through /api/rfid/joy and answers. She only reads: a list she gives back can be shown on the door
// list or exported, and nothing else changes.

import { useCallback, useEffect, useRef, useState } from 'react';
import { Drawer, JOY_IMG } from './parts';

const EVENT_SUGGESTIONS = ["Who hasn't checked in?", 'Who has no card?', 'Unknown card taps', 'Write a summary'];
const MEMBER_SUGGESTIONS = ['Who has no card?', "Who hasn't tapped in 4 weeks?", 'Lost cards', 'Write a summary'];
const EVENTS_SUGGESTIONS = ['Which event is on today?', 'Who still needs a card?', 'Unknown card taps', 'What is coming up?'];
const GREETING = {
  members: 'Hi! Ask me about the members’ cards: who has one, who doesn’t, and who hasn’t tapped in a while.',
  events: 'Hi! Ask me about your events: which one is on today, which still need cards, or what was tapped at the doors.',
};
const SHOWN = 8;

export default function RfidAskJoy({
  open, onClose, actorId, eventId, scope, eventTitle, dayNumber, dayLabel,
  ask, onAsked, onShowFilter, onExportList,
}) {
  const mode = eventId ? 'event' : scope === 'events' ? 'events' : 'members';
  const [msgs, setMsgs] = useState([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const chatRef = useRef(null);
  const msgsRef = useRef(msgs);
  msgsRef.current = msgs;
  const busyRef = useRef(false);

  // Another event (or the members) is another conversation.
  useEffect(() => { setMsgs([]); }, [eventId, mode]);
  useEffect(() => {
    if (!open || msgsRef.current.length) return;
    setMsgs([{
      from: 'joy',
      text: mode === 'event'
        ? `Hi! Ask me anything about ${eventTitle || 'this event'}${dayLabel ? ` on ${dayLabel}` : ''}: who came, who still needs a card, or what was tapped at the door.`
        : GREETING[mode],
    }]);
  }, [open, mode, eventTitle, dayLabel]);
  useEffect(() => {
    const el = chatRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [msgs, busy]);

  const send = useCallback(async (message) => {
    const m = String(message || '').trim();
    if (!m || busyRef.current) return;
    busyRef.current = true;
    const history = msgsRef.current.filter((x) => x.text && !x.error).slice(-6).map((x) => ({ from: x.from, text: x.text }));
    setMsgs((list) => [...list, { from: 'me', text: m }]);
    setBusy(true);
    try {
      const res = await fetch('/api/rfid/joy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(actorId ? { 'x-actor-id': String(actorId) } : {}) },
        body: JSON.stringify({
          actorId, eventId: eventId || null, scope: mode === 'events' ? 'events' : undefined, dayNumber: dayNumber || null, message: m, history,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!json.success) throw new Error(json.message || 'Joy could not answer right now.');
      setMsgs((list) => [...list, { from: 'joy', text: json.data.reply, list: json.data.list, filter: json.data.filter, by: json.data.by }]);
    } catch (e) {
      setMsgs((list) => [...list, { from: 'joy', text: e.message || 'Joy could not answer right now.', error: true }]);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [actorId, eventId, mode, dayNumber]);

  // A question asked from outside: the page's Ask box, a suggestion chip.
  useEffect(() => {
    if (open && ask) { send(ask); onAsked?.(); }
  }, [open, ask, send, onAsked]);

  const expand = (i) => setMsgs((list) => list.map((x, k) => (k === i ? { ...x, all: true } : x)));
  const suggestions = mode === 'event' ? EVENT_SUGGESTIONS : mode === 'events' ? EVENTS_SUGGESTIONS : MEMBER_SUGGESTIONS;

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Ask Joy"
      sub={mode === 'event' ? `${eventTitle || 'This event'}${dayLabel ? ` · ${dayLabel}` : ''}` : mode === 'events' ? 'All events' : 'Members’ cards'}
      img={JOY_IMG}
      strip={<><i className="fas fa-shield-halved"></i>Joy only reads. She never checks anyone in or changes a card.</>}
    >
      <div className="rp-chat" ref={chatRef} aria-live="polite">
        {msgs.map((m, i) => (m.from === 'me' ? (
          <div key={i} className="rp-msg me">{m.text}</div>
        ) : (
          <div key={i} className={`rp-msg joy ${m.error ? 'err' : ''}`}>
            <img src={JOY_IMG} alt="" />
            <div className="rp-msg-body">
              <span>{m.text}</span>
              {m.list?.people?.length > 0 && (
                <>
                  <ul className="rp-msg-people">
                    {(m.all ? m.list.people : m.list.people.slice(0, SHOWN)).map((p, k) => (
                      <li key={`${p.name}-${k}`}><b>{p.name}</b>{p.note && <span>{p.note}</span>}</li>
                    ))}
                  </ul>
                  {!m.all && m.list.people.length > SHOWN && (
                    <button type="button" className="rp-linkbtn" onClick={() => expand(i)}>Show all {m.list.people.length}</button>
                  )}
                </>
              )}
              {(m.filter || m.list?.people?.length > 0) && (
                <div className="rp-msg-acts">
                  {m.filter && onShowFilter && (
                    <button type="button" className="rp-btn rp-sm line" onClick={() => { onShowFilter(m.filter); onClose(); }}>
                      <i className="fas fa-list"></i>Show them on the list
                    </button>
                  )}
                  {m.list?.people?.length > 0 && (
                    <button type="button" className="rp-btn rp-sm line" onClick={() => onExportList(m.list, m.filter)}>
                      <i className="fas fa-download"></i>Export this list
                    </button>
                  )}
                </div>
              )}
              {m.by === 'rules' && i === msgs.length - 1 && <span className="rp-msg-by">Answered from the counts, without the AI</span>}
            </div>
          </div>
        )))}
        {busy && <div className="rp-msg joy"><img src={JOY_IMG} alt="" /><span className="rp-typing" aria-label="Joy is typing"><i /><i /><i /></span></div>}
      </div>
      <div className="rp-jfoot">
        <div className="rp-suggs">
          {suggestions.map((s) => <button key={s} type="button" className="rp-sugg" onClick={() => send(s)} disabled={busy}>{s}</button>)}
        </div>
        <form className="rp-jform" onSubmit={(e) => { e.preventDefault(); const v = text; setText(''); send(v); }}>
          <label className="rp-search">
            <input
              data-autofocus
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={mode === 'event' ? 'Ask about this event’s check-ins' : mode === 'events' ? 'Ask about your events' : 'Ask about the members’ cards'}
              aria-label="Your question"
              maxLength={500}
              autoComplete="off"
              data-lpignore="true"
              data-form-type="other"
            />
          </label>
          <button type="submit" className="rp-btn gold" disabled={busy || !text.trim()}>Ask</button>
        </form>
      </div>
    </Drawer>
  );
}
