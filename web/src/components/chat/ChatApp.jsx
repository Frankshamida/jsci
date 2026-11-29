'use client';

// Dashboard > Chat. Direct chats, a group for each ministry, and News (the
// church's announcements); a private Report to Super Admin button (Super
// Admins are not in the people list), the Reports inbox for Super Admins and
// the Care inbox for pastors. Joy reads along while someone types: unkind
// words are not sent until they are reworded, and words about wanting to die
// bring her care card and a note to the pastors.
//
// Everything arrives by polling (POLL_MS.chatOpen for the open conversation);
// browser Realtime cannot see these tables.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSmartPoll, POLL_MS } from '@/lib/pollingConfig';
import { getUserRoles } from '@/lib/permissions';
import { checkWords, unkindSpan, firstName, groupLook, shortWhen, lastSeenLabel, CHAT_VERSES, careOpener, nameHue, ministryLabel } from '@/lib/chat';
import { Avatar, GroupAvatar, JoyFace, personName, messageLine } from './chatUi';
import ChatMessages from './ChatMessages';
import ChatComposer from './ChatComposer';
import { ReportsInbox, CareInbox } from './ChatInboxes';
import { ReportSheet, InfoDrawer } from './ChatSheets';
import './chat.css';

const NARROW = 760;
const muteKey = (id) => `sh-chat-muted:${id}`;
const json = async (res) => res.json().catch(() => ({}));
const QUICK = ['Amen 🙏', 'Praying for you', 'See you on Sunday!', 'Thank you! 💛'];
const QUICK_GROUP = ['Amen 🙏', 'Noted, thank you!', 'See you at practice!', '🙌'];

export default function ChatApp({ viewer, active, canSend = true, canBroadcast = false, showToast, intent, onIntentDone, dailyVerse, openHub, viewProfile }) {
  const meId = viewer?.id;
  const roles = useMemo(() => getUserRoles(viewer || {}), [viewer]);
  const isSA = roles.includes('Super Admin');
  const isPastor = roles.includes('Pastor');
  const myFirst = firstName(viewer?.firstname || '') || 'friend';

  const [tab, setTab] = useState('chats');
  const [sel, setSel] = useState(null); // { type: 'dm' | 'group' | 'reports' | 'care' | 'news', id }
  const [view, setView] = useState('list'); // on a phone: the list, or the open chat
  const [narrow, setNarrow] = useState(false);
  const [people, setPeople] = useState(null);
  const [groups, setGroups] = useState(null);
  const [needsDb, setNeedsDb] = useState(false);
  const [thread, setThread] = useState([]);
  const [group, setGroup] = useState(null);
  const [news, setNews] = useState(null);
  const [reports, setReports] = useState(null);
  const [care, setCare] = useState(null);
  const [busy, setBusy] = useState(null);
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const [draft, setDraft] = useState('');
  const [reply, setReply] = useState(null); // { id?, name, text, hub? }
  const [joyMode, setJoyMode] = useState('warn');
  const [ui, setUi] = useState({ open: null, reactFor: null, unsendAsk: null, edit: null });
  const [pop, setPop] = useState(null);
  const [info, setInfo] = useState(false);
  const [more, setMore] = useState(false);
  const [sheet, setSheet] = useState(null);
  const [hubPosts, setHubPosts] = useState(null);
  const [sending, setSending] = useState(false);
  const [muted, setMuted] = useState({});
  const [newsForm, setNewsForm] = useState(null);
  const [counts, setCounts] = useState(null); // { care, reports } for the inbox cards
  const appRef = useRef(null);
  const bodyRef = useRef(null);
  const inputRef = useRef(null);
  const toBottom = useRef(true);
  const careSent = useRef('');
  const careTimer = useRef(null);

  // ---- width: one pane at a time on a phone ----
  useEffect(() => {
    const el = appRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => setNarrow(el.clientWidth <= NARROW));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    try { setMuted(JSON.parse(localStorage.getItem(muteKey(meId)) || '{}')); } catch { /* private window */ }
  }, [meId]);
  const toggleMute = (key) => setMuted((m) => {
    const next = { ...m, [key]: !m[key] };
    if (!next[key]) delete next[key];
    try { localStorage.setItem(muteKey(meId), JSON.stringify(next)); } catch { /* private window */ }
    showToast?.(next[key] ? 'Muted. Its new messages won’t count in your badges.' : 'Notifications are back on.', 'info');
    return next;
  });

  // ---- loading ----
  const loadPeople = useCallback(async () => {
    if (!meId) return;
    const j = await json(await fetch(`/api/messages?mode=users&userId=${encodeURIComponent(meId)}`, { cache: 'no-store' }));
    if (!j.success) throw new Error(j.message || 'Chats did not load');
    setPeople(j.data || []);
  }, [meId]);
  const loadGroups = useCallback(async () => {
    if (!meId) return;
    const j = await json(await fetch(`/api/chat/groups?actorId=${encodeURIComponent(meId)}`, { cache: 'no-store' }));
    if (j.code === 'NEEDS_MIGRATION') { setNeedsDb(true); setGroups([]); return; }
    if (j.success) { setNeedsDb(false); setGroups(j.data || []); }
  }, [meId]);
  const loadCounts = useCallback(async () => {
    if (!meId) return;
    const j = await json(await fetch(`/api/chat/summary?actorId=${encodeURIComponent(meId)}`, { cache: 'no-store' }));
    setCounts(j.success ? j.data : { care: 0, reports: 0 });
  }, [meId]);
  const loadLists = useCallback(async () => { await Promise.all([loadPeople(), loadGroups(), loadCounts()]); }, [loadPeople, loadGroups, loadCounts]);

  const loadOpen = useCallback(async () => {
    if (!meId || !sel) return;
    const id = encodeURIComponent(meId);
    if (sel.type === 'dm') {
      const j = await json(await fetch(`/api/messages?mode=thread&userId=${id}&withUserId=${encodeURIComponent(sel.id)}`, { cache: 'no-store' }));
      if (j.success) setThread((old) => {
        const next = j.data || [];
        if (next.length !== old.filter((m) => !String(m.id).startsWith('tmp-')).length) toBottom.current = toBottom.current || isNearBottom(bodyRef.current);
        return next;
      });
    } else if (sel.type === 'group') {
      const j = await json(await fetch(`/api/chat/groups?actorId=${id}&group=${encodeURIComponent(sel.id)}`, { cache: 'no-store' }));
      if (j.code === 'NEEDS_MIGRATION') { setNeedsDb(true); return; }
      if (j.success) setGroup((old) => {
        if (!old || old.key !== j.data.key || old.messages.length !== j.data.messages.length) toBottom.current = toBottom.current || !old || old.key !== j.data.key || isNearBottom(bodyRef.current);
        return j.data;
      });
    } else if (sel.type === 'reports') {
      const j = await json(await fetch(`/api/chat/reports?actorId=${id}`, { cache: 'no-store' }));
      if (j.code === 'NEEDS_MIGRATION') { setNeedsDb(true); setReports([]); return; }
      if (j.success) setReports(j.data || []);
    } else if (sel.type === 'care') {
      const j = await json(await fetch(`/api/chat/care?actorId=${id}`, { cache: 'no-store' }));
      if (j.code === 'NEEDS_MIGRATION') { setNeedsDb(true); setCare([]); return; }
      if (j.success) setCare(j.data || []);
    } else if (sel.type === 'news') {
      const j = await json(await fetch(`/api/messages?userId=${id}&type=broadcast`, { cache: 'no-store' }));
      if (j.success) setNews(j.data || []);
    }
  }, [meId, sel]);

  useSmartPoll(loadLists, POLL_MS.chatLists, { enabled: !!active && !!meId });
  const live = sel && (sel.type === 'dm' || sel.type === 'group');
  useSmartPoll(loadOpen, live ? POLL_MS.chatOpen : POLL_MS.chatInbox, { enabled: !!active && !!sel, immediate: false });
  // A newly opened conversation loads at once (the poll only refreshes it).
  useEffect(() => { if (active && sel) loadOpen().catch(() => {}); }, [loadOpen, active, sel]);

  // Keep the newest message in view when something arrives (unless reading back).
  useEffect(() => {
    if (!toBottom.current || !bodyRef.current) return;
    bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
    toBottom.current = false;
  });

  // ---- choosing what is open ----
  const open = useCallback((next, { phoneView = 'thread' } = {}) => {
    setSel(next);
    setUi({ open: null, reactFor: null, unsendAsk: null, edit: null });
    setReply(null); setPop(null); setMore(false); setJoyMode('warn');
    if (next?.type === 'dm') { setThread([]); setTab('chats'); }
    if (next?.type === 'group') { setGroup(null); setTab('groups'); }
    if (next?.type === 'reports' || next?.type === 'care') setTab('chats');
    if (next?.type === 'news') setTab('news');
    if (next?.type !== 'dm' && next?.type !== 'group') setInfo(false);
    toBottom.current = true;
    setView(phoneView);
  }, []);
  const openDm = useCallback((userId, draftText) => {
    open({ type: 'dm', id: userId });
    if (draftText != null) { setDraft(draftText); setTimeout(() => inputRef.current?.focus(), 60); }
  }, [open]);

  // First open: the first conversation on a computer (the list on a phone).
  useEffect(() => {
    if (sel || !people || !counts || narrow || !active) return;
    if (isPastor && counts.care) { open({ type: 'care' }); return; }
    if (isSA && counts.reports) { open({ type: 'reports' }); return; }
    const first = people.find((p) => p.last_message_at);
    if (first) open({ type: 'dm', id: first.id });
  }, [people, counts, sel, narrow, active, isPastor, isSA, open]);

  // Asked from elsewhere (the Community Hub's Message button): open that chat.
  useEffect(() => {
    if (!intent || !active || !people) return;
    if (intent.userId && intent.userId !== meId) {
      open({ type: 'dm', id: intent.userId });
      if (intent.draft) setDraft(intent.draft);
      if (intent.hubPost) {
        const h = intent.hubPost;
        setReply({ name: `${firstName(h.author_name)}’s post in the Hub`, text: String(h.content || '(a photo)').slice(0, 140), hub: { postId: h.id, authorId: h.author_id, author: h.author_name, text: String(h.content || '').slice(0, 600), reactions: h.likeCount || 0, comments: h.commentCount || 0 } });
      }
      setTimeout(() => inputRef.current?.focus(), 80);
    }
    onIntentDone?.();
  }, [intent, active, people, meId, open, onIntentDone]);

  // ---- who is who ----
  const peopleById = useMemo(() => Object.fromEntries((people || []).map((p) => [p.id, p])), [people]);
  const me = useMemo(() => ({ id: meId, firstname: viewer?.firstname, lastname: viewer?.lastname, profile_picture: viewer?.profile_picture }), [meId, viewer]);
  const dmPerson = useMemo(() => (sel?.type === 'dm' ? (peopleById[sel.id] || { id: sel.id, name: 'A member' }) : null), [sel, peopleById]);
  const who = useMemo(() => {
    if (sel?.type === 'group' && group) {
      return Object.fromEntries([...group.members.map((m) => [m.id, { ...m, hue: nameHue(m.id) }]), [meId, me]]);
    }
    return dmPerson ? { [dmPerson.id]: dmPerson, [meId]: me } : { [meId]: me };
  }, [sel, group, dmPerson, meId, me]);
  const messages = sel?.type === 'group' ? (group?.messages || []) : thread;
  const groupName = sel?.type === 'group' ? groupLook(sel.id).label : '';
  const them = sel?.type === 'group' ? `people in ${groupName}` : firstName(personName(dmPerson));
  const pastor = useMemo(() => {
    const list = (people || []).filter((p) => p.is_pastor && p.id !== meId);
    const p = list.find((x) => x.is_online) || list[0];
    if (!p) return null;
    const label = /^(pastor|ptr)/i.test(p.firstname || '') ? personName(p) : `Pastor ${firstName(personName(p))}`;
    return { id: p.id, label };
  }, [people, meId]);

  // ---- Joy reads along ----
  const editing = ui.edit;
  const flag = editing ? editing.flag : checkWords(draft);
  const docked = !!flag || joyMode === 'better';
  useEffect(() => {
    document.body.classList.toggle('joy-busy', !!active && docked);
    return () => document.body.classList.remove('joy-busy');
  }, [active, docked]);
  // "Better" shows for a moment after the words are changed.
  const lastFlag = useRef(null);
  useEffect(() => {
    if (lastFlag.current && !flag && (editing ? editing.text : draft).trim()) {
      setJoyMode('better');
      const t = setTimeout(() => setJoyMode('warn'), 2400);
      lastFlag.current = flag;
      return () => clearTimeout(t);
    }
    if (flag && joyMode === 'better') setJoyMode('warn');
    lastFlag.current = flag;
    return undefined;
  }, [flag]); // eslint-disable-line react-hooks/exhaustive-deps -- runs only when the flag changes
  // Words about wanting to die: tell the pastors (once per message, after a pause in typing).
  const place = sel?.type === 'group' ? `Typed in ${groupName} · not sent` : `Typed in a chat with ${them} · not sent`;
  useEffect(() => {
    clearTimeout(careTimer.current);
    const text = draft.trim();
    if (flag !== 'harmful' || editing || !text || careSent.current === text) return undefined;
    careTimer.current = setTimeout(() => {
      careSent.current = text;
      fetch('/api/chat/care', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actorId: meId, text, place }) }).catch(() => {});
    }, 1200);
    return () => clearTimeout(careTimer.current);
  }, [draft, flag, editing, meId, place]);
  const careChoice = (choice, extra = {}) => fetch('/api/chat/care', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actorId: meId, choice, ...extra }) }).catch(() => {});

  // ---- sending ----
  const post = async (payload) => {
    if (!sel || sending) return false;
    setSending(true);
    try {
      if (sel.type === 'dm') {
        const tmp = { id: `tmp-${Date.now()}`, sender_id: meId, receiver_id: sel.id, content: payload.content || messageLine(payload), kind: payload.kind || 'text', meta: payload.meta || null, reply_to: payload.replyTo || null, reactions: {}, created_at: new Date().toISOString() };
        setThread((t) => [...t, tmp]);
        toBottom.current = true;
        const res = await fetch('/api/messages', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ senderId: meId, receiverId: sel.id, content: payload.content, kind: payload.kind, meta: payload.meta, replyTo: payload.replyTo }) });
        const j = await json(res);
        if (!res.ok || !j.success) {
          setThread((t) => t.filter((m) => m.id !== tmp.id));
          showToast?.(j.message || 'Your message was not sent. Please try again.', 'warning');
          return false;
        }
        setThread((t) => t.map((m) => (m.id === tmp.id ? j.data : m)));
        loadPeople().catch(() => {});
      } else if (sel.type === 'group') {
        const res = await fetch('/api/chat/groups', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actorId: meId, group: sel.id, content: payload.content, kind: payload.kind, meta: payload.meta, replyTo: payload.replyTo }) });
        const j = await json(res);
        if (!res.ok || !j.success) { showToast?.(j.message || 'Your message was not sent. Please try again.', 'warning'); return false; }
        toBottom.current = true;
        setGroup((g) => (g ? { ...g, messages: [...g.messages, j.data] } : g));
        loadGroups().catch(() => {});
      }
      return true;
    } finally {
      setSending(false);
    }
  };
  const send = async (card) => {
    if (card) { await post({ ...card, replyTo: reply?.id }); setReply(null); return; }
    const text = draft.trim();
    if (!text) return;
    const f = checkWords(text);
    if (f === 'abusive') { shakeJoy(); return; }
    if (f === 'harmful') return; // Joy's card: "Send anyway" sends it
    await sendText(text);
  };
  const sendText = async (text) => {
    // A chat opened from a Hub post sends the post first, so they know what it is about.
    if (reply?.hub) await post({ kind: 'hub', meta: reply.hub });
    const ok = await post({ content: text, replyTo: reply?.id });
    if (ok) { setDraft(''); setReply(null); }
  };
  const shakeJoy = () => {
    const el = document.getElementById('ch-joydock');
    if (!el) return;
    el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
  };

  // ---- acting on a message ----
  const patchGroup = async (body) => {
    const res = await fetch('/api/chat/groups', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actorId: meId, ...body }) });
    const j = await json(res);
    if (!res.ok || !j.success) { showToast?.(j.message || 'That did not work. Please try again.', 'warning'); return null; }
    setGroup((g) => (g ? { ...g, messages: g.messages.map((m) => (m.id === j.data.id ? j.data : m)) } : g));
    return j.data;
  };
  const act = {
    react: async (m, emoji) => {
      setUi((u) => ({ ...u, reactFor: null, open: null }));
      if (sel.type === 'group') { await patchGroup({ id: m.id, action: 'react', emoji }); return; }
      const res = await fetch('/api/messages', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reactMessageId: m.id, emoji, userId: meId }) });
      const j = await json(res);
      if (j.success) setThread((t) => t.map((x) => (x.id === m.id ? { ...x, reactions: j.data.reactions } : x)));
      else showToast?.(j.message || 'That did not work.', 'warning');
    },
    reply: (m) => {
      setReply({ id: m.id, name: m.sender_id === meId ? 'yourself' : firstName(personName(who[m.sender_id])), text: messageLine(m) });
      setUi((u) => ({ ...u, open: null }));
      inputRef.current?.focus();
    },
    startEdit: (m) => setUi((u) => ({ ...u, open: null, edit: { id: m.id, text: m.content, flag: checkWords(m.content) } })),
    editChange: (text) => setUi((u) => ({ ...u, edit: { ...u.edit, text, flag: checkWords(text) } })),
    editCancel: () => setUi((u) => ({ ...u, edit: null })),
    editSave: async () => {
      const { id, text } = ui.edit;
      if (checkWords(text) === 'abusive') { shakeJoy(); return; }
      if (sel.type === 'group') { if (await patchGroup({ id, action: 'edit', content: text })) setUi((u) => ({ ...u, edit: null })); return; }
      const res = await fetch('/api/messages', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messageId: id, content: text, senderId: meId }) });
      const j = await json(res);
      if (!j.success) { showToast?.(j.message || 'That change was not saved.', 'warning'); return; }
      setThread((t) => t.map((m) => (m.id === id ? { ...m, content: text.trim(), is_edited: true } : m)));
      setUi((u) => ({ ...u, edit: null }));
    },
    unsend: async (m) => {
      setUi((u) => ({ ...u, unsendAsk: null, open: null }));
      if (sel.type === 'group') { await patchGroup({ id: m.id, action: 'unsend' }); return; }
      const j = await json(await fetch(`/api/messages?messageId=${m.id}&senderId=${meId}`, { method: 'DELETE' }));
      if (j.success) setThread((t) => t.map((x) => (x.id === m.id ? { ...x, is_unsent: true, content: '', meta: null, reactions: {} } : x)));
      else showToast?.(j.message || 'That message was not unsent.', 'warning');
    },
    pin: (m) => patchGroup({ id: m.id, action: m.is_pinned ? 'unpin' : 'pin' }),
    vote: (m, option) => patchGroup({ id: m.id, action: 'vote', option }),
    report: (m) => setSheet({ kind: 'hurt', details: '', attach: { label: `Message from ${personName(who[m.sender_id])}`, name: personName(who[m.sender_id]), text: messageLine(m), messageId: m.id, personId: m.sender_id } }),
    openHub: (postId) => openHub?.(postId),
  };
  const set = {
    open: (id) => setUi((u) => ({ ...u, open: id, reactFor: null })),
    reactFor: (id) => setUi((u) => ({ ...u, reactFor: id, open: id })),
    unsendAsk: (id) => setUi((u) => ({ ...u, unsendAsk: id, open: id })),
  };

  // ---- Joy's buttons ----
  const joy = {
    name: myFirst,
    them,
    pastor,
    act: {
      kindly: () => setJoyMode('suggest'),
      suggest: (t) => {
        if (editing) setUi((u) => ({ ...u, edit: { ...u.edit, text: t, flag: null } }));
        else setDraft(t);
        inputRef.current?.focus();
      },
      selfEdit: () => {
        setJoyMode('self');
        const el = editing ? document.querySelector('.ch-edit textarea') : inputRef.current;
        const span = unkindSpan(editing ? editing.text : draft);
        el?.focus();
        if (span) el?.setSelectionRange(span.start, span.end);
      },
      pray: () => { setJoyMode('pray'); careChoice('Prayed with Joy', { text: draft.trim(), place }); },
      pastor: () => {
        if (!pastor) return;
        careChoice('Opened a chat with a pastor', { text: draft.trim(), place });
        careSent.current = '';
        openDm(pastor.id, 'Pastor, can we talk? I’m going through something hard.');
        showToast?.(`${pastor.label} will see your message. Send it when you’re ready.`, 'info');
      },
      sendAnyway: async () => {
        const text = draft.trim();
        careChoice('Sent the message anyway', { text, place: sel?.type === 'group' ? `Sent to ${groupName}` : `Sent to ${them}` });
        await sendText(text);
      },
    },
  };

  // ---- reports and care ----
  const submitReport = async () => {
    setSheet((s) => ({ ...s, sending: true, error: '' }));
    const res = await fetch('/api/chat/reports', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actorId: meId, kind: sheet.kind, details: sheet.details, attached: sheet.attach }) });
    const j = await json(res);
    if (!res.ok || !j.success) { setSheet((s) => ({ ...s, sending: false, error: j.message || 'The report was not sent. Please try again.' })); return; }
    setSheet((s) => ({ ...s, sending: false, done: true }));
  };
  const reportStatus = async (r, status) => {
    setBusy(r.id);
    const j = await json(await fetch('/api/chat/reports', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actorId: meId, id: r.id, status }) }));
    setBusy(null);
    if (j.success) loadOpen(); else showToast?.(j.message || 'That did not save.', 'warning');
  };
  const careAct = async (c, action, note) => {
    setBusy(c.id);
    const j = await json(await fetch('/api/chat/care', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actorId: meId, id: c.id, action, note }) }));
    setBusy(null);
    if (!j.success) { showToast?.(j.message || 'That did not save.', 'warning'); return false; }
    await loadOpen();
    return true;
  };
  const careMessage = async (c) => {
    if (c.status === 'new') await careAct(c, 'take');
    openDm(c.member.id, careOpener(firstName(c.member.name)));
    showToast?.('Joy wrote a gentle start. Put it in your own words, then send.', 'info');
  };

  // ---- News ----
  const postNews = async (e) => {
    e.preventDefault();
    const subject = newsForm.subject.trim();
    const content = newsForm.content.trim();
    if (!subject || !content) return;
    const res = await fetch('/api/messages', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ senderId: meId, subject, content, isBroadcast: true }) });
    const j = await json(res);
    if (!j.success) { showToast?.(j.message || 'The announcement was not posted.', 'warning'); return; }
    setNewsForm(null);
    showToast?.('Posted to everyone.', 'success');
    loadOpen();
  };

  const loadHubPosts = async () => {
    if (hubPosts) return;
    const j = await json(await fetch(`/api/community?limit=6&userId=${encodeURIComponent(meId)}`, { cache: 'no-store' }));
    setHubPosts(j.success ? (j.data || []).slice(0, 6) : []);
  };

  // ---- the list ----
  const unreadOf = (key, n) => (muted[key] ? 0 : n || 0);
  const dmUnread = (people || []).reduce((a, p) => a + unreadOf(`dm:${p.id}`, p.unread_count), 0);
  const groupUnread = (groups || []).reduce((a, g) => a + unreadOf(`g:${g.key}`, g.unread_count), 0);
  const ql = q.trim().toLowerCase();
  const shownPeople = (people || []).filter((p) => {
    if (ql && !`${personName(p)} ${(p.ministries || []).map((m) => `${m} ${ministryLabel(m)}`).join(' ')}`.toLowerCase().includes(ql)) return false;
    if (filter === 'unread' && !p.unread_count) return false;
    if (filter === 'online' && !p.is_online) return false;
    return true;
  });
  const online = (people || []).filter((p) => p.is_online).slice(0, 14);
  const birthday = (people || []).find((p) => p.birthday_today);
  const newReports = reports ? reports.filter((r) => r.status === 'new').length : counts?.reports || 0;
  const newCare = care ? care.filter((c) => c.status === 'new').length : counts?.care || 0;

  const listPane = (
    <aside className="ch-list" aria-label="Chats">
      <div className="ch-lh">
        <h2>Chat</h2>
        <div className="ch-tabs" role="tablist" aria-label="Chat sections">
          <button type="button" role="tab" aria-selected={tab === 'chats'} onClick={() => setTab('chats')} className="ch-tab-chats"><i className="fas fa-comment"></i>Chats{dmUnread > 0 && <em className="ch-ub">{dmUnread}</em>}</button>
          <button type="button" role="tab" aria-selected={tab === 'groups'} onClick={() => setTab('groups')} className="ch-tab-groups"><i className="fas fa-comments"></i>Groups{groupUnread > 0 && <em className="ch-ub">{groupUnread}</em>}</button>
          <button type="button" role="tab" aria-selected={tab === 'news'} onClick={() => { setTab('news'); if (!narrow) open({ type: 'news' }); }}><i className="fas fa-bullhorn"></i>News</button>
        </div>
      </div>
      <label className="ch-search" htmlFor="ch-q"><i className="fas fa-magnifying-glass"></i>
        <input id="ch-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tab === 'groups' ? 'Search groups' : 'Search the church family'} autoComplete="off" />
      </label>

      {tab === 'chats' && (
        <>
          {isPastor && (
            <button type="button" className={`ch-rcard care${sel?.type === 'care' ? ' on' : ''}`} onClick={() => open({ type: 'care' })}>
              <span className="ch-rc-ic"><i className="fas fa-hand-holding-heart"></i></span>
              <span><b>Care inbox</b><small>{newCare ? `${newCare} ${newCare === 1 ? 'member' : 'members'} may need care` : 'Members Joy noticed may be having a hard day'}</small></span>
              {newCare ? <em className="ch-ub care">{newCare}</em> : <i className="fas fa-arrow-right"></i>}
            </button>
          )}
          {isSA ? (
            <button type="button" className={`ch-rcard${sel?.type === 'reports' ? ' on' : ''}`} onClick={() => open({ type: 'reports' })}>
              <span className="ch-rc-ic"><i className="fas fa-shield-halved"></i></span>
              <span><b>Reports inbox</b><small>{newReports ? `${newReports} new from members` : 'What members reported to you'}</small></span>
              {newReports ? <em className="ch-ub">{newReports}</em> : <i className="fas fa-arrow-right"></i>}
            </button>
          ) : (
            <button type="button" className="ch-rcard ch-report-card" onClick={() => setSheet({ kind: null, details: '', attach: null })}>
              <span className="ch-rc-ic"><i className="fas fa-shield-halved"></i></span>
              <span><b>Report to Super Admin</b><small>Private. Only the Super Admin reads it.</small></span>
              <i className="fas fa-arrow-right"></i>
            </button>
          )}
          {online.length > 0 && (
            <div className="ch-hub">
              <div className="ch-hub-h"><i className="fas fa-people-group"></i>Active in the Hub<button type="button" onClick={() => openHub?.()}>Open Hub</button></div>
              <div className="ch-hub-row">
                {online.map((p) => (
                  <button key={p.id} type="button" className="ch-hf" onClick={() => openDm(p.id)} title={personName(p)}>
                    <Avatar person={p} size={40} dot /><span>{firstName(personName(p))}</span>
                  </button>
                ))}
              </div>
              {birthday && (
                <button type="button" className="ch-bd" onClick={() => openDm(birthday.id)}>
                  <i className="fas fa-cake-candles"></i>{firstName(personName(birthday))}’s birthday is today. Say hi!
                </button>
              )}
            </div>
          )}
          <div className="ch-chips" role="group" aria-label="Show">
            {[['all', 'All'], ['unread', `Unread${dmUnread ? ` ${dmUnread}` : ''}`], ['online', 'Online']].map(([k, l]) => (
              <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}</button>
            ))}
          </div>
          <div className="ch-convos">
            {people === null && <div className="ch-skel"><span></span><span></span><span></span></div>}
            {people && shownPeople.map((p) => {
              const n = unreadOf(`dm:${p.id}`, p.unread_count);
              return (
                <button key={p.id} type="button" className={`ch-cv${sel?.type === 'dm' && sel.id === p.id ? ' on' : ''}${n ? ' unread' : ''}`} onClick={() => openDm(p.id)}>
                  <Avatar person={p} size={44} dot />
                  <span className="ch-cv-t">
                    <span className="ch-cv-n">{personName(p)}{p.is_super_admin && <em className="ch-tag">Super Admin</em>}{muted[`dm:${p.id}`] && <i className="fas fa-bell-slash"></i>}</span>
                    <span className="ch-cv-p">{p.last_message ? `${p.last_mine ? 'You: ' : ''}${p.last_message}` : (ministryLabel(p.ministries?.[0]) || p.position || 'Say hello 👋')}</span>
                  </span>
                  <span className="ch-cv-r"><small>{shortWhen(p.last_message_at)}</small>{n > 0 && <em className="ch-ub">{n}</em>}</span>
                </button>
              );
            })}
            {people && !shownPeople.length && <p className="ch-empty-l">{filter === 'unread' ? 'No unread chats. You’re all caught up.' : 'No one matches. Try another name or ministry.'}</p>}
          </div>
        </>
      )}

      {tab === 'groups' && (
        <>
          <p className="ch-note"><i className="fas fa-comments"></i><span>{isSA || roles.includes('Admin') ? 'Every ministry has a group. You can read and post in all of them.' : 'A group for each ministry you serve in. People join and leave with the ministry list.'}</span></p>
          <div className="ch-convos">
            {needsDb && <div className="ch-need"><b>One step left</b><p>Run <code>supabase/migrations/chat_redesign.sql</code> in the Supabase SQL editor to turn on group chats.</p></div>}
            {groups === null && <div className="ch-skel"><span></span><span></span></div>}
            {groups && groups.filter((g) => !ql || g.name.toLowerCase().includes(ql)).map((g) => {
              const n = unreadOf(`g:${g.key}`, g.unread_count);
              return (
                <button key={g.key} type="button" className={`ch-cv${sel?.type === 'group' && sel.id === g.key ? ' on' : ''}${n ? ' unread' : ''}`} onClick={() => open({ type: 'group', id: g.key })}>
                  <GroupAvatar groupKey={g.key} />
                  <span className="ch-cv-t">
                    <span className="ch-cv-n">{g.name}{muted[`g:${g.key}`] && <i className="fas fa-bell-slash"></i>}</span>
                    <span className="ch-cv-p">{g.last_message || `${g.members} members · say hello`}</span>
                  </span>
                  <span className="ch-cv-r"><small>{g.last_message_at ? shortWhen(g.last_message_at) : `${g.online} online`}</small>{n > 0 && <em className="ch-ub">{n}</em>}</span>
                </button>
              );
            })}
            {groups && !groups.length && !needsDb && <p className="ch-empty-l">You’re not in a ministry yet. Ministry groups appear here when an Admin adds you to one.</p>}
          </div>
        </>
      )}

      {tab === 'news' && (
        <>
          {canBroadcast && (
            <button type="button" className="ch-rcard" onClick={() => { open({ type: 'news' }); setNewsForm({ subject: '', content: '' }); }}>
              <span className="ch-rc-ic"><i className="fas fa-plus"></i></span>
              <span><b>New announcement</b><small>Goes to everyone’s News</small></span><i className="fas fa-arrow-right"></i>
            </button>
          )}
          <div className="ch-convos">
            {(news || []).filter((n) => !ql || `${n.subject} ${n.content}`.toLowerCase().includes(ql)).map((n) => (
              <button key={n.id} type="button" className="ch-cv" onClick={() => { open({ type: 'news' }); setTimeout(() => document.getElementById(`ch-n-${n.id}`)?.scrollIntoView({ block: 'start' }), 120); }}>
                <span className="ch-rc-ic round"><i className="fas fa-bullhorn"></i></span>
                <span className="ch-cv-t"><span className="ch-cv-n">{n.subject || 'Announcement'}</span><span className="ch-cv-p">{n.content}</span></span>
                <span className="ch-cv-r"><small>{shortWhen(n.created_at)}</small></span>
              </button>
            ))}
            {news === null && sel?.type !== 'news' && <p className="ch-empty-l"><button type="button" className="ch-link" onClick={() => open({ type: 'news' })}>Show the announcements</button></p>}
            {news && !news.length && <p className="ch-empty-l">No announcements yet.</p>}
          </div>
        </>
      )}
    </aside>
  );

  // ---- the open conversation ----
  const back = <button type="button" className="ch-ib ch-back" onClick={() => { setView('list'); setInfo(false); }} aria-label="Back to chats"><i className="fas fa-chevron-left"></i></button>;
  let head = null;
  let body = null;
  let composer = null;
  const pinned = sel?.type === 'group' ? [...(group?.messages || [])].reverse().find((m) => m.is_pinned && !m.is_unsent) : null;
  const canReport = !isSA;

  if (!sel) {
    body = (
      <div className="ch-hello"><JoyFace size={110} /><b>Hi {myFirst}! Pick someone to chat with.</b>
        <span>Or open your ministry group under Groups. I’m here if you need help.</span></div>
    );
  } else if (sel.type === 'reports') {
    head = <div className="ch-head">{back}<span className="ch-rc-ic"><i className="fas fa-shield-halved"></i></span><div className="ch-ht"><b>Reports inbox</b><small>Only you see these. Members are never told who reported.</small></div></div>;
    body = needsDb ? <div className="ch-need"><b>One step left</b><p>Run <code>supabase/migrations/chat_redesign.sql</code> to turn on reports.</p></div>
      : <ReportsInbox reports={reports} busy={busy} onStatus={reportStatus} onMessage={(id) => openDm(id)} />;
  } else if (sel.type === 'care') {
    head = <div className="ch-head">{back}<span className="ch-rc-ic care"><i className="fas fa-hand-holding-heart"></i></span><div className="ch-ht"><b>Care inbox</b><small>Only pastors see this. Joy adds a member when they write about wanting to die.</small></div></div>;
    body = needsDb ? <div className="ch-need"><b>One step left</b><p>Run <code>supabase/migrations/chat_redesign.sql</code> to turn on the Care inbox.</p></div>
      : <CareInbox alerts={care} busy={busy} onAct={careAct} onMessage={careMessage} />;
  } else if (sel.type === 'news') {
    head = <div className="ch-head">{back}<span className="ch-rc-ic"><i className="fas fa-bullhorn"></i></span><div className="ch-ht"><b>News</b><small>Announcements from the church office and ministries</small></div></div>;
    body = (
      <div className="ch-news">
        {newsForm && (
          <form className="ch-ann form" onSubmit={postNews}>
            <label className="ch-fl">Title<input value={newsForm.subject} maxLength={200} onChange={(e) => setNewsForm((f) => ({ ...f, subject: e.target.value }))} placeholder="Choir rehearsal moved" autoFocus /></label>
            <label className="ch-fl">Message<textarea rows={4} value={newsForm.content} maxLength={2000} onChange={(e) => setNewsForm((f) => ({ ...f, content: e.target.value }))} placeholder="What everyone needs to know" /></label>
            <div className="ch-sh-acts"><button type="button" className="ch-btn ghost" onClick={() => setNewsForm(null)}>Cancel</button><button type="submit" className="ch-btn" disabled={!newsForm.subject.trim() || !newsForm.content.trim()}><i className="fas fa-paper-plane"></i>Post to everyone</button></div>
          </form>
        )}
        {news === null && <div className="ch-skel"><span></span><span></span></div>}
        {(news || []).map((n) => (
          <article key={n.id} id={`ch-n-${n.id}`} className="ch-ann">
            <small><i className="fas fa-bullhorn"></i>{personName(n.users) || 'Church Office'} · {shortWhen(n.created_at)}</small>
            <h3>{n.subject || 'Announcement'}</h3><p>{n.content}</p>
          </article>
        ))}
        {news && !news.length && <p className="ch-empty-l">No announcements yet.</p>}
      </div>
    );
  } else {
    const isGroupSel = sel.type === 'group';
    const convKey = isGroupSel ? `g:${sel.id}` : `dm:${sel.id}`;
    if (isGroupSel) {
      const members = (group?.members || []).filter((m) => !m.former);
      head = (
        <div className="ch-head">{back}<GroupAvatar groupKey={sel.id} size={40} />
          <div className="ch-ht"><b>{groupName}</b><small>{group ? `${members.length} ${members.length === 1 ? 'member' : 'members'}` : 'Loading…'}{group && <><i className="ch-on"></i>{members.filter((m) => m.is_online).length} online</>}</small></div>
          <div className="ch-ha">
            <button type="button" className="ch-ib" onClick={() => setInfo((v) => !v)} title="Members" aria-label="Members and details"><i className="fas fa-user-group"></i></button>
            <button type="button" className="ch-ib" onClick={() => setMore((v) => !v)} aria-label="More" aria-expanded={more}><i className="fas fa-ellipsis-vertical"></i></button>
          </div>
          {more && (
            <div className="ch-menu" role="menu" onMouseLeave={() => setMore(false)}>
              <button type="button" role="menuitem" onClick={() => { setInfo(true); setMore(false); }}><i className="fas fa-user-group"></i>Members</button>
              <button type="button" role="menuitem" onClick={() => { toggleMute(convKey); setMore(false); }}><i className={`fas ${muted[convKey] ? 'fa-bell' : 'fa-bell-slash'}`}></i>{muted[convKey] ? 'Turn notifications on' : 'Mute this group'}</button>
              {canReport && <button type="button" role="menuitem" className="bad" onClick={() => { setSheet({ kind: 'member', details: '', attach: { label: 'The group', name: groupName, text: `Something in the ${groupName} group` } }); setMore(false); }}><i className="fas fa-flag"></i>Report to Super Admin</button>}
            </div>
          )}
        </div>
      );
    } else {
      const p = dmPerson;
      head = (
        <div className="ch-head">{back}<Avatar person={p} size={40} dot />
          <div className="ch-ht"><b>{personName(p)}</b><small>{p.is_online ? <><i className="ch-on"></i>Active now</> : `Last seen ${lastSeenLabel(p.chat_last_seen)}`}{p.ministries?.[0] && <span className="ch-hmin"> · {ministryLabel(p.ministries[0])}</span>}</small></div>
          <div className="ch-ha">
            <button type="button" className="ch-ib" onClick={() => viewProfile?.(p.id, personName(p), p.profile_picture)} title="Community Hub profile" aria-label="Community Hub profile"><i className="fas fa-people-group"></i></button>
            <button type="button" className="ch-ib" onClick={() => setInfo((v) => !v)} title="Details" aria-label="Details"><i className="fas fa-circle-info"></i></button>
            <button type="button" className="ch-ib" onClick={() => setMore((v) => !v)} aria-label="More" aria-expanded={more}><i className="fas fa-ellipsis-vertical"></i></button>
          </div>
          {more && (
            <div className="ch-menu" role="menu" onMouseLeave={() => setMore(false)}>
              <button type="button" role="menuitem" onClick={() => { viewProfile?.(p.id, personName(p), p.profile_picture); setMore(false); }}><i className="fas fa-people-group"></i>View in Community Hub</button>
              <button type="button" role="menuitem" onClick={() => { toggleMute(convKey); setMore(false); }}><i className={`fas ${muted[convKey] ? 'fa-bell' : 'fa-bell-slash'}`}></i>{muted[convKey] ? 'Turn notifications on' : 'Mute notifications'}</button>
              {canReport && <button type="button" role="menuitem" className="bad" onClick={() => { setSheet({ kind: 'member', details: '', attach: { label: 'The chat', name: personName(p), text: `The whole chat with ${personName(p)}`, personId: p.id } }); setMore(false); }}><i className="fas fa-flag"></i>Report to Super Admin</button>}
            </div>
          )}
        </div>
      );
    }
    const loading = isGroupSel ? !group : false;
    if (loading) body = <div className="ch-skel"><span></span><span></span><span></span></div>;
    else if (isGroupSel && needsDb) body = <div className="ch-need"><b>One step left</b><p>Run <code>supabase/migrations/chat_redesign.sql</code> in the Supabase SQL editor to turn on group chats.</p></div>;
    else if (!messages.length) {
      body = (
        <div className="ch-hello"><JoyFace size={96} />
          {isGroupSel ? <><b>Start the conversation</b><span>Everyone in {groupName} will see it.</span></>
            : <><b>Say hi to {firstName(personName(dmPerson))}!</b><span>{[dmPerson.position, ministryLabel(dmPerson.ministries?.[0])].filter(Boolean).join(' · ') || 'A short hello goes a long way.'}</span>
              <div className="ch-qr center">{['Hi! 👋', `Hi ${firstName(personName(dmPerson))}, nice to meet you!`, 'God bless your week!'].map((t) => <button key={t} type="button" onClick={() => { setDraft(t); inputRef.current?.focus(); }}>{t}</button>)}</div></>}
        </div>
      );
    } else {
      body = <ChatMessages messages={messages} meId={meId} who={who} isGroup={isGroupSel} canLead={!!group?.can_lead} canReport={canReport} ui={ui} set={set} act={act} />;
    }
    const verses = [...(dailyVerse?.reference && dailyVerse?.text ? [{ ref: dailyVerse.reference, text: dailyVerse.text }] : []), ...CHAT_VERSES];
    const quick = isGroupSel ? QUICK_GROUP : dmPerson?.birthday_today ? [`Happy birthday, ${firstName(personName(dmPerson))}! 🎉`, 'Blessed birthday! 🎂💛', 'Praying for a joyful year ahead!'] : QUICK;
    composer = canSend && !(isGroupSel && needsDb) ? (
      <ChatComposer value={draft} setValue={setDraft} onSend={send} sending={sending} inputRef={inputRef}
        placeholder={isGroupSel ? `Message ${groupName}` : `Message ${firstName(personName(dmPerson))}`}
        flag={flag} joyMode={joyMode} joy={joy} reply={reply} onClearReply={() => setReply(null)}
        quick={quick} pop={pop} setPop={setPop} verses={verses} hubPosts={hubPosts} loadHubPosts={loadHubPosts} isGroup={isGroupSel} />
    ) : null;
    if (isGroupSel && pinned) {
      head = (
        <>{head}
          <button type="button" className="ch-pin" onClick={() => document.getElementById(`ch-m-${pinned.id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })}>
            <i className="fas fa-thumbtack"></i><span><b>Pinned:</b> {messageLine(pinned)}</span><i className="fas fa-arrow-right"></i>
          </button>
        </>
      );
    }
  }

  return (
    <div className={`ch-app${narrow ? ' narrow' : ''}`} data-view={view} ref={appRef}>
      {listPane}
      <section className="ch-thread" aria-label="Conversation">
        {head}
        <div className="ch-body" ref={bodyRef} aria-live="polite" onClick={(e) => { if (!e.target.closest('.ch-msg')) setUi((u) => ({ ...u, open: null, reactFor: null })); }}>{body}</div>
        {composer}
        {info && sel?.type === 'dm' && (
          <InfoDrawer kind="person" person={dmPerson} meId={meId} muted={!!muted[`dm:${sel.id}`]} canReport={canReport}
            onClose={() => setInfo(false)} onMute={() => toggleMute(`dm:${sel.id}`)} onHubProfile={() => viewProfile?.(dmPerson.id, personName(dmPerson), dmPerson.profile_picture)}
            onReport={() => setSheet({ kind: 'member', details: '', attach: { label: 'The chat', name: personName(dmPerson), text: `The whole chat with ${personName(dmPerson)}`, personId: dmPerson.id } })} onMessage={openDm} />
        )}
        {info && sel?.type === 'group' && group && (
          <InfoDrawer kind="group" group={group} meId={meId} muted={!!muted[`g:${sel.id}`]} canReport={canReport}
            onClose={() => setInfo(false)} onMute={() => toggleMute(`g:${sel.id}`)} onHubProfile={() => openHub?.()}
            onReport={() => setSheet({ kind: 'member', details: '', attach: { label: 'The group', name: groupName, text: `Something in the ${groupName} group` } })} onMessage={(id) => { setInfo(false); openDm(id); }} />
        )}
      </section>
      {sheet && (
        <div className="ch-ov" onMouseDown={(e) => { if (e.target === e.currentTarget) setSheet(null); }}>
          <ReportSheet sheet={sheet} setSheet={setSheet} onSubmit={submitReport} onClose={() => setSheet(null)} myFirst={myFirst} />
        </div>
      )}
    </div>
  );
}

function isNearBottom(el) {
  return !el || el.scrollHeight - el.scrollTop - el.clientHeight < 120;
}
