'use client';

// Joy in the corner of every dashboard page - the homepage's Joy (app/page.js,
// .hp-chat in home.css), the same floating mascot and window, with what the
// dashboard adds:
//
//   a tip for the page you are on (a gold dot on her until it is read, never
//     a pop-up over the page), and on Chat a short tour
//   "Try asking": starters for the page and the person's role (lib/joyAi),
//     or the ones the Super Admin chose in Joy AI > Starters
//   answers from /api/ai/chat (place 'dashboard'): the church's documents the
//     person may read, who they are, Joy AI's settings - with a button to any
//     page the answer names that they can open, and two more starters
//   the conversation follows them between pages until they sign out
//     (sessionStorage, when Joy AI > Memory allows)
//   "remember ..." keeps a short note (/api/joy/memory), when the Super Admin
//     allows it; the ⋯ menu shows what Joy knows and remembers, forgets it,
//     and for an Admin or the Super Admin opens Joy AI (Teach Joy)
//
// She steps aside while her card is open in the chat (body.joy-busy), and
// sits above Chat's message box (.lift) while a conversation is open, and
// above Book a service's Send bar on a phone.

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useJoySrc } from '@/components/chat/chatUi';
import { getUserRoles } from '@/lib/permissions';
import { describeRoleDetails, summarizeGroups } from '@/lib/userRoles';
import { JOY_PAGES, pagesNamedIn, rememberRequest, startersFor } from '@/lib/joyAi';
import './joyGuide.css';

// Pages with a bar at the bottom of the screen, and the bar Joy sits above.
const LIFT_ABOVE = { messages: '.ch-composer', 'book-a-service': '.bs-bar' };

const TIPS = {
  home: 'Your week, your serving schedule and today’s verse are here.',
  messages: 'Chat with the church family and your ministry group. Need help or saw something wrong? Use Report to Super Admin. I check words before they’re sent.',
  'community-hub': 'Share what God is doing. Every post has a Message button that opens a chat with its author.',
  events: 'Find what’s coming up and register in a few taps.',
  'community-events': 'Find what’s coming up and register in a few taps.',
  'bible-reader': 'Type a verse like “John 3:16”, then ask about the chapter you’re reading.',
  give: 'Give safely here, and see every gift you’ve made under My giving.',
  'my-profile': 'Keep your photo, birthday and life verse up to date.',
  'praise-worship': 'Your lineups, songs and practice schedule live here.',
  'ministry-meetings': 'Your ministry’s meetings: tell them if you’re coming.',
  sermons: 'Catch up on Sunday’s message any time.',
  live: 'Join the Sunday Service live here, with hearts and the live chat. Missed one? Every past Sunday and Midweek Service is below.',
  'joyful-cares': 'Prayer requests and care notes for the pastors are here.',
  'joy-ai': 'This is where you teach me: documents, questions I couldn’t answer, and what I may do.',
};
const CHAT_TOUR = [
  { sel: '.ch-report-card', text: 'Need help, or saw something wrong? This goes straight to the Super Admin, privately.' },
  { sel: '.ch-tab-groups', text: 'Your ministry groups live here, one for each ministry you serve in.' },
  { sel: '.ch-hub', text: 'Who’s active in the Community Hub. Tap a face to chat. A cake means it’s their birthday.' },
  { sel: '.ch-iw', text: 'Write here. I read along quietly, and if a word could hurt someone, I help you say it kindly.' },
];
// Chat's own questions, answered here: Joy wrote these features.
const LOCAL = {
  'How do I report something?': 'Tap **Report to Super Admin** at the top of your chats, or hover a message and tap the flag. Only the Super Admin reads it, and the other person is never told.',
  'Where are my ministry groups?': 'Open the **Groups** tab in Chat. Every ministry you serve in has its own group, with pinned messages and polls.',
  'What do you check before I send?': 'If a message has words that could hurt, I help you say it kindly before it’s sent. If someone writes about wanting to die, I care for them and let the pastors know.',
};
const TOUR_Q = 'Show me around Chat';
const HISTORY = 8;

// Asked once per page load, shared by every mount.
let settingsAsk = null;
const loadSettings = () => {
  settingsAsk ||= fetch('/api/joy/settings', { cache: 'no-store' })
    .then((r) => r.json()).then((j) => (j?.success ? j.data : null)).catch(() => null);
  return settingsAsk;
};
// Joy AI's "Open Joy" asks the same question (is Joy on in the dashboard?).
export const loadJoySettings = loadSettings;

const convoKey = (uid) => `sh-joy:convo:${uid}`;
const notesOffKey = (uid) => `sh-joy:notes-off:${uid}`;
const readJson = (store, key, fallback) => { try { return JSON.parse(store.getItem(key) || 'null') ?? fallback; } catch { return fallback; } };

// Joy's reply as the homepage shows it: paragraphs, "- " bullets, **bold**
// and [links](https://...).
function inline(text, key) {
  const out = [];
  const re = /\*\*([^*]+)\*\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;
  let last = 0;
  let m;
  let n = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1]) out.push(<em key={`${key}-${n++}`} className="jg-em">{m[1]}</em>);
    else out.push(<a key={`${key}-${n++}`} href={m[3]} target="_blank" rel="noopener noreferrer" className="jg-link">{m[2]}</a>);
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
function RichText({ text }) {
  const blocks = [];
  let list = null;
  String(text || '').split('\n').forEach((raw, i) => {
    const line = raw.trim();
    const bullet = line.match(/^[-*•]\s+(.*)$/) || line.match(/^\d+[.)]\s+(.*)$/);
    if (bullet) {
      if (!list) { list = []; blocks.push({ list }); }
      list.push(<li key={i}>{inline(bullet[1], `l${i}`)}</li>);
    } else {
      list = null;
      if (line) blocks.push({ p: <p key={i} className="jg-p">{inline(line, `p${i}`)}</p> });
    }
  });
  return blocks.map((b, i) => (b.list ? <ul key={`u${i}`} className="jg-list">{b.list}</ul> : <Fragment key={`b${i}`}>{b.p}</Fragment>));
}

export default function JoyGuide({ section, viewer, churchName = 'our church', onGo, canOpen, isLeader = false }) {
  const joy = useJoySrc();
  const uid = viewer?.id || null;
  const first = viewer?.firstname || 'friend';
  const [settings, setSettings] = useState(null);
  const [tip, setTip] = useState(null); // { text, step? }
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState([]); // { me?, text, mark? }
  const [asking, setAsking] = useState(false);
  const [q, setQ] = useState('');
  const [menu, setMenu] = useState(false);
  const [notes, setNotes] = useState(null); // null: not asked yet
  const [notesOff, setNotesOff] = useState(false);
  const bodyRef = useRef(null);
  const inputRef = useRef(null);
  const spot = useRef(null);
  const lastSection = useRef(section);
  const rootRef = useRef(null);

  useEffect(() => { loadSettings().then((s) => setSettings(s || {})); }, []);

  // On Chat she sits just above the open conversation's message box, by its
  // real height (quick replies, a reply or Joy's note make it taller), and in
  // her corner when no conversation is open. The page draws the box, so this
  // looks for it a few times a second rather than knowing when it changes.
  // On a phone, Book a service has a Send bar at the bottom: she sits above it
  // the same way, so she never covers the Send button.
  const liftAbove = LIFT_ABOVE[section];
  useEffect(() => {
    if (!liftAbove) return undefined;
    const place = () => {
      const el = rootRef.current;
      if (!el) return;
      const box = [...document.querySelectorAll(liftAbove)].map((c) => (c.offsetParent ? c.getBoundingClientRect() : null))
        .find((r) => r && r.width > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth);
      const want = box ? `${Math.max(0, Math.round(innerHeight - box.top + 8))}px` : '';
      if (el.style.getPropertyValue('--jg-lift') === want) return;
      if (want) el.style.setProperty('--jg-lift', want); else el.style.removeProperty('--jg-lift');
    };
    place();
    const timer = setInterval(place, 250);
    window.addEventListener('resize', place);
    const root = rootRef.current;
    return () => { clearInterval(timer); window.removeEventListener('resize', place); root?.style.removeProperty('--jg-lift'); };
  }, [liftAbove]);
  const remembers = settings?.memPages !== false;

  // The conversation, from earlier on this visit.
  useEffect(() => {
    if (!uid) return;
    try { setNotesOff(localStorage.getItem(notesOffKey(uid)) === '1'); } catch { /* private window */ }
    if (!remembers) return;
    const saved = readJson(sessionStorage, convoKey(uid), []);
    if (Array.isArray(saved) && saved.length) setMsgs(saved.slice(-40));
  }, [uid, remembers]);
  useEffect(() => {
    if (!uid || !remembers) return;
    try { sessionStorage.setItem(convoKey(uid), JSON.stringify(msgs.slice(-40))); } catch { /* full, or private */ }
  }, [msgs, uid, remembers]);

  const label = JOY_PAGES[section] || 'Dashboard';
  const roleLabel = getUserRoles(viewer || {})[0] || 'Member';
  const starters = useMemo(() => startersFor(section, viewer, settings), [section, viewer, settings]);
  const can = useCallback((s) => (canOpen ? canOpen(s) : true), [canOpen]);

  // A page's tip. It no longer pops up over the page (it sat on top of the
  // buttons in the corner): a gold dot on Joy says she has one, and opening
  // her shows it. Read once, it stays read on this device.
  const tipKey = uid ? `sh-joy-tip:${uid}:${section}` : null;
  const [newTip, setNewTip] = useState(false);
  useEffect(() => {
    setTip(null);
    if (!tipKey || !TIPS[section] || settings?.dash === false) { setNewTip(false); return; }
    let seen = false;
    try { seen = localStorage.getItem(tipKey) === '1'; } catch { /* private window */ }
    setNewTip(!seen);
  }, [section, tipKey, settings?.dash]);
  const markTipRead = () => {
    setNewTip(false);
    try { if (tipKey) localStorage.setItem(tipKey, '1'); } catch { /* private window */ }
  };

  // A new page in the middle of a conversation: a line saying so.
  useEffect(() => {
    if (lastSection.current === section) return;
    lastSection.current = section;
    setMenu(false);
    setMsgs((m) => (m.length && !m[m.length - 1].mark ? [...m, { mark: JOY_PAGES[section] || 'another page' }] : m));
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

  useEffect(() => {
    const el = bodyRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [msgs, asking, open]);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') { if (menu) setMenu(false); else setOpen(false); } };
    document.addEventListener('keydown', onKey);
    setTimeout(() => inputRef.current?.focus(), 250);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, menu]);

  const greeting = `Hi ${first}! 👋 I’m Joy, your guide on every page. ${TIPS[section] || 'Ask me anything about this page or the church.'}`;
  const openPanel = () => {
    setTip(null);
    clearSpot();
    setOpen(true);
    // A conversation from another page already has its greeting, so the tip
    // for this page is added after it, once.
    const pageTip = newTip ? TIPS[section] : null;
    setMsgs((m) => (!m.length ? [{ text: greeting }] : pageTip ? [...m, { text: pageTip }] : m));
    if (newTip) markTipRead();
  };
  const say = (me, text) => setMsgs((m) => [...m, me ? { me: true, text } : { text }]);
  // "Open Joy" elsewhere in the dashboard (Joy AI's header).
  const openRef = useRef(openPanel);
  openRef.current = openPanel;
  useEffect(() => {
    const onOpen = () => openRef.current();
    window.addEventListener('sh-joy-open', onOpen);
    return () => window.removeEventListener('sh-joy-open', onOpen);
  }, []);
  // /dashboard?joy=open: the website's "Ask Joy" for somebody signed in (the
  // homepage sends them here). Opened once her settings are in.
  useEffect(() => {
    if (!settings || settings.dash === false) return;
    const sp = new URLSearchParams(window.location.search);
    if (sp.get('joy') !== 'open') return;
    openRef.current();
    sp.delete('joy');
    const rest = sp.toString();
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${rest ? `?${rest}` : ''}${window.location.hash}`);
  }, [settings]);

  const remember = async (note) => {
    if (!settings?.memNotes) { say(false, 'I can’t keep notes right now, but I’ll keep that in mind for this conversation.'); return; }
    if (notesOff) { say(false, 'Remembering is switched off for you, so I won’t keep that. You can turn it on in my ⋯ menu.'); return; }
    try {
      const res = await fetch('/api/joy/memory', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actorId: uid, note }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { say(false, j.message || 'I couldn’t keep that just now.'); return; }
      setNotes((n) => (n ? [j.data, ...n] : n));
      say(false, `Got it. I’ll remember that: **${note}**. You can see or forget it any time in my ⋯ menu.`);
    } catch {
      say(false, 'I couldn’t reach the internet just now. Please try again.');
    }
  };

  const ask = async (question) => {
    const text = String(question || '').trim();
    if (!text || asking) return;
    if (!open) openPanel();
    if (text === TOUR_Q) { setOpen(false); tourStep(0); return; }
    say(true, text);
    setQ('');
    if (LOCAL[text]) { setTimeout(() => say(false, LOCAL[text]), 300); return; }
    const note = rememberRequest(text);
    if (note) { await remember(note); return; }
    setAsking(true);
    try {
      const history = msgs.filter((m) => !m.mark).slice(-HISTORY).map((m) => ({ role: m.me ? 'user' : 'assistant', content: m.text }));
      const pages = Object.entries(JOY_PAGES).filter(([k]) => can(k)).map(([, l]) => l).join(', ');
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          knowledge: true,
          place: 'dashboard',
          actorId: uid,
          page: label,
          useNotes: !notesOff,
          max_tokens: 500,
          messages: [
            { role: 'system', content: `You are Joy, the warm guide inside the SanctuaryHub dashboard of ${churchName}. ${first} is signed in and is on the ${label} page. Help with using the dashboard and with church information. When something is done on a page, name the page exactly as it is in the sidebar: ${pages}. Use **bold** for the one or two words that matter. Never ask for passwords or payment details.` },
            ...history,
            { role: 'user', content: text },
          ],
        }),
      });
      const j = await res.json().catch(() => ({}));
      const reply = j?.choices?.[0]?.message?.content?.trim();
      say(false, reply || j?.message || 'I couldn’t answer that just now. Please try again in a moment, or ask the church office.');
    } catch {
      say(false, 'I couldn’t reach the internet just now. Please try again.');
    } finally {
      setAsking(false);
    }
  };

  // ---- What Joy remembers ----
  const loadNotes = useCallback(async () => {
    if (!uid || !settings?.memNotes) { setNotes([]); return; }
    try {
      const res = await fetch(`/api/joy/memory?actorId=${encodeURIComponent(uid)}`, { cache: 'no-store' });
      const j = await res.json().catch(() => ({}));
      setNotes(Array.isArray(j.data) ? j.data : []);
    } catch { setNotes([]); }
  }, [uid, settings?.memNotes]);
  useEffect(() => { if (menu && notes === null) loadNotes(); }, [menu, notes, loadNotes]);
  const forget = async (id) => {
    setNotes((n) => (n || []).filter((x) => (id ? x.id !== id : false)));
    await fetch('/api/joy/memory', {
      method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(id ? { actorId: uid, id } : { actorId: uid, all: true }),
    }).catch(() => {});
  };
  const switchNotes = () => {
    const off = !notesOff;
    setNotesOff(off);
    try { if (off) localStorage.setItem(notesOffKey(uid), '1'); else localStorage.removeItem(notesOffKey(uid)); } catch { /* private window */ }
  };
  const startOver = () => {
    setMsgs([{ text: greeting }]);
    setMenu(false);
  };

  if (!uid || !settings || settings.dash === false) return null;
  const asked = new Set(msgs.filter((m) => m.me).map((m) => m.text));
  const lastIndex = msgs.length - 1;
  const fresh = msgs.length <= 1;
  const follow = starters.filter((s) => !asked.has(s.q)).slice(0, 2);
  const serving = summarizeGroups(describeRoleDetails(viewer));

  return (
    <div ref={rootRef} className={`jg${liftAbove ? ' lift' : ''}${open ? ' open' : ''}`}>
      {tip && !open && (
        <div className="jg-tip" role="status">
          <button type="button" className="jg-tip-x" onClick={() => { setTip(null); clearSpot(); }} aria-label="Close"><i className="fas fa-xmark"></i></button>
          <b>{tip.step != null ? `Joy’s tour · ${tip.step + 1} of ${CHAT_TOUR.length}` : 'Joy'}</b>
          <p>{tip.text}</p>
          <div className="jg-tip-acts">
            {tip.step != null ? (
              <>
                {tip.step < CHAT_TOUR.length - 1
                  ? <button type="button" className="jg-act" onClick={() => tourStep(tip.step + 1)}>Next</button>
                  : <button type="button" className="jg-act" onClick={() => tourStep(-1)}>Done</button>}
                {tip.step < CHAT_TOUR.length - 1 && <button type="button" className="jg-chip" onClick={() => { setTip(null); clearSpot(); }}>End tour</button>}
              </>
            ) : (
              <>
                <button type="button" className="jg-act" onClick={openPanel}>Ask Joy</button>
                {section === 'messages' && <button type="button" className="jg-chip" onClick={() => tourStep(0)}>Show me around</button>}
              </>
            )}
          </div>
        </div>
      )}

      <div className="jg-window" role="dialog" aria-label="Joy, your guide" aria-hidden={!open}>
        <div className="jg-head">
          <div className="jg-who">
            <img src={joy} alt="" className="jg-avatar" width={52} height={52} />
            <div>
              <span className="jg-name">Joy</span>
              <span className="jg-status"><i className="fas fa-circle"></i> Your guide on every page</span>
            </div>
          </div>
          <div className="jg-head-btns">
            <button type="button" onClick={() => setMenu((m) => !m)} aria-label="What Joy remembers" aria-expanded={menu} title="What Joy remembers"><i className="fas fa-ellipsis"></i></button>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close Joy"><i className="fas fa-times"></i></button>
          </div>
        </div>

        <div className="jg-body" ref={bodyRef} aria-live="polite">
          {msgs.map((m, i) => (m.mark ? (
            <div key={i} className="jg-mark"><span>Now on {m.mark}</span></div>
          ) : (
            <div key={i} className={`jg-msg ${m.me ? 'user' : 'assistant'}`}>
              <div className="jg-bubble">{m.me ? m.text : <RichText text={m.text} />}</div>
              {!m.me && i === lastIndex && !asking && (() => {
                const go = pagesNamedIn(m.text).filter((k) => k !== section && can(k)).slice(0, 2);
                return go.length > 0 && (
                  <div className="jg-acts">
                    {go.map((k) => (
                      <button key={k} type="button" className="jg-act" onClick={() => { onGo?.(k); }}>
                        Open {JOY_PAGES[k]} <i className="fas fa-arrow-right"></i>
                      </button>
                    ))}
                  </div>
                );
              })()}
            </div>
          )))}
          {asking && (
            <div className="jg-msg assistant"><div className="jg-bubble jg-typing" aria-label="Joy is writing"><span></span><span></span><span></span></div></div>
          )}
          {!asking && fresh && starters.length > 0 && (
            <div className="jg-try">
              <h4>Try asking</h4>
              <div className="jg-starts">
                {starters.map((s) => (
                  <button key={s.q} type="button" className="jg-start" onClick={() => ask(s.q)}>
                    <span className="jg-start-ic"><i className={`fas ${s.icon}`}></i></span>
                    <span>{s.q}{s.hint && <small>{s.hint}</small>}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {!asking && !fresh && !msgs[lastIndex]?.me && follow.length > 0 && (
            <div className="jg-chips">
              {follow.map((s) => <button key={s.q} type="button" className="jg-chip" onClick={() => ask(s.q)}>{s.q}</button>)}
            </div>
          )}
        </div>

        <div className="jg-ctx"><i className="fas fa-location-dot"></i> On <b>{label}</b> · as {roleLabel}</div>
        <form className="jg-input" onSubmit={(e) => { e.preventDefault(); ask(q); }}>
          <label className="jg-sr" htmlFor="jg-q">Ask Joy</label>
          <input id="jg-q" ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} maxLength={500} placeholder="Ask Joy anything..." autoComplete="off" />
          <button type="submit" disabled={!q.trim() || asking} aria-label="Send"><i className="fas fa-paper-plane"></i></button>
        </form>

        {menu && (
          <div className="jg-menu" role="dialog" aria-label="What Joy remembers">
            <div className="jg-menu-h">
              <h3>What Joy remembers</h3>
              <button type="button" onClick={() => setMenu(false)} aria-label="Close"><i className="fas fa-xmark"></i></button>
            </div>
            {isLeader && (
              <button type="button" className="jg-act jg-teach" onClick={() => { setMenu(false); setOpen(false); onGo?.('joy-ai'); }}>
                <i className="fas fa-wand-magic-sparkles"></i> Teach Joy
              </button>
            )}
            {settings.memAccount !== false && (
              <>
                <p className="jg-k">From your account (read each time, never stored)</p>
                <ul className="jg-mem">
                  <li><span>{getUserRoles(viewer).join(', ') || 'Member'}{serving ? ` · ${serving}` : ''}<small>Your role and where you serve</small></span></li>
                  <li><span>Your next Sundays on a lineup and the events you registered for<small>So I can answer about you</small></span></li>
                </ul>
              </>
            )}
            <p className="jg-k">This conversation</p>
            <ul className="jg-mem">
              <li>
                <span>{remembers ? 'Follows you between pages until you sign out' : 'Starts over when you leave the page'}<small>{msgs.filter((m) => m.me).length} questions so far</small></span>
                <button type="button" onClick={startOver}>Start over</button>
              </li>
            </ul>
            {settings.memNotes && (
              <>
                <p className="jg-k">Things you asked me to remember</p>
                <ul className="jg-mem">
                  {notes === null && <li><span>Loading…</span></li>}
                  {notes?.length === 0 && <li><span>Nothing yet. Say “remember …” and I’ll keep it here.</span></li>}
                  {(notes || []).map((n) => (
                    <li key={n.id}><span>{n.note}<small>{new Date(n.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</small></span><button type="button" className="is-danger" onClick={() => forget(n.id)}>Forget</button></li>
                  ))}
                </ul>
                <div className="jg-sw">
                  Let Joy remember things I tell her
                  <button type="button" className="jg-switch" aria-pressed={!notesOff} onClick={switchNotes} aria-label="Let Joy remember things I tell her"></button>
                </div>
                {(notes || []).length > 0 && <button type="button" className="jg-chip" onClick={() => forget(null)}>Forget everything</button>}
              </>
            )}
            <p className="jg-fine">Never kept: passwords, money details, prayer requests, or anything about other people.</p>
          </div>
        )}
      </div>

      <button type="button" className="jg-launcher" onClick={() => (open ? setOpen(false) : openPanel())} aria-label={newTip ? 'Ask Joy, your SanctuaryHub guide. She has a tip for this page.' : 'Ask Joy, your SanctuaryHub guide'} aria-expanded={open} title={newTip ? `Joy has a tip: ${TIPS[section]}` : 'Chat with Joy'}>
        <img src={joy} alt="" draggable="false" width={104} height={104} />
        {newTip && !open && <span className="jg-dot" aria-hidden="true"></span>}
      </button>
    </div>
  );
}
