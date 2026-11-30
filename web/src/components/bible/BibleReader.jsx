'use client';

// Dashboard > Resources > Bible Reader.
//
// The chapter, set like a printed Bible, with Joy beside it to explain, answer
// and help the reader reflect. Text comes from /api/bible/chapter (exact
// public-domain editions, or the AI for the versions with no source yet);
// a member's highlights, notes, bookmarks and reading streak from
// /api/bible/me; Joy from /api/bible/study.
//
// Everything that leaves this screen goes through the props: onGo (open
// another section), onShareToHub (prefill the Community Hub composer),
// onSetLifeVerse (the profile's life verse) and toast.

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Literata } from 'next/font/google';
import {
  BIBLE_BOOKS, BIBLE_VERSIONS, DEFAULT_VERSION, HIGHLIGHT_COLORS, NOTE_MAX, OLD_TESTAMENT_COUNT,
  chapterLabel, longBookName, neighbourChapters, parseReference, versionOf,
} from '@/lib/bible';
import './bibleReader.css';

const serif = Literata({ subsets: ['latin', 'latin-ext'], style: ['normal', 'italic'], display: 'swap', variable: '--br-serif' });

const PREFS_KEY = 'bibleReaderPrefs';
const LAST_KEY = 'bibleReaderLast';
const RECENT_KEY = 'bibleReaderRecent';
const VERSION_KEY = 'bibleVersionPref';
const POETRY = new Set(['Psalms', 'Proverbs', 'Song of Solomon', 'Lamentations', 'Job']);
const COLOR_NAMES = { y: 'Yellow', g: 'Green', b: 'Blue', p: 'Pink' };
const LANG_OF_VERSION = { TAGALOG: 'tl', CEBUANO: 'ceb' };
const ASK_STARTERS = [
  'Summarise this chapter in three sentences',
  'What does this chapter teach about God?',
  'How can I live this out this week?',
  'How would I explain this to a child?',
];

const readJson = (key, fallback) => {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
};
const writeJson = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private window */ } };
const keyOf = (p) => `${p.book} ${p.chapter}`;

// "John 3:16", "John 3:16–18", "John 3:3, 16"
function rangeLabel(book, chapter, nums) {
  const ns = [...nums].sort((a, b) => a - b);
  if (!ns.length) return chapterLabel(book, chapter);
  const runs = [];
  ns.forEach((n) => { const last = runs[runs.length - 1]; if (last && n === last[1] + 1) last[1] = n; else runs.push([n, n]); });
  return `${chapterLabel(book, chapter)}:${runs.map(([a, b]) => (a === b ? a : `${a}–${b}`)).join(', ')}`;
}

// Prose falls into paragraphs of a few verses, broken where a sentence ends;
// poetry keeps one verse to a line.
function paragraphs(verses, poetic) {
  if (poetic) return verses.map((v) => [v]);
  const out = [];
  let cur = [];
  verses.forEach((v, i) => {
    cur.push(v);
    const ends = /[.?!”’"]$/.test(v.t);
    if ((cur.length >= 5 && ends) || cur.length >= 8 || i === verses.length - 1) { out.push(cur); cur = []; }
  });
  return out;
}

// Four words worth remembering, spread across the verse, for the blanks game.
// { parts, answers }: the verse is parts[0] answers[0] parts[1] answers[1] ...
function blanksFor(text) {
  const tokens = String(text || '').split(/(\s+)/);
  const long = [];
  tokens.forEach((t, i) => { if (t.replace(/[^\p{L}’']/gu, '').length >= 4) long.push(i); });
  if (long.length < 2) return null;
  const want = Math.min(4, long.length);
  const picks = new Set(Array.from({ length: want }, (_, k) => long[Math.floor(((k + 0.5) * long.length) / want)]));
  const parts = [];
  const answers = [];
  let buf = '';
  tokens.forEach((t, i) => {
    const m = picks.has(i) ? t.match(/^([^\p{L}’']*)([\p{L}’']+)(.*)$/u) : null;
    if (m) { parts.push(buf + m[1]); answers.push(m[2]); buf = m[3]; } else buf += t;
  });
  parts.push(buf);
  return answers.length >= 2 ? { parts, answers } : null;
}

function Icon({ d, size = 18, sw = 2 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {d.split('|').map((p) => <path key={p} d={p} />)}
    </svg>
  );
}
const P = {
  book: 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z|M4 19V5',
  down: 'm6 9 6 6 6-6', up: 'm6 15 6-6 6 6', left: 'm15 6-6 6 6 6', right: 'm9 6 6 6-6 6', x: 'M6 6l12 12|M18 6 6 18',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z|m20 20-3.5-3.5',
  copy: 'M10 8h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2z|M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2',
  mark: 'M6 3h12v18l-6-4-6 4z', note: 'M4 20h4L19 9l-4-4L4 16z|m13 7 4 4',
  share: 'M18 2.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z|M6 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z|M18 16.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z|m8.2 10.8 7.6-4.4|m8.2 13.2 7.6 4.4',
  spark: 'M12 3v4|M12 17v4|M3 12h4|M17 12h4|M6 6l2.5 2.5|M15.5 15.5 18 18|M6 18l2.5-2.5|M15.5 8.5 18 6',
  play: 'M7 4v16l13-8z', stop: 'M6 6h12v12H6z', check: 'm5 12 4 4 10-10', send: 'M5 12h14|M13 6l6 6-6 6',
  video: 'M5 6h9a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z|m16 10 5-3v10l-5-3z',
  pen: 'M4 20h4L19 9l-4-4L4 16z', group: 'M9 4.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z|M2.5 20a6.5 6.5 0 0 1 13 0|M16 4.5a3.5 3.5 0 0 1 0 7|M18 14a6 6 0 0 1 3.5 6',
  warn: 'M12 3 2 20h20z|M12 10v4|M12 17h.01',
};

export default function BibleReader({ userId, canOpen, onGo, onShareToHub, onSetLifeVerse, toast }) {
  const [booted, setBooted] = useState(false);
  const [place, setPlace] = useState({ book: 'John', chapter: 1 });
  const [version, setVersion] = useState(DEFAULT_VERSION);
  const [text, setText] = useState({ status: 'loading' });
  const [me, setMe] = useState({ ready: true, marks: [], read: false, readChapters: [], progress: null, streak: 0, readToday: false });
  const [sel, setSel] = useState([]);
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [prefs, setPrefs] = useState({ fs: 19, font: 'serif', sp: 'normal', page: 'auto' });
  const [tab, setTab] = useState('explain');
  const [level, setLevel] = useState('standard');
  const [lang, setLang] = useState('en');
  const [joyHidden, setJoyHidden] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [wide, setWide] = useState(true);
  const [explain, setExplain] = useState({});
  const [verseHelp, setVerseHelp] = useState({});
  const [reflect, setReflect] = useState({});
  const [chats, setChats] = useState({});
  const [askText, setAskText] = useState('');
  const [quiz, setQuiz] = useState({});
  const [openX, setOpenX] = useState({});
  const [q, setQ] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [menu, setMenu] = useState(null);
  const [picker, setPicker] = useState(null);
  const [share, setShare] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [recent, setRecent] = useState([]);
  const [sermons, setSermons] = useState([]);
  const [tick, setTick] = useState(0);

  const cqRef = useRef(null);
  const searchRef = useRef(null);
  const toolsRef = useRef(null);
  const msgsRef = useRef(null);
  const wantServerPlace = useRef(false);
  const pendingVerse = useRef(null);

  const v = versionOf(version);
  const chapterKey = keyOf(place);
  const count = BIBLE_BOOKS.find(([b]) => b === place.book)?.[1] || 1;
  const verses = useMemo(() => (text.status === 'ready' ? text.verses : []), [text]);
  const byNum = useMemo(() => new Map(verses.map((x) => [x.v, x.t])), [verses]);
  const marks = useMemo(() => new Map((me.marks || []).map((m) => [m.verse, m])), [me.marks]);
  const joyVisible = wide ? !joyHidden : sheetOpen;
  const say = useCallback((msg, type = 'info') => { if (toast) toast(msg, type); }, [toast]);

  /* ---------- start-up: where they left off, their settings ---------- */
  useEffect(() => {
    const saved = readJson(PREFS_KEY, null);
    if (saved) setPrefs((p) => ({ ...p, ...saved }));
    const last = readJson(LAST_KEY, null);
    if (last && BIBLE_BOOKS.some(([b, n]) => b === last.book && last.chapter >= 1 && last.chapter <= n)) setPlace({ book: last.book, chapter: last.chapter });
    else wantServerPlace.current = true;
    let pref = null;
    try { pref = localStorage.getItem(VERSION_KEY); } catch { pref = null; }
    const known = BIBLE_VERSIONS.find((x) => x.id === String(pref || '').toUpperCase());
    if (known) { setVersion(known.id); if (LANG_OF_VERSION[known.id]) setLang(LANG_OF_VERSION[known.id]); }
    setRecent(readJson(RECENT_KEY, []));
    setBooted(true);
  }, []);

  /* ---------- Joy beside the page, or as a sheet, by the room we have ---------- */
  useEffect(() => {
    const el = cqRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(() => { if (el.clientWidth) setWide(el.clientWidth >= 1000); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /* ---------- the chapter, and the member's marks on it ---------- */
  const loadMe = useCallback(async (at) => {
    if (!userId) return;
    try {
      const res = await fetch(`/api/bible/me?actorId=${encodeURIComponent(userId)}&book=${encodeURIComponent(at.book)}&chapter=${at.chapter}`);
      const data = await res.json();
      if (data.success) {
        setMe(data);
        if (wantServerPlace.current && data.progress && keyOf(data.progress) !== keyOf(at)) {
          wantServerPlace.current = false;
          setPlace({ book: data.progress.book, chapter: data.progress.chapter });
          if (data.progress.version) setVersion(data.progress.version);
        }
        wantServerPlace.current = false;
      }
    } catch { /* the reader still works without them */ }
  }, [userId]);

  useEffect(() => {
    if (!booted || !userId) return undefined;
    let gone = false;
    setText({ status: 'loading' });
    setSel([]);
    setNoteOpen(false);
    if (typeof window !== 'undefined' && window.speechSynthesis) window.speechSynthesis.cancel();
    setSpeaking(false);
    (async () => {
      try {
        const res = await fetch(`/api/bible/chapter?book=${encodeURIComponent(place.book)}&chapter=${place.chapter}&version=${version}&actorId=${encodeURIComponent(userId)}`);
        const data = await res.json();
        if (gone) return;
        if (!data.success) { setText({ status: 'error', message: data.message || 'This chapter could not be loaded.' }); return; }
        setText({ status: 'ready', verses: data.verses, exact: data.exact });
        if (pendingVerse.current) {
          const n = pendingVerse.current;
          pendingVerse.current = null;
          setTimeout(() => flashVerse(n), 60);
        }
      } catch {
        if (!gone) setText({ status: 'error', message: 'This chapter could not be loaded. Check your connection and try again.' });
      }
    })();
    // A first visit on this device asks the server where they left off before
    // saying where they are, so it cannot overwrite that with John 1.
    const firstLook = wantServerPlace.current;
    loadMe(place);
    writeJson(LAST_KEY, place);
    setRecent((r) => { const next = [chapterKey, ...r.filter((k) => k !== chapterKey)].slice(0, 5); writeJson(RECENT_KEY, next); return next; });
    if (!firstLook) {
      fetch('/api/bible/me', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actorId: userId, action: 'position', book: place.book, chapter: place.chapter, version }),
      }).catch(() => {});
    }
    return () => { gone = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- flashVerse and chapterKey follow place
  }, [booted, userId, place.book, place.chapter, version, loadMe, tick]);

  /* ---------- sermons on this passage ---------- */
  useEffect(() => {
    if (!userId) return;
    fetch(`/api/sermons?actorId=${encodeURIComponent(userId)}`)
      .then((r) => r.json())
      .then((d) => { if (d.success && Array.isArray(d.sermons)) setSermons(d.sermons); })
      .catch(() => {});
  }, [userId]);
  const sermon = useMemo(() => {
    const names = place.book === 'Psalms' ? '(?:Psalms?|Ps\\.?)' : place.book.replace(/\s+/g, '\\s+');
    const re = new RegExp(`\\b${names}\\s+${place.chapter}(?!\\d)`, 'i');
    return sermons.find((s) => re.test(s.passage || '')) || null;
  }, [sermons, place.book, place.chapter]);

  /* ---------- Joy ---------- */
  const study = useCallback(async (payload) => {
    const res = await fetch('/api/bible/study', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actorId: userId, book: place.book, chapter: place.chapter, version, lang, ...payload }),
    });
    const data = await res.json().catch(() => ({}));
    if (!data.success) throw new Error(data.message || 'Joy could not answer just now.');
    return data;
  }, [userId, place.book, place.chapter, version, lang]);

  const explainKey = `${chapterKey}|${v.source}|${level}|${lang}`;
  const reflectKey = `${chapterKey}|${v.source}|${lang}`;
  const verseKey = `${chapterKey}|${[...sel].sort((a, b) => a - b).join(',')}|${lang}`;

  const runExplain = useCallback(() => {
    setExplain((m) => ({ ...m, [explainKey]: { status: 'loading' } }));
    study({ kind: 'explain', level })
      .then((data) => setExplain((m) => ({ ...m, [explainKey]: { status: 'ready', data } })))
      .catch((e) => setExplain((m) => ({ ...m, [explainKey]: { status: 'error', message: e.message } })));
  }, [explainKey, study, level]);
  useEffect(() => {
    if (joyVisible && tab === 'explain' && text.status === 'ready' && !explain[explainKey]) runExplain();
  }, [joyVisible, tab, text.status, explain, explainKey, runExplain]);

  const runReflect = useCallback(() => {
    setReflect((m) => ({ ...m, [reflectKey]: { status: 'loading' } }));
    study({ kind: 'reflect' })
      .then((data) => setReflect((m) => ({ ...m, [reflectKey]: { status: 'ready', data } })))
      .catch((e) => setReflect((m) => ({ ...m, [reflectKey]: { status: 'error', message: e.message } })));
  }, [reflectKey, study]);
  useEffect(() => {
    if (joyVisible && tab === 'reflect' && text.status === 'ready' && !reflect[reflectKey]) runReflect();
  }, [joyVisible, tab, text.status, reflect, reflectKey, runReflect]);

  useEffect(() => {
    if (!joyVisible || tab !== 'explain' || !sel.length || verseHelp[verseKey]) return undefined;
    const nums = [...sel];
    const t = setTimeout(() => {
      setVerseHelp((m) => ({ ...m, [verseKey]: { status: 'loading' } }));
      study({ kind: 'verse', verses: nums })
        .then((data) => setVerseHelp((m) => ({ ...m, [verseKey]: { status: 'ready', text: data.explanation } })))
        .catch((e) => setVerseHelp((m) => ({ ...m, [verseKey]: { status: 'error', text: e.message } })));
    }, 450);
    return () => clearTimeout(t);
  }, [joyVisible, tab, sel, verseHelp, verseKey, study]);

  const chat = chats[chapterKey] || [];
  const pushChat = (entry) => setChats((m) => ({ ...m, [chapterKey]: [...(m[chapterKey] || []), entry] }));
  const settleChat = (entry) => setChats((m) => {
    const list = [...(m[chapterKey] || [])];
    if (list.length && list[list.length - 1].typing) list.pop();
    return { ...m, [chapterKey]: [...list, entry] };
  });
  const sendAsk = (question) => {
    const qText = String(question || '').trim();
    if (!qText) return;
    const history = chat.filter((m) => !m.typing && !m.list).slice(-6).map((m) => ({ role: m.me ? 'user' : 'assistant', content: m.text }));
    pushChat({ me: true, text: qText });
    pushChat({ typing: true });
    setAskText('');
    study({ kind: 'ask', question: qText, history })
      .then((d) => settleChat({ text: d.answer, verses: d.verses }))
      .catch((e) => settleChat({ text: e.message, error: true }));
  };
  const askTopic = (topic) => {
    openJoy('ask');
    pushChat({ me: true, text: `Verses about “${topic}”` });
    pushChat({ typing: true });
    study({ kind: 'topic', topic })
      .then((d) => settleChat({ text: d.title, list: d.refs, edition: d.edition }))
      .catch((e) => settleChat({ text: e.message, error: true }));
  };
  useEffect(() => {
    const el = msgsRef.current;
    if (el && el.lastElementChild) el.lastElementChild.scrollIntoView({ block: 'nearest' });
  }, [chat.length, tab]);

  function openJoy(nextTab) {
    if (nextTab) setTab(nextTab);
    if (wide) setJoyHidden(false); else setSheetOpen(true);
  }

  /* ---------- moving around ---------- */
  function flashVerse(n) {
    const el = document.getElementById(`br-v${n}`);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.remove('br-flash');
    void el.offsetWidth;
    el.classList.add('br-flash');
  }
  const go = (book, chapter, verse) => {
    setPicker(null);
    setSearchOpen(false);
    setQ('');
    if (book === place.book && chapter === place.chapter) {
      if (verse) flashVerse(verse);
      return;
    }
    pendingVerse.current = verse || null;
    setPlace({ book, chapter });
    if (!verse && typeof window !== 'undefined') window.scrollTo({ top: Math.max(0, (cqRef.current?.getBoundingClientRect().top || 0) + window.scrollY - 80), behavior: 'smooth' });
  };
  const { prev, next } = neighbourChapters(place.book, place.chapter);
  const chooseVersion = (id) => {
    setVersion(id);
    setMenu(null);
    try { localStorage.setItem(VERSION_KEY, id); } catch { /* private window */ }
    if (LANG_OF_VERSION[id]) setLang(LANG_OF_VERSION[id]);
  };

  /* ---------- verses: select, highlight, note, bookmark ---------- */
  const toggleVerse = (n) => { setSel((s) => (s.includes(n) ? s.filter((x) => x !== n) : [...s, n])); setNoteOpen(false); };
  const selLabel = rangeLabel(place.book, place.chapter, sel);
  const selText = [...sel].sort((a, b) => a - b).map((n) => byNum.get(n)).filter(Boolean).join(' ');

  const saveMark = async (patch, done) => {
    const nums = [...sel];
    if (!nums.length) return;
    const before = me;
    setMe((m) => {
      const map = new Map((m.marks || []).map((x) => [x.verse, x]));
      nums.forEach((n) => {
        const cur = { verse: n, color: null, note: '', bookmarked: false, ...(map.get(n) || {}), ...patch };
        if (!cur.color && !cur.note && !cur.bookmarked) map.delete(n); else map.set(n, cur);
      });
      return { ...m, marks: [...map.values()] };
    });
    try {
      const res = await fetch('/api/bible/me', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actorId: userId, action: 'mark', book: place.book, chapter: place.chapter, verses: nums, ...patch }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.message || 'Could not save that.');
      if (!data.ready) { say('Saved on this screen only for now: an admin still needs to finish setting up the Bible Reader.', 'warning'); return; }
      setMe(data);
      if (done) say(done, 'success');
    } catch (e) {
      setMe(before);
      say(e.message || 'Could not save that.', 'danger');
    }
  };
  const allBookmarked = sel.length > 0 && sel.every((n) => marks.get(n)?.bookmarked);
  const sameColor = sel.length > 0 && sel.every((n) => marks.get(n)?.color && marks.get(n).color === marks.get(sel[0])?.color) ? marks.get(sel[0]).color : null;

  const copySel = async () => {
    const out = `“${selText}” ${selLabel} (${v.label})`;
    try { await navigator.clipboard.writeText(out); say('Copied with the reference.', 'success'); } catch { say('Copy is not available in this browser.', 'warning'); }
  };

  const toggleRead = async () => {
    try {
      const res = await fetch('/api/bible/me', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actorId: userId, action: 'read', book: place.book, chapter: place.chapter, done: !me.read }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.message);
      if (!data.ready) { say('Reading progress will be saved once an admin finishes setting up the Bible Reader.', 'warning'); return; }
      setMe(data);
      if (data.read) say(data.streak > 1 ? `Marked as read. ${data.streak}-day streak!` : 'Marked as read. Your streak has started!', 'success');
    } catch (e) { say(e.message || 'Could not save that.', 'danger'); }
  };

  const listen = () => {
    const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
    if (!synth) { say('Read-aloud is not available in this browser.', 'warning'); return; }
    if (speaking) { synth.cancel(); setSpeaking(false); return; }
    const u = new SpeechSynthesisUtterance(verses.map((x) => x.t).join(' '));
    u.lang = version === 'TAGALOG' ? 'fil-PH' : 'en-US';
    u.rate = 0.95;
    u.onend = () => setSpeaking(false);
    u.onerror = () => setSpeaking(false);
    synth.speak(u);
    setSpeaking(true);
  };
  useEffect(() => () => { if (typeof window !== 'undefined' && window.speechSynthesis) window.speechSynthesis.cancel(); }, []);

  /* ---------- settings ---------- */
  const setPref = (k, val) => setPrefs((p) => { const nextPrefs = { ...p, [k]: val }; writeJson(PREFS_KEY, nextPrefs); return nextPrefs; });

  /* ---------- closing things ---------- */
  useEffect(() => {
    const away = (e) => {
      if (toolsRef.current && !toolsRef.current.contains(e.target)) { setMenu(null); setSearchOpen(false); }
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        if (picker) { setPicker(null); return; }
        if (share) { setShare(false); return; }
        if (menu || searchOpen) { setMenu(null); setSearchOpen(false); return; }
        if (sheetOpen) { setSheetOpen(false); return; }
        if (sel.length) setSel([]);
        return;
      }
      if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const el = searchRef.current;
        const t = e.target;
        if (!el || el.offsetParent === null || (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)))) return;
        e.preventDefault();
        el.focus();
      }
    };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', onKey); };
  }, [picker, share, menu, searchOpen, sheetOpen, sel.length]);

  /* ---------- search ---------- */
  const ref = parseReference(q);
  const qMatches = useMemo(() => {
    const t = q.trim();
    if (t.length < 3 || parseReference(t)) return [];
    const re = new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    return verses.filter((x) => re.test(x.t)).slice(0, 5);
  }, [q, verses]);
  const runSearch = () => {
    if (ref) go(ref.book, ref.chapter, ref.verse);
    else if (q.trim().length >= 2) { askTopic(q.trim()); setQ(''); setSearchOpen(false); }
  };
  const highlightIn = (t) => {
    const needle = q.trim();
    if (!needle) return t;
    const i = t.toLowerCase().indexOf(needle.toLowerCase());
    if (i < 0) return t;
    return <>{t.slice(0, i)}<mark>{t.slice(i, i + needle.length)}</mark>{t.slice(i + needle.length)}</>;
  };

  /* ---------- pieces ---------- */
  const words = verses.reduce((n, x) => n + x.t.split(/\s+/).length, 0);
  const mins = Math.max(1, Math.round(words / 200));
  const poetic = POETRY.has(place.book);
  const pageClass = prefs.page === 'auto' ? '' : ` page-${prefs.page}`;
  const verseCount = verses.length ? verses[verses.length - 1].v : 0;
  const readCount = (me.readChapters || []).length;

  const renderVerse = (x) => {
    const m = marks.get(x.v);
    const picked = sel.includes(x.v);
    return (
      <Fragment key={x.v}>
        <span
          id={`br-v${x.v}`}
          className={`br-v${m?.color ? ` h-${m.color}` : ''}`}
          role="button"
          tabIndex={0}
          aria-pressed={picked}
          aria-label={`Verse ${x.v}${m?.color ? `, highlighted ${COLOR_NAMES[m.color].toLowerCase()}` : ''}${m?.note ? ', has a note' : ''}${m?.bookmarked ? ', bookmarked' : ''}`}
          onClick={() => toggleVerse(x.v)}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleVerse(x.v); } }}
        >
          <sup className="br-vn">{x.v}</sup>{x.t}
          {m?.note && <span className="br-mk" title={m.note}><Icon d={P.pen} size={13} sw={2.2} /></span>}
          {m?.bookmarked && <span className="br-mk" title="Bookmarked"><Icon d={P.mark} size={13} sw={2.2} /></span>}
        </span>{' '}
      </Fragment>
    );
  };

  const joyBody = () => {
    if (text.status !== 'ready') {
      return <div className="br-card"><h4><Icon d={P.spark} size={16} />Joy is ready when the chapter is</h4><p>Once {chapterLabel(place.book, place.chapter)} has loaded, Joy can explain it, answer your questions and help you reflect.</p></div>;
    }
    if (tab === 'explain') {
      const ex = explain[explainKey];
      const vh = verseHelp[verseKey];
      return (
        <>
          {sel.length > 0 && (
            <div className="br-card focus">
              <h4><Icon d={P.spark} size={16} />{selLabel}</h4>
              <q>{selText.length > 320 ? `${selText.slice(0, 320)}…` : selText}</q>
              {!vh || vh.status === 'loading' ? <div className="br-skel"><i /><i /></div> : <p>{vh.text}</p>}
            </div>
          )}
          <div className="br-ctl">
            <div className="br-seg" role="group" aria-label="How deep">
              {[['simple', 'Simple'], ['standard', 'Standard'], ['deep', 'Deep']].map(([k, l]) => (
                <button key={k} type="button" aria-pressed={level === k} onClick={() => setLevel(k)}>{l}</button>
              ))}
            </div>
            <div className="br-lang" role="group" aria-label="Language">
              {[['en', 'EN'], ['tl', 'Tagalog'], ['ceb', 'Cebuano']].map(([k, l]) => (
                <button key={k} type="button" aria-pressed={lang === k} onClick={() => setLang(k)}>{l}</button>
              ))}
            </div>
          </div>
          {!ex || ex.status === 'loading' ? (
            <div className="br-card"><h4>In a nutshell</h4><div className="br-skel"><i /><i /><i /><i /></div></div>
          ) : ex.status === 'error' ? (
            <div className="br-card"><h4>Joy couldn’t explain this just now</h4><p>{ex.message}</p><button type="button" className="br-btn br-sm" onClick={runExplain}>Try again</button></div>
          ) : (
            <>
              <div className="br-card"><h4>In a nutshell</h4><p>{ex.data.summary}</p></div>
              {ex.data.points?.length > 0 && (
                <div className="br-card"><h4>Key points</h4>
                  <ul className="br-kp">{ex.data.points.map((p) => (
                    <li key={`${p.from}-${p.text}`}><button type="button" className="br-ref" onClick={() => { setSheetOpen(false); flashVerse(p.from); }}>v{p.from === p.to ? p.from : `${p.from}–${p.to}`}</button><span>{p.text}</span></li>
                  ))}</ul>
                </div>
              )}
              {ex.data.facts?.length > 0 && (
                <div className="br-card"><h4>Background</h4>
                  <dl className="br-facts">{ex.data.facts.map((f) => <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}</dl>
                </div>
              )}
              {ex.data.words?.length > 0 && (
                <div className="br-card"><h4>Word study</h4>
                  <div className="br-words">{ex.data.words.map((w) => (
                    <div key={w.word} className="br-word">
                      <b>“{w.word}” {w.verse && <button type="button" className="br-ref" onClick={() => { setSheetOpen(false); flashVerse(w.verse); }}>v{w.verse}</button>}</b>
                      {w.original && <i>{w.original}</i>}
                      <span>{w.meaning}</span>
                    </div>
                  ))}</div>
                </div>
              )}
              {ex.data.xrefs?.length > 0 && (
                <div className="br-card"><h4>Cross-references</h4>
                  <div className="br-xr">{ex.data.xrefs.map((x) => (
                    <button key={x.ref} type="button" aria-expanded={!!openX[`${explainKey}|${x.ref}`]} onClick={() => setOpenX((o) => ({ ...o, [`${explainKey}|${x.ref}`]: !o[`${explainKey}|${x.ref}`] }))}>{x.ref}</button>
                  ))}</div>
                  {ex.data.xrefs.filter((x) => openX[`${explainKey}|${x.ref}`]).map((x) => {
                    const r = parseReference(x.ref);
                    return (
                      <div key={x.ref} className="br-xq">
                        <b>{x.ref}</b>“{x.text}”
                        {x.why && <small>{x.why}</small>}
                        {r && <button type="button" className="br-txt" onClick={() => go(r.book, r.chapter, r.verse)}>Open {chapterLabel(r.book, r.chapter)}</button>}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
          {sermon && (
            <div className="br-card"><h4>From our sermons</h4>
              <div className="br-sermon">
                <span className="br-th"><Icon d={P.video} size={22} /></span>
                <div><b>{sermon.title}</b><span>{[sermon.preacher, sermon.preachedOn && new Date(`${sermon.preachedOn}T00:00:00`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })].filter(Boolean).join(' · ')}</span></div>
                <button type="button" className="br-btn br-sm" onClick={() => onGo('sermons')}>Watch</button>
              </div>
            </div>
          )}
        </>
      );
    }
    if (tab === 'ask') {
      return (
        <>
          {chat.length === 0 && <div className="br-card"><h4><Icon d={P.spark} size={16} />Ask anything about {chapterLabel(place.book, place.chapter)}</h4><p>Joy answers from this chapter and points you to the verses. Try one of these:</p></div>}
          <div className="br-msgs" ref={msgsRef}>
            {chat.map((m, i) => (m.me ? <div key={i} className="br-msg me">{m.text}</div>
              : m.typing ? <div key={i} className="br-msg joy"><span className="br-typing" aria-label="Joy is typing"><i /><i /><i /></span></div>
                : (
                  <div key={i} className={`br-msg joy${m.error ? ' err' : ''}`}>
                    {m.text}
                    {m.verses?.length > 0 && <div className="br-refs">{m.verses.map((n) => <button key={n} type="button" className="br-ref" onClick={() => { setSheetOpen(false); flashVerse(n); }}>{chapterLabel(place.book, place.chapter)}:{n}</button>)}</div>}
                    {m.list?.length > 0 && (
                      <div className="br-list">{m.list.map((r) => {
                        const pr = parseReference(r.ref);
                        return (
                          <div key={r.ref}>
                            <button type="button" className="br-ref" onClick={() => pr && go(pr.book, pr.chapter, pr.verse)}>{r.ref}</button>
                            <span>“{r.text}”</span>
                            {r.why && <small>{r.why}</small>}
                          </div>
                        );
                      })}<small className="br-ed">{m.edition}</small></div>
                    )}
                  </div>
                )))}
          </div>
          <div className="br-sugg">
            {ASK_STARTERS.filter((s) => !chat.some((m) => m.me && m.text === s)).map((s) => <button key={s} type="button" onClick={() => sendAsk(s)}>{s}</button>)}
          </div>
        </>
      );
    }
    const rf = reflect[reflectKey];
    if (!rf || rf.status === 'loading') return <><div className="br-card"><h4>Think about it</h4><div className="br-skel"><i /><i /></div></div><div className="br-card"><h4>Pray</h4><div className="br-skel"><i /><i /></div></div></>;
    if (rf.status === 'error') return <div className="br-card"><h4>Joy couldn’t prepare this just now</h4><p>{rf.message}</p><button type="button" className="br-btn br-sm" onClick={runReflect}>Try again</button></div>;
    const d = rf.data;
    const game = blanksFor(d.memo?.text);
    const filled = quiz[reflectKey] || [];
    const pool = game ? [...game.answers].sort((a, b) => a.localeCompare(b)) : [];
    const solved = game && filled.length === game.answers.length;
    const right = solved && filled.every((w, i) => w === game.answers[i]);
    return (
      <>
        {d.think && <div className="br-card"><h4>Think about it</h4><p>{d.think}</p></div>}
        {d.live && <div className="br-card"><h4>Live it out</h4><p>{d.live}</p></div>}
        {d.pray && (
          <div className="br-card"><h4>Pray</h4><p className="br-prayer">{d.pray}</p>
            <div className="br-row">
              <button type="button" className="br-btn br-sm" onClick={async () => { try { await navigator.clipboard.writeText(d.pray); say('Prayer copied.', 'success'); } catch { say('Copy is not available in this browser.', 'warning'); } }}><Icon d={P.copy} size={16} />Copy prayer</button>
              {canOpen('community-hub') && <button type="button" className="br-btn br-sm" onClick={() => onShareToHub(`${d.pray}\n\n(${chapterLabel(place.book, place.chapter)})`)}>Share to Community Hub</button>}
            </div>
          </div>
        )}
        {game && (
          <div className="br-card"><h4>Memorise {d.memo.ref}</h4>
            <p className="br-quiz">{game.parts.map((part, i) => (
              <Fragment key={i}>{part}{i < game.answers.length && <span className="br-blank">{filled[i] || ' '}</span>}</Fragment>
            ))}</p>
            {solved
              ? <p className={right ? 'br-ok' : 'br-no'}>{right ? 'Well done! Say it once more without looking.' : 'Not quite. Try again.'}</p>
              : <div className="br-bank">{pool.map((w, i) => <button key={`${w}-${i}`} type="button" disabled={filled.filter((x) => x === w).length >= pool.filter((x) => x === w).length} onClick={() => setQuiz((m) => ({ ...m, [reflectKey]: [...(m[reflectKey] || []), w] }))}>{w}</button>)}</div>}
            {filled.length > 0 && <button type="button" className="br-btn br-sm" onClick={() => setQuiz((m) => ({ ...m, [reflectKey]: [] }))}>Start again</button>}
          </div>
        )}
        {d.group?.length > 0 && (
          <details className="br-card br-grp"><summary><Icon d={P.group} size={18} />For small groups</summary><ol>{d.group.map((g) => <li key={g}>{g}</li>)}</ol></details>
        )}
      </>
    );
  };

  const joyPanel = (
    <aside className={`br-joy${wide ? '' : ' sheet'}${!wide && sheetOpen ? ' open' : ''}`} aria-label="Study with Joy">
      <div className="br-jh">
        <img src="/assets/Joy_Mascot_still.webp" alt="" />
        <div><b>Study with Joy</b><span>Looking at {sel.length ? selLabel : chapterLabel(place.book, place.chapter)}</span></div>
        {!wide && <button type="button" className="br-icon" aria-label="Close Joy" onClick={() => setSheetOpen(false)}><Icon d={P.x} /></button>}
      </div>
      <div className="br-seg br-jtabs" role="group" aria-label="Joy">
        {[['explain', 'Explain'], ['ask', 'Ask'], ['reflect', 'Reflect']].map(([k, l]) => (
          <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>
      <div className="br-jb">{joyBody()}</div>
      {tab === 'ask' && text.status === 'ready' && (
        <form className="br-ask" onSubmit={(e) => { e.preventDefault(); sendAsk(askText); }}>
          <label htmlFor="br-askq" className="br-sr">Ask Joy</label>
          <textarea id="br-askq" rows={1} value={askText} onChange={(e) => setAskText(e.target.value)} placeholder={`Ask Joy about ${chapterLabel(place.book, place.chapter)}`}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendAsk(askText); } }} />
          <button type="submit" className="br-btn p br-send" aria-label="Send"><Icon d={P.send} /></button>
        </form>
      )}
      <p className="br-jnote">
        Joy is an AI helper and can make mistakes. Check what she says against the Bible
        {canOpen('messages') ? <>, and for deeper questions <button type="button" className="br-link" onClick={() => onGo('messages')}>talk to a pastor</button>.</> : ', and talk to a pastor about deeper questions.'}
      </p>
    </aside>
  );

  return (
    <div className={`br ${serif.variable}`}>
      <div className="br-cq" ref={cqRef}>
        <header className="br-head">
          <div><h1>Bible Reader</h1><p>Read, study and pray through Scripture, with Joy beside you.</p></div>
        </header>

        <div className="br-tools" ref={toolsRef}>
          <button type="button" className="br-pbtn" aria-haspopup="dialog" onClick={() => setPicker({ test: BIBLE_BOOKS.findIndex(([b]) => b === place.book) < OLD_TESTAMENT_COUNT ? 'ot' : 'nt', book: null, q: '' })}
            aria-label={`Choose a passage. Now reading ${chapterLabel(place.book, place.chapter)}`}>
            <Icon d={P.book} /><span>{chapterLabel(place.book, place.chapter)}</span><Icon d={P.down} size={16} sw={2.2} />
          </button>
          <div className="br-dd">
            <button type="button" className="br-ddb" aria-haspopup="listbox" aria-expanded={menu === 'trans'} aria-label={`Translation: ${v.name}`} onClick={() => setMenu(menu === 'trans' ? null : 'trans')}>
              {v.label}<Icon d={P.down} size={16} sw={2.2} />
            </button>
            {menu === 'trans' && (
              <div className="br-ddm" role="listbox">
                <small className="br-ddh">Exact text</small>
                {BIBLE_VERSIONS.filter((x) => x.source === 'api').map((x) => (
                  <button key={x.id} type="button" className="br-ddo" role="option" aria-selected={x.id === version} onClick={() => chooseVersion(x.id)}><b>{x.label}</b><span>{x.name}</span></button>
                ))}
                <small className="br-ddh">Written by Joy’s AI, may not be exact</small>
                {BIBLE_VERSIONS.filter((x) => x.source === 'ai').map((x) => (
                  <button key={x.id} type="button" className="br-ddo" role="option" aria-selected={x.id === version} onClick={() => chooseVersion(x.id)}><b>{x.label}</b><span>{x.name}</span></button>
                ))}
              </div>
            )}
          </div>
          <span className="br-vr" />
          <div className="br-sbox" role="search">
            <Icon d={P.search} size={19} />
            <label htmlFor="br-q" className="br-sr">Go to a verse or search</label>
            <input
              ref={searchRef}
              id="br-q"
              type="search"
              name="bible-search"
              autoComplete="off"
              data-lpignore="true"
              data-form-type="other"
              value={q}
              placeholder="Go to John 3:16, or search “love”"
              onChange={(e) => { setQ(e.target.value); setSearchOpen(true); }}
              onFocus={() => setSearchOpen(true)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); runSearch(); } }}
            />
            {searchOpen && q.trim() && (
              <div className="br-sres">
                {ref && (
                  <button type="button" onClick={() => go(ref.book, ref.chapter, ref.verse)}>
                    <b>Go to {chapterLabel(ref.book, ref.chapter)}{ref.verse ? `:${ref.verse}` : ''}</b>
                    <span>{ref.book === place.book && ref.chapter === place.chapter && ref.verse && byNum.get(ref.verse) ? byNum.get(ref.verse) : 'Open this chapter'}</span>
                  </button>
                )}
                {!ref && qMatches.map((x) => (
                  <button key={x.v} type="button" onClick={() => go(place.book, place.chapter, x.v)}>
                    <b>{chapterLabel(place.book, place.chapter)}:{x.v}</b><span>{highlightIn(x.t)}</span>
                  </button>
                ))}
                {!ref && q.trim().length >= 2 && (
                  <button type="button" className="joyrow" onClick={() => { askTopic(q.trim()); setQ(''); setSearchOpen(false); }}>
                    <b><Icon d={P.spark} size={16} /> Ask Joy for verses about “{q.trim()}”</b>
                    <span>Finds verses by topic or feeling across the whole Bible</span>
                  </button>
                )}
                {!ref && q.trim().length < 2 && <button type="button" disabled><span>Type a reference like “John 3:16”, or a word like “love”</span></button>}
              </div>
            )}
          </div>
          <span className="br-navd">
            <button type="button" className="br-icon" aria-label={prev ? `Previous: ${chapterLabel(prev.book, prev.chapter)}` : 'Previous chapter'} disabled={!prev} onClick={() => prev && go(prev.book, prev.chapter)}><Icon d={P.left} sw={2.2} /></button>
            <button type="button" className="br-icon" aria-label={next ? `Next: ${chapterLabel(next.book, next.chapter)}` : 'Next chapter'} disabled={!next} onClick={() => next && go(next.book, next.chapter)}><Icon d={P.right} sw={2.2} /></button>
          </span>
          <div className="br-dd">
            <button type="button" className="br-icon aa" aria-label="Reading settings" aria-expanded={menu === 'aa'} onClick={() => setMenu(menu === 'aa' ? null : 'aa')}>Aa</button>
            {menu === 'aa' && (
              <div className="br-pop">
                <div><label htmlFor="br-fs">Text size</label>
                  <div className="br-range"><span style={{ fontSize: 14 }}>A</span><input id="br-fs" type="range" min="15" max="26" step="1" value={prefs.fs} onChange={(e) => setPref('fs', Number(e.target.value))} /><span style={{ fontSize: 22 }}>A</span></div>
                </div>
                {[['font', 'Font', [['serif', 'Book'], ['sans', 'Clean']]], ['sp', 'Line spacing', [['tight', 'Compact'], ['normal', 'Comfy'], ['airy', 'Airy']]], ['page', 'Page', [['auto', 'Auto'], ['light', 'Light'], ['sepia', 'Sepia'], ['dark', 'Dark']]]].map(([k, l, opts]) => (
                  <div key={k}><span className="br-lbl">{l}</span>
                    <div className="br-seg" role="group" aria-label={l}>{opts.map(([val, txt]) => <button key={val} type="button" aria-pressed={prefs[k] === val} onClick={() => setPref(k, val)}>{txt}</button>)}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
          {wide && (
            <button type="button" className="br-joyt" aria-pressed={!joyHidden} onClick={() => setJoyHidden((h) => !h)}>
              <img src="/assets/Joy_Mascot_still.webp" alt="" />Study with Joy
            </button>
          )}
        </div>

        {me.ready && (
          <div className="br-plan">
            <div className="br-pt">
              <b>{place.book}: {readCount} of {count} {count === 1 ? 'chapter' : 'chapters'} read</b>
              <div className="br-bar" role="progressbar" aria-valuemin={0} aria-valuemax={count} aria-valuenow={readCount}><i style={{ width: `${(readCount / count) * 100}%` }} /></div>
              <span>{me.readToday ? 'You read today. Well done!' : 'Read a chapter today to keep your streak going.'}</span>
            </div>
            <span className={`br-pill ${me.streak ? 'gold' : ''}`}>{me.streak ? `${me.streak}-day streak` : 'Start a streak today'}</span>
          </div>
        )}

        <div className={`br-grid${wide && !joyHidden ? ' two' : ''}`}>
          <article className={`br-reader${pageClass}${prefs.font === 'sans' ? ' sans' : ''}`} aria-live="polite"
            style={{ '--br-fs': `${prefs.fs}px`, '--br-lh': prefs.sp === 'tight' ? '1.6' : prefs.sp === 'airy' ? '2.1' : '1.85' }}>
            <div className="br-rin">
              <div className="br-chtop">
                <div><small>{longBookName(place.book)}</small><h2>{chapterLabel(place.book, place.chapter)}</h2>
                  <div className="br-m">{v.name}{verseCount ? ` · ${verseCount} verses · about ${mins} min read` : ''}</div></div>
                {text.status === 'ready' && (
                  <button type="button" className="br-listen" aria-pressed={speaking} onClick={listen}><Icon d={speaking ? P.stop : P.play} size={16} /><span>{speaking ? 'Stop' : 'Listen'}</span></button>
                )}
              </div>

              {text.status === 'ready' && !text.exact && (
                <div className="br-notice">
                  <Icon d={P.warn} size={18} />
                  <p>This {v.label} text is written out by Joy’s AI and may not match the printed Bible word for word. For exact wording, read it in KJV, BSB, WEB or Tagalog.</p>
                  <button type="button" className="br-btn br-sm" onClick={() => chooseVersion('BSB')}>Switch to BSB</button>
                </div>
              )}

              {text.status === 'loading' && <div className="br-skel big" aria-label="Loading the chapter"><i /><i /><i /><i /><i /><i /><i /></div>}
              {text.status === 'error' && (
                <div className="br-empty">
                  <h2>Couldn’t open {chapterLabel(place.book, place.chapter)}</h2>
                  <p>{text.message}</p>
                  <div><button type="button" className="br-btn p" onClick={() => setTick((t) => t + 1)}>Try again</button>{v.source === 'ai' && <button type="button" className="br-btn" onClick={() => chooseVersion('BSB')}>Read in BSB</button>}</div>
                </div>
              )}
              {text.status === 'ready' && (
                <div className={`br-text${poetic ? ' poetic' : ''}`}>
                  {paragraphs(verses, poetic).map((para, i) => (
                    <p key={para[0].v}>
                      {i === 0 && <span className="br-drop" aria-hidden="true">{place.chapter}</span>}
                      {para.map(renderVerse)}
                    </p>
                  ))}
                </div>
              )}

              {text.status === 'ready' && (
                <div className="br-end">
                  <button type="button" className="br-done" aria-pressed={!!me.read} onClick={toggleRead}>
                    {me.read ? <><Icon d={P.check} />Marked as read</> : 'Mark as read'}
                  </button>
                  <div className="br-pn">
                    <button type="button" disabled={!prev} onClick={() => prev && go(prev.book, prev.chapter)}><small>Previous</small><b>{prev ? chapterLabel(prev.book, prev.chapter) : '—'}</b></button>
                    <button type="button" disabled={!next} onClick={() => next && go(next.book, next.chapter)}><small>Next</small><b>{next ? chapterLabel(next.book, next.chapter) : '—'}</b></button>
                  </div>
                  <p className="br-src">{text.exact ? `${v.name}, public domain.` : `${v.name}, written out by AI. Not an official text.`}</p>
                </div>
              )}
            </div>
          </article>
          {wide && !joyHidden && joyPanel}
        </div>
      </div>

      {!wide && joyPanel}
      {!wide && sheetOpen && <div className="br-scrim" onClick={() => setSheetOpen(false)} aria-hidden="true" />}
      {!wide && !sheetOpen && !sel.length && (
        <button type="button" className="br-fab" onClick={() => openJoy()}><img src="/assets/Joy_Mascot_still.webp" alt="" />Study with Joy</button>
      )}

      {sel.length > 0 && (
        <div className="br-vbar" role="toolbar" aria-label={`Actions for ${selLabel}`}>
          <span className="br-vl">{selLabel}</span>
          <div className="br-sw" role="group" aria-label="Highlight">
            {HIGHLIGHT_COLORS.map((c) => (
              <button key={c} type="button" className={c} aria-pressed={sameColor === c} aria-label={`Highlight ${COLOR_NAMES[c].toLowerCase()}`} onClick={() => saveMark({ color: c })} />
            ))}
            <button type="button" className="x" aria-label="Remove highlight" onClick={() => saveMark({ color: null })}><Icon d={P.x} size={14} sw={2.4} /></button>
          </div>
          <span className="br-sp" />
          <button type="button" className="br-icon" aria-label="Copy" title="Copy" onClick={copySel}><Icon d={P.copy} /></button>
          <button type="button" className="br-icon" aria-label="Bookmark" title="Bookmark" aria-pressed={allBookmarked} onClick={() => saveMark({ bookmarked: !allBookmarked }, allBookmarked ? 'Bookmark removed.' : 'Bookmarked.')}><Icon d={P.mark} /></button>
          <button type="button" className="br-icon" aria-label="Note" title="Note" aria-pressed={noteOpen} onClick={() => { setNoteText(marks.get([...sel].sort((a, b) => a - b)[0])?.note || ''); setNoteOpen((o) => !o); }}><Icon d={P.note} /></button>
          <button type="button" className="br-icon" aria-label="Share" title="Share" onClick={() => setShare(true)}><Icon d={P.share} /></button>
          <button type="button" className="br-btn p br-sm" onClick={() => openJoy('explain')}><Icon d={P.spark} size={16} />Ask Joy</button>
          <button type="button" className="br-icon" aria-label="Clear selection" onClick={() => { setSel([]); setNoteOpen(false); }}><Icon d={P.x} /></button>
          {noteOpen && (
            <form className="br-note" onSubmit={(e) => { e.preventDefault(); saveMark({ note: noteText.trim() || null }, noteText.trim() ? 'Note saved.' : 'Note removed.'); setNoteOpen(false); }}>
              <label htmlFor="br-nt" className="br-sr">Note for {selLabel}</label>
              <textarea id="br-nt" maxLength={NOTE_MAX} value={noteText} onChange={(e) => setNoteText(e.target.value)} placeholder={`Write a note for ${selLabel}`} autoFocus />
              <button type="submit" className="br-btn p br-sm">Save</button>
            </form>
          )}
        </div>
      )}

      {picker && (
        <div className="br-dlg" role="dialog" aria-modal="true" aria-labelledby="br-pk-t" onMouseDown={(e) => { if (e.target === e.currentTarget) setPicker(null); }}>
          <div className="br-sheet">
            <div className="br-shh"><b id="br-pk-t">Choose a passage</b><button type="button" className="br-icon" aria-label="Close" onClick={() => setPicker(null)}><Icon d={P.x} /></button></div>
            <div className="br-sbody">
              {picker.book ? (() => {
                const [b, n] = BIBLE_BOOKS.find(([x]) => x === picker.book);
                const readHere = b === place.book ? new Set(me.readChapters || []) : new Set();
                return (
                  <>
                    <button type="button" className="br-btn br-sm" style={{ alignSelf: 'flex-start' }} onClick={() => setPicker({ ...picker, book: null })}><Icon d={P.left} />All books</button>
                    <b className="br-pkb">{b}</b>
                    <div className="br-chs">{Array.from({ length: n }, (_, i) => i + 1).map((c) => (
                      <button key={c} type="button" className={`${b === place.book && c === place.chapter ? 'here' : ''}${readHere.has(c) ? ' read' : ''}`} aria-label={`${chapterLabel(b, c)}${readHere.has(c) ? ', read' : ''}`} onClick={() => go(b, c)}>{c}</button>
                    ))}</div>
                  </>
                );
              })() : (
                <>
                  {recent.length > 0 && (
                    <div className="br-recent"><span>Recent</span>{recent.map((k) => {
                      const i = k.lastIndexOf(' ');
                      const b = k.slice(0, i); const c = Number(k.slice(i + 1));
                      return <button key={k} type="button" className="br-ref" onClick={() => go(b, c)}>{chapterLabel(b, c)}</button>;
                    })}</div>
                  )}
                  <div className="br-pkrow">
                    <div className="br-sbox boxed">
                      <Icon d={P.search} size={18} />
                      <label htmlFor="br-pkq" className="br-sr">Find a book</label>
                      <input id="br-pkq" type="search" autoComplete="off" placeholder="Find a book" value={picker.q} onChange={(e) => setPicker({ ...picker, q: e.target.value })} autoFocus />
                    </div>
                    {!picker.q && (
                      <div className="br-seg" role="group" aria-label="Testament">
                        {[['ot', 'Old Testament'], ['nt', 'New Testament']].map(([k, l]) => <button key={k} type="button" aria-pressed={picker.test === k} onClick={() => setPicker({ ...picker, test: k })}>{l}</button>)}
                      </div>
                    )}
                  </div>
                  <div className="br-books">
                    {BIBLE_BOOKS.map(([b, n], i) => ({ b, n, t: i < OLD_TESTAMENT_COUNT ? 'ot' : 'nt' }))
                      .filter((x) => (picker.q ? x.b.toLowerCase().includes(picker.q.trim().toLowerCase()) : x.t === picker.test))
                      .map((x) => <button key={x.b} type="button" className={x.b === place.book ? 'here' : ''} onClick={() => setPicker({ ...picker, book: x.b })}>{x.b}<small>{x.n}</small></button>)}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {share && sel.length > 0 && (
        <div className="br-dlg" role="dialog" aria-modal="true" aria-labelledby="br-sh-t" onMouseDown={(e) => { if (e.target === e.currentTarget) setShare(false); }}>
          <div className="br-sheet narrow">
            <div className="br-shh"><b id="br-sh-t">Share {selLabel}</b><button type="button" className="br-icon" aria-label="Close" onClick={() => setShare(false)}><Icon d={P.x} /></button></div>
            <div className="br-sbody">
              <div className={`br-vcard ${serif.variable}`}><q>“{selText.length > 420 ? `${selText.slice(0, 420)}…` : selText}”</q><div className="br-vf"><img src="/assets/LOGO.png" alt="" />{selLabel} · {v.label}</div></div>
              <div className="br-row">
                {canOpen('community-hub') && <button type="button" className="br-btn p" onClick={() => { setShare(false); onShareToHub(`“${selText}”\n— ${selLabel} (${v.label})`); }}>Share to Community Hub</button>}
                <button type="button" className="br-btn" onClick={async () => {
                  try { await onSetLifeVerse(rangeLabel(place.book, place.chapter, sel)); setShare(false); say(`${selLabel} is now your life verse.`, 'success'); } catch (e) { say(e.message || 'Could not save your life verse.', 'danger'); }
                }}>Set as my life verse</button>
                <button type="button" className="br-btn" onClick={copySel}><Icon d={P.copy} size={16} />Copy text</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
