'use client';

// Joy, in the corner of every dashboard page: a tip for the page you are on
// (once a visit), a panel to ask her anything, and on Chat a short tour.
// Free questions go to /api/ai/chat with the church's own documents
// (Joy's Knowledge); the tips and the tour are written here.
// She steps aside while her card is open in the chat (body.joy-busy).

import { useEffect, useRef, useState } from 'react';
import { useJoySrc } from '@/components/chat/chatUi';
import './joyGuide.css';

const TIPS = {
  home: 'Welcome back! Your week, your serving schedule and today’s verse are here.',
  messages: 'Chat with the church family and your ministry group. Need help or saw something wrong? Use Report to Super Admin. I check words before they’re sent.',
  'community-hub': 'Share what God is doing. Every post has a Message button that opens a chat with its author.',
  events: 'Find what’s coming up and register in a few taps.',
  'community-events': 'Find what’s coming up and register in a few taps.',
  'bible-reader': 'Type a verse like “John 3:16”, then ask about the chapter you’re reading.',
  give: 'Give safely here, and see what you’ve given.',
  'my-profile': 'Keep your photo, birthday and life verse up to date.',
  'praise-worship': 'Your lineups, songs and practice schedule live here.',
  'ministry-meetings': 'Your ministry’s meetings: tell them if you’re coming.',
  sermons: 'Catch up on Sunday’s message any time.',
  'joyful-cares': 'Share a prayer request. The pastors and prayer team will pray with you.',
};
const LABELS = { home: 'Home', messages: 'Chat', 'community-hub': 'Community Hub', 'bible-reader': 'Bible Reader', give: 'Give', 'my-profile': 'My Profile' };
const CHAT_TOUR = [
  { sel: '.ch-report-card', text: 'Need help, or saw something wrong? This goes straight to the Super Admin, privately.' },
  { sel: '.ch-tab-groups', text: 'Your ministry groups live here, one for each ministry you serve in.' },
  { sel: '.ch-hub', text: 'Who’s active in the Community Hub. Tap a face to chat. A cake means it’s their birthday.' },
  { sel: '.ch-iw', text: 'Write here. I read along quietly, and if a word could hurt someone, I help you say it kindly.' },
];
const CHAT_ANSWERS = {
  report: 'Tap Report to Super Admin at the top of your chats, or hover a message and tap the flag. Only the Super Admin reads it, and the other person is never told.',
  groups: 'Open the Groups tab in Chat. Every ministry you serve in has its own group, with pinned messages and polls.',
  check: 'If a message has words that could hurt, I help you say it kindly before it’s sent. If someone writes about wanting to die, I care for them and let the pastors know.',
};

export default function JoyGuide({ section, viewer, churchName = 'our church' }) {
  const joy = useJoySrc();
  const first = viewer?.firstname || 'friend';
  const [tip, setTip] = useState(null); // { text, step? }
  const [panel, setPanel] = useState(null); // [{ me, text }]
  const [asking, setAsking] = useState(false);
  const [q, setQ] = useState('');
  const bodyRef = useRef(null);
  const spot = useRef(null);

  // A page's tip, once a visit.
  useEffect(() => {
    setTip(null);
    const text = TIPS[section];
    if (!text) return undefined;
    let seen = false;
    try { seen = sessionStorage.getItem(`sh-joy-tip:${section}`) === '1'; } catch { /* private window */ }
    if (seen) return undefined;
    const t1 = setTimeout(() => {
      setTip({ text });
      try { sessionStorage.setItem(`sh-joy-tip:${section}`, '1'); } catch { /* private window */ }
    }, 1400);
    const t2 = setTimeout(() => setTip((x) => (x && x.step == null ? null : x)), 9500);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [section]);

  // The tour: a gold ring on each part in turn.
  const clearSpot = () => { spot.current?.classList.remove('joy-spot'); spot.current = null; };
  const tourStep = (i) => {
    clearSpot();
    if (i < 0 || i >= CHAT_TOUR.length) { setTip({ text: 'That’s the tour! Tap me any time you need help, on any page.' }); return; }
    const el = document.querySelector(CHAT_TOUR[i].sel);
    if (el) { el.classList.add('joy-spot'); el.scrollIntoView({ block: 'nearest' }); spot.current = el; }
    setTip({ text: CHAT_TOUR[i].text, step: i });
  };
  useEffect(() => clearSpot, [section]);

  useEffect(() => { if (bodyRef.current) bodyRef.current.scrollTop = bodyRef.current.scrollHeight; }, [panel]);

  const openPanel = () => {
    setTip(null);
    clearSpot();
    setPanel((p) => p || [{ text: `Hi ${first}! 👋 I’m Joy, your SanctuaryHub guide. ${TIPS[section] || 'Ask me anything about this page or the church.'}` }]);
  };
  const say = (me, text) => setPanel((p) => [...(p || []), { me, text }]);

  const ask = async (question) => {
    const text = question.trim();
    if (!text || asking) return;
    say(true, text);
    setQ('');
    setAsking(true);
    try {
      const history = (panel || []).slice(-6).map((m) => ({ role: m.me ? 'user' : 'assistant', content: m.text }));
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          knowledge: true,
          max_tokens: 400,
          messages: [
            { role: 'system', content: `You are Joy, the warm, brief guide inside the SanctuaryHub dashboard of ${churchName}. ${first} is signed in and is on the ${LABELS[section] || section || 'dashboard'} page. Answer in 2 to 4 short sentences, plainly. Help with using the dashboard and with church information. If you are not sure, say so and suggest asking the church office. Never ask for passwords or payment details.` },
            ...history,
            { role: 'user', content: text },
          ],
        }),
      });
      const j = await res.json().catch(() => ({}));
      say(false, j?.choices?.[0]?.message?.content?.trim() || 'I couldn’t answer that just now. Please try again in a moment, or ask the church office.');
    } catch {
      say(false, 'I couldn’t reach the internet just now. Please try again.');
    } finally {
      setAsking(false);
    }
  };

  const chips = section === 'messages'
    ? [['How do I report something?', () => { say(true, 'How do I report something?'); say(false, CHAT_ANSWERS.report); }],
      ['Where are my ministry groups?', () => { say(true, 'Where are my ministry groups?'); say(false, CHAT_ANSWERS.groups); }],
      ['What do you check?', () => { say(true, 'What do you check?'); say(false, CHAT_ANSWERS.check); }],
      ['Show me around Chat', () => { setPanel(null); tourStep(0); }]]
    : [['What can I do on this page?', () => { say(true, 'What can I do on this page?'); say(false, TIPS[section] || 'This page has its own tools; tell me what you’re trying to do and I’ll help.'); }]];

  return (
    <div className={`joyg${section === 'messages' ? ' lift' : ''}`}>
      {tip && !panel && (
        <div className="joyg-tip" role="status">
          <button type="button" className="x" onClick={() => { setTip(null); clearSpot(); }} aria-label="Close"><i className="fas fa-xmark"></i></button>
          <b>{tip.step != null ? `Joy’s tour · ${tip.step + 1} of ${CHAT_TOUR.length}` : 'Joy'}</b>
          <p>{tip.text}</p>
          <div className="joyg-acts">
            {tip.step != null ? (
              <>
                {tip.step < CHAT_TOUR.length - 1 ? <button type="button" onClick={() => tourStep(tip.step + 1)}>Next</button> : <button type="button" onClick={() => tourStep(-1)}>Done</button>}
                {tip.step < CHAT_TOUR.length - 1 && <button type="button" className="ghost" onClick={() => { setTip(null); clearSpot(); }}>End tour</button>}
              </>
            ) : (
              <>
                <button type="button" onClick={openPanel}>Ask Joy</button>
                {section === 'messages' && <button type="button" className="ghost" onClick={() => tourStep(0)}>Show me around</button>}
              </>
            )}
          </div>
        </div>
      )}
      {panel && (
        <div className="joyg-panel" role="dialog" aria-label="Joy">
          <div className="joyg-h">
            <span className="joyg-face"><img src={joy} alt="" width={54} height={54} /></span>
            <div><b>Joy</b><small>Your SanctuaryHub guide · on every page</small></div>
            <button type="button" onClick={() => setPanel(null)} aria-label="Close Joy"><i className="fas fa-xmark"></i></button>
          </div>
          <div className="joyg-b" ref={bodyRef} aria-live="polite">
            {panel.map((m, i) => <div key={i} className={`joyg-m${m.me ? ' me' : ''}`}>{m.text}</div>)}
            {asking && <div className="joyg-m typing" aria-label="Joy is writing"><i></i><i></i><i></i></div>}
          </div>
          <div className="joyg-c">{chips.map(([label, fn]) => <button key={label} type="button" onClick={fn}>{label}</button>)}</div>
          <form className="joyg-f" onSubmit={(e) => { e.preventDefault(); ask(q); }}>
            <label className="joyg-sr" htmlFor="joyg-q">Ask Joy</label>
            <input id="joyg-q" value={q} onChange={(e) => setQ(e.target.value)} maxLength={500} placeholder="Ask Joy anything" autoComplete="off" />
            <button type="submit" disabled={!q.trim() || asking} aria-label="Ask"><i className="fas fa-paper-plane"></i></button>
          </form>
        </div>
      )}
      <button type="button" className="joyg-fab" onClick={() => (panel ? setPanel(null) : openPanel())} aria-label="Ask Joy, your SanctuaryHub guide" aria-expanded={!!panel}>
        <img src={joy} alt="" width={64} height={64} />
      </button>
    </div>
  );
}
