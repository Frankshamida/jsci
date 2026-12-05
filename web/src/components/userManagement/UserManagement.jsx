'use client';

// Dashboard > People > User Management (Admin, Super Admin).
// Built from the design canvas 3m8hDHNker2kAJCeYp2nXg: status counts that are
// the filters, Joy pointing at what needs you, a list of 10 a page, one side
// panel per person, and role changes in three steps.
//
// Speed: this page keeps its own state, so typing in the search never
// re-renders the rest of the dashboard. Each account is worked out once per
// load (umModel.indexPeople); filtering is a pass over that index, the search
// waits 200 ms after the last key, and only the 10 rows on the page are drawn.
//
// Safety: verify / activate / deactivate wait 8 seconds with Undo before they
// are sent, and are sent at once if the page is closed. Anything typed in a
// panel or dialog asks before it is dropped. Every server message is shown
// next to what it is about.

import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ASSIGNABLE_ROLES, ROLES } from '@/lib/permissions';
import { RoleEmblem, PositionEmblem, positionTitle } from './emblems';
import { Icon } from './icons';
import {
  PAGE_SIZE, UNDO_MS, VIEWS, askJoy, closestName, countViews, downloadCsv, filterPeople, groupPositions, indexPeople,
  ministryLabel, plural,
} from './umModel';
import PersonPanel, { StatusPill } from './PersonPanel';
import CreatePanel from './CreatePanel';
import RoleChangeDialog, { nowText } from './RoleChangeDialog';
import './userManagement.css';

const API = '/api/admin/users';
const CARDS = [
  ['all', 'All accounts', 'users', 'gold'],
  ['req', 'Member requests', 'userPlus', 'info'],
  ['unv', 'Unverified', 'clock', 'warn'],
  ['ver', 'Verified', 'checkCircle', 'ok'],
  ['dea', 'Deactivated', 'ban', 'bad'],
];
const PATCH = {
  verify: { status: 'Verified' },
  activate: { is_active: true, status: 'Verified' },
  deactivate: { is_active: false, status: 'Deactivated' },
};

/** JSON from /api/admin/users as the signed-in person; throws the route's own message. */
async function call(actorId, url, { method = 'GET', body, keepalive = false } = {}) {
  let res;
  try {
    res = await fetch(url, {
      method,
      keepalive,
      cache: 'no-store',
      headers: { 'x-actor-id': String(actorId || ''), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    const e = new Error("Can't reach the server. Check the connection, then try again.");
    e.network = true;
    throw e;
  }
  const json = await res.json().catch(() => null);
  if (res.status === 401) {
    const e = new Error(json?.message || 'Your sign-in ran out. Sign in again, then try once more.');
    e.signedOut = true;
    throw e;
  }
  if (!res.ok || !json?.success) {
    const e = new Error(json?.message || `Something went wrong (${res.status}). Nothing was changed.`);
    e.status = res.status;
    throw e;
  }
  return json;
}

// A few at a time, so a bulk change of 40 accounts doesn't flood the server.
async function runPool(items, size, fn) {
  const queue = [...items];
  await Promise.all(Array.from({ length: Math.min(size, queue.length) }, async () => {
    while (queue.length) await fn(queue.shift());
  }));
}

const isTyping = (el) => !!el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));

/* ------------------------------ A row ------------------------------ */

const Row = memo(function Row({ p, idx, checked, open, dark, onToggle, onOpen }) {
  const up = idx >= 6 ? 'up' : '';
  const shown = p.positions.slice(0, 3);
  const more = p.positions.length - shown.length;
  const groups = p.positions.length ? groupPositions(p.positions) : [];
  return (
    <div role="row" className={`umx-row ${open ? 'open' : ''} ${checked ? 'sel' : ''} ${p.status === 'Deactivated' ? 'off' : ''}`}>
      <span role="cell" className="umx-c-check">
        <input type="checkbox" checked={checked} onChange={() => onToggle(p.id)} aria-label={`Select ${p.name}`} />
      </span>
      <span role="cell" className="umx-c-person">
        <span className="umx-avatar" aria-hidden="true">{p.photo ? <img src={p.photo} alt="" loading="lazy" decoding="async" /> : p.initials}</span>
        <span className="umx-person-text">
          <span className="umx-name-line">
            <button type="button" className="umx-name" data-row={idx} onClick={() => onOpen(p.id)}>{p.name}</button>
            {p.you && <span className="umx-tag you"><Icon name="lock" size={11} strokeWidth={2.4} />You</span>}
            {p.requested && <span className="umx-tag info">Request</span>}
          </span>
          <span className="umx-sub">{[p.mid, p.email].filter(Boolean).join(' · ')}</span>
        </span>
      </span>
      <span role="cell" className="umx-c-roles">
        <span className={`umx-hc-wrap ${up}`} tabIndex={0} aria-label={`Roles: ${p.roles.join(', ')}`}>
          <span className="umx-stack">
            <RoleEmblem role={p.main} size={30} dark={dark} />
            {p.extra.map((r) => <span key={r} className="umx-stack-extra"><RoleEmblem role={r} size={22} dark={dark} /></span>)}
          </span>
          <span className="umx-hc" role="tooltip">
            {p.roles.map((r, i) => (
              <span key={r} className="umx-hc-line"><RoleEmblem role={r} size={20} dark /><span><strong>{r}</strong> · {i === 0 ? 'main role' : 'added'}</span></span>
            ))}
          </span>
        </span>
      </span>
      <span role="cell" className="umx-c-min">
        {p.positions.length > 0 ? (
          <span className={`umx-hc-wrap ${up}`} tabIndex={0} aria-label={`Positions: ${p.positions.join(', ')}`}>
            <span className="umx-pos-row">
              {shown.map((pos) => <PositionEmblem key={pos} position={pos} size={26} dark={dark} />)}
              {more > 0 && <span className="umx-more">+{more}</span>}
            </span>
            <span className="umx-hc wide" role="tooltip">
              {groups.map((g) => (
                <span key={g.label} className="umx-hc-group">
                  <span className="umx-hc-title">{g.label}</span>
                  {g.items.map((pos) => <span key={pos} className="umx-hc-line"><PositionEmblem position={pos} size={20} dark /><span>{positionTitle(pos)}</span></span>)}
                </span>
              ))}
            </span>
          </span>
        ) : p.isMM ? (
          <span className="umx-warn-line small"><Icon name="alert" size={13} strokeWidth={2.2} />No position yet</span>
        ) : p.titles.length ? (
          <span className="umx-muted small">{p.titles.join(', ')}</span>
        ) : <span className="umx-muted" aria-label="None">—</span>}
        {p.isMM && p.positions.length > 0 && p.unfinished.length > 0 && <span className="umx-warn-line small"><Icon name="alert" size={13} strokeWidth={2.2} />{p.unfinished.join(', ')}: no position</span>}
      </span>
      <span role="cell" className="umx-c-status"><StatusPill status={p.status} /></span>
      <span role="cell" className="umx-c-seen">{p.lastSeen}</span>
      <span role="cell" className="umx-c-open">
        <button type="button" className="umx-icon-btn" onClick={() => onOpen(p.id)} aria-label={`Open ${p.name}`} tabIndex={-1}><Icon name="chevronRight" /></button>
      </span>
    </div>
  );
});

function SkeletonRows() {
  return Array.from({ length: 6 }, (_, i) => (
    <div key={i} role="row" className="umx-row skel" aria-hidden="true">
      <span className="umx-c-check"><span className="umx-skel sq" /></span>
      <span className="umx-c-person"><span className="umx-skel circle" /><span className="umx-person-text"><span className="umx-skel w60" /><span className="umx-skel w40" /></span></span>
      <span className="umx-c-roles"><span className="umx-skel circle sm" /></span>
      <span className="umx-c-min"><span className="umx-skel w50" /></span>
      <span className="umx-c-status"><span className="umx-skel pill" /></span>
      <span className="umx-c-seen"><span className="umx-skel w50" /></span>
      <span className="umx-c-open" />
    </div>
  ));
}

function pageList(page, pages) {
  const out = [];
  for (let i = 1; i <= pages; i += 1) {
    if (i === 1 || i === pages || Math.abs(i - page) <= 1) out.push(i);
    else if (out[out.length - 1] !== '…') out.push('…');
  }
  return out;
}

/* ------------------------------ The page ------------------------------ */

function UserManagement(props) {
  const { active, me, can, ministryNames, eventTypes, dark } = props;
  const onLoadedRef = useRef(props.onUsersLoaded);
  onLoadedRef.current = props.onUsersLoaded;
  // Editing your own account also updates the dashboard's signed-in copy.
  const onSelfRef = useRef(props.onSelfUpdated);
  onSelfRef.current = props.onSelfUpdated;
  const actorId = me.id;

  const [users, setUsers] = useState(null);
  const [load, setLoad] = useState({ state: 'idle', at: 0, error: '' });
  const [signedOut, setSignedOut] = useState(false);
  const [retryIn, setRetryIn] = useState(0);

  const [view, setView] = useState('all');
  const [qInput, setQInput] = useState('');
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const [ministry, setMinistry] = useState('');
  const [page, setPage] = useState(1);
  const [joy, setJoy] = useState(null);
  const [joyInput, setJoyInput] = useState('');
  const [sel, setSel] = useState({});

  const [aside, setAside] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [tab, setTab] = useState('overview');
  const [confirm, setConfirm] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [toast, setToast] = useState(null);

  const dirtyRef = useRef(false);
  const pendingRef = useRef(null);
  const mountedRef = useRef(true);
  const searchRef = useRef(null);
  const tableRef = useRef(null);
  const urlReadRef = useRef(false);

  /* ---------- loading ---------- */
  const fetchUsers = useCallback(async ({ quiet = false } = {}) => {
    if (!actorId) return;
    if (!quiet) setLoad((l) => ({ ...l, state: 'loading', error: '' }));
    try {
      const json = await call(actorId, API);
      if (!mountedRef.current) return;
      setUsers(json.data || []);
      setLoad({ state: 'ok', at: Date.now(), error: '' });
      setSignedOut(false);
      onLoadedRef.current?.(json.data || []);
    } catch (e) {
      if (!mountedRef.current) return;
      if (e.signedOut) setSignedOut(true);
      // tries: a second failure in a row must restart the retry countdown.
      setLoad((l) => ({ ...l, state: 'error', error: e.message, tries: (l.tries || 0) + 1 }));
    }
  }, [actorId]);

  useEffect(() => () => { mountedRef.current = false; }, []);

  // First open loads the list; coming back after a minute refreshes it quietly.
  useEffect(() => {
    if (!active) return;
    if (load.state === 'idle') fetchUsers();
    else if (load.state === 'ok' && Date.now() - load.at > 60000) fetchUsers({ quiet: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  // Network down: keep the old list and try again on its own every 10 seconds.
  useEffect(() => {
    if (load.state !== 'error' || signedOut || !active) { setRetryIn(0); return undefined; }
    setRetryIn(10);
    const tick = setInterval(() => setRetryIn((s) => {
      if (s <= 1) { clearInterval(tick); fetchUsers({ quiet: !!users }); return 0; }
      return s - 1;
    }), 1000);
    return () => clearInterval(tick);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load.state, load.tries, signedOut, active]);

  /* ---------- the index ---------- */
  const people = useMemo(() => indexPeople(users || [], actorId), [users, actorId]);
  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const n = useMemo(() => countViews(people), [people]);
  const list = useMemo(() => filterPeople(people, { view, q, role, ministry, joy: joy?.filters }), [people, view, q, role, ministry, joy]);
  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  const pageNow = Math.min(page, pages);
  const start = (pageNow - 1) * PAGE_SIZE;
  const shown = list.slice(start, start + PAGE_SIZE);
  const person = aside === 'person' ? byId.get(openId) || null : null;
  const selIds = Object.keys(sel).filter((k) => sel[k]);
  const selPeople = selIds.map((id) => byId.get(id) || byId.get(Number(id))).filter(Boolean);
  const roleOptions = useMemo(() => [...new Set([...ASSIGNABLE_ROLES, ...people.flatMap((p) => p.roles)])], [people]);
  const ministryOptions = useMemo(() => {
    const names = new Set([...(ministryNames || []), ...people.flatMap((p) => p.ministries)]);
    return [...names].filter(Boolean).sort((a, b) => ministryLabel(a).localeCompare(ministryLabel(b)));
  }, [ministryNames, people]);

  // The search waits until typing stops.
  useEffect(() => {
    const t = setTimeout(() => { setQ(qInput); setPage(1); }, 200);
    return () => clearTimeout(t);
  }, [qInput]);

  /* ---------- filters in the address bar (?view=unv&role=Pastor) ---------- */
  useEffect(() => {
    if (!active || urlReadRef.current || typeof window === 'undefined') return;
    urlReadRef.current = true;
    const sp = new URLSearchParams(window.location.search);
    if (sp.get('view') && VIEWS[sp.get('view')]) setView(sp.get('view'));
    if (sp.get('role')) setRole(sp.get('role'));
    if (sp.get('ministry')) setMinistry(sp.get('ministry'));
    if (sp.get('q')) { setQInput(sp.get('q')); setQ(sp.get('q')); }
    if (Number(sp.get('page')) > 1) setPage(Number(sp.get('page')));
  }, [active]);
  useEffect(() => {
    if (!active || !urlReadRef.current || typeof window === 'undefined' || !/user-management/.test(window.location.pathname)) return;
    const sp = new URLSearchParams();
    if (view !== 'all') sp.set('view', view);
    if (role) sp.set('role', role);
    if (ministry) sp.set('ministry', ministry);
    if (q) sp.set('q', q);
    if (pageNow > 1) sp.set('page', String(pageNow));
    const next = `${window.location.pathname}${sp.toString() ? `?${sp}` : ''}`;
    if (next !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(window.history.state, '', next);
  }, [active, view, role, ministry, q, pageNow]);

  /* ---------- toasts and Undo ---------- */
  const showToast = useCallback((t) => setToast({ ...t, id: Date.now() + Math.random(), ttl: t.ttl || (t.tone === 'bad' ? 9000 : 5000) }), []);
  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast((x) => (x && x.id === toast.id ? null : x)), toast.ttl);
    return () => clearTimeout(t);
  }, [toast]);

  const patchUsers = useCallback((ids, patch) => {
    const set = new Set(ids.map(String));
    setUsers((rows) => (rows || []).map((u) => (set.has(String(u.id)) ? { ...u, ...(typeof patch === 'function' ? patch(u) : patch) } : u)));
  }, []);
  const mergeUser = useCallback((id, data, extra = {}) => {
    if (!data) return;
    setUsers((rows) => (rows || []).map((u) => (String(u.id) === String(id) ? { ...u, ...data, ...extra } : u)));
  }, []);

  const flushPending = useCallback((keepalive = false) => {
    const pend = pendingRef.current;
    if (!pend) return Promise.resolve();
    clearTimeout(pend.timer);
    pendingRef.current = null;
    return pend.commit(keepalive);
  }, []);
  useEffect(() => {
    const onHide = () => { flushPending(true); };
    window.addEventListener('pagehide', onHide);
    return () => { window.removeEventListener('pagehide', onHide); flushPending(true); };
  }, [flushPending]);

  // Verify / activate / deactivate: shown at once, sent after 8 seconds unless undone.
  const deferAction = useCallback(async (kind, targets, text) => {
    if (!targets.length) return;
    const ids = targets.map((p) => p.id);
    // Another change still waiting is sent now. When it is about the same
    // accounts, it has to land first.
    const overlap = pendingRef.current?.ids.some((id) => ids.includes(id));
    const flushing = flushPending();
    if (overlap) await flushing;
    const before = Object.fromEntries(targets.map((p) => [String(p.id), { status: p.u.status, is_active: p.u.is_active }]));
    patchUsers(ids, PATCH[kind]);
    const commit = async (keepalive) => {
      const failed = [];
      await runPool(ids, 3, async (id) => {
        try { await call(actorId, API, { method: 'PUT', body: { id, action: kind }, keepalive }); } catch (e) { failed.push({ id, e }); }
      });
      if (!failed.length || !mountedRef.current) return;
      patchUsers(failed.map((x) => x.id), (u) => before[String(u.id)]);
      const first = failed[0].e;
      if (first.signedOut) setSignedOut(true);
      const back = targets.filter((p) => failed.some((x) => x.id === p.id));
      showToast({
        tone: 'bad',
        text: failed.length === ids.length ? first.message : `${failed.length} of ${ids.length} weren't changed: ${first.message}`,
        action: { label: 'Retry', run: () => deferAction(kind, back, text) },
      });
    };
    const timer = setTimeout(() => { pendingRef.current = null; commit(false); }, UNDO_MS);
    pendingRef.current = { timer, commit, ids };
    showToast({
      text,
      ttl: UNDO_MS,
      countdown: true,
      action: {
        label: 'Undo',
        run: () => {
          if (pendingRef.current?.timer !== timer) return;
          clearTimeout(timer);
          pendingRef.current = null;
          patchUsers(ids, (u) => before[String(u.id)]);
          showToast({ text: 'Undone. Nothing was changed.', ttl: 3000 });
        },
      },
    });
  }, [actorId, flushPending, patchUsers, showToast]);

  /* ---------- the panel, and asking before anything typed is dropped ---------- */
  const setDirty = useCallback((d) => { dirtyRef.current = d; }, []);
  const guarded = useCallback((fn) => {
    if (dirtyRef.current) setConfirm({ fn });
    else fn();
  }, []);
  const openPerson = useCallback((id, force = false) => {
    const go = () => { setConfirm(null); setAside('person'); setOpenId(id); setTab('overview'); };
    if (force) { dirtyRef.current = false; go(); } else guarded(go);
  }, [guarded]);
  const closeAside = useCallback(() => guarded(() => { setConfirm(null); setAside(null); setOpenId(null); }), [guarded]);
  const toggleSel = useCallback((id) => setSel((s) => ({ ...s, [id]: !s[id] })), []);

  // A notice names an account (nav.q, its member id or name): clear the other
  // filters, search for it, and open it once the list has it.
  const navAt = props.nav?.at || 0;
  const navOpenRef = useRef(null);
  useEffect(() => {
    const nq = String(props.nav?.q || '').trim();
    if (!navAt || !nq) return;
    setView('all'); setRole(''); setMinistry(''); setJoy(null); setJoyInput('');
    setQInput(nq); setQ(nq); setPage(1);
    navOpenRef.current = nq.toLowerCase();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navAt]);
  useEffect(() => {
    const want = navOpenRef.current;
    if (!want || !people.length) return;
    navOpenRef.current = null;
    const hit = people.find((p) => String(p.mid || '').toLowerCase() === want) || people.find((p) => p.email.toLowerCase() === want);
    if (hit) openPerson(hit.id);
  }, [people, navAt, openPerson]);

  const idx = person ? list.findIndex((x) => x.id === person.id) : -1;
  const prevP = idx > 0 ? list[idx - 1] : null;
  const nextP = idx >= 0 && idx < list.length - 1 ? list[idx + 1] : null;

  /* ---------- keyboard: / searches, Esc closes, arrows move between rows ---------- */
  const keyRef = useRef(null);
  keyRef.current = (e) => {
    if (!active || dialog) return;
    if (e.key === '/' && !isTyping(document.activeElement)) { e.preventDefault(); searchRef.current?.focus(); }
    if (e.key === 'Escape' && aside && !isTyping(document.activeElement)) closeAside();
  };
  useEffect(() => {
    const h = (e) => keyRef.current?.(e);
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);
  const onTableKey = (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const btns = [...(tableRef.current?.querySelectorAll('button[data-row]') || [])];
    const at = btns.indexOf(document.activeElement);
    if (at < 0) return;
    e.preventDefault();
    btns[Math.max(0, Math.min(btns.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus();
  };

  /* ---------- filters ---------- */
  const resetPage = () => setPage(1);
  const pickView = (k) => { setView((v) => (v === k && k !== 'all' ? 'all' : k)); resetPage(); };
  const clearFilters = () => { setView('all'); setQInput(''); setQ(''); setRole(''); setMinistry(''); setJoy(null); setJoyInput(''); resetPage(); };
  const hasFilters = view !== 'all' || !!q || !!role || !!ministry || !!joy;
  const runJoy = (text) => {
    const question = String(text || '').trim();
    if (!question) return;
    const res = askJoy(question, ministryOptions);
    if (!res.chips.length && !res.rest) return;
    setJoy({ question, filters: res.filters, chips: res.chips });
    setQInput(res.rest);
    setQ(res.rest);
    setView('all');
    setRole('');
    setMinistry('');
    resetPage();
  };
  const dropJoyChip = (key) => setJoy((j) => {
    if (!j) return j;
    const filters = { ...j.filters };
    if (key === 'joined') { delete filters.from; delete filters.to; } else delete filters[key];
    const chips = j.chips.filter((c) => c.key !== key);
    return chips.length ? { ...j, filters, chips } : null;
  });

  /* ---------- actions ---------- */
  const verify = useCallback((p) => deferAction('verify', [p], `${p.name} is verified.`), [deferAction]);
  const toggleActive = useCallback((p) => (p.status === 'Deactivated'
    ? deferAction('activate', [p], `${p.name} can sign in again.`)
    : deferAction('deactivate', [p], `${p.name} is deactivated and can't sign in.`)), [deferAction]);

  const fail = (e) => { if (e.signedOut) setSignedOut(true); throw e; };

  const removeRole = async (p, r) => {
    await flushPending();
    const json = await call(actorId, API, { method: 'PUT', body: { id: p.id, action: 'remove-role', role: r } }).catch(fail);
    mergeUser(p.id, json.data);
    showToast({ text: `${r} removed from ${p.name}. They get a notification.` });
  };
  const savePerms = async (p, types) => {
    const json = await call(actorId, API, { method: 'PUT', body: { id: p.id, action: 'update-event-permissions', allowed_event_types: types } }).catch(fail);
    patchUsers([p.id], { allowed_event_types: types });
    if (p.you) onSelfRef.current?.({ allowed_event_types: types });
    showToast({ text: `${json.message.replace(/\.$/, '')} for ${p.name}.` });
  };
  const resetPassword = async (p, pw) => {
    await call(actorId, API, { method: 'PUT', body: { id: p.id, action: 'reset-password', newPassword: pw } }).catch(fail);
    showToast({ text: `New password saved for ${p.name}. Give it to them privately.` });
  };
  const deleteUser = async (p) => {
    await flushPending();
    await call(actorId, `${API}?id=${encodeURIComponent(p.id)}`, { method: 'DELETE' }).catch(fail);
    dirtyRef.current = false;
    setUsers((rows) => (rows || []).filter((u) => String(u.id) !== String(p.id)));
    setSel((s) => { const x = { ...s }; delete x[p.id]; return x; });
    setAside(null);
    setOpenId(null);
    showToast({ text: `${p.name}'s account was deleted.` });
  };
  const saveDetails = async (p, fields) => {
    const json = await call(actorId, API, { method: 'PUT', body: { id: p.id, ...fields } }).catch(fail);
    mergeUser(p.id, json.data);
    if (p.you) {
      const d = json.data || {};
      onSelfRef.current?.({ firstname: d.firstname ?? fields.firstname, lastname: d.lastname ?? fields.lastname, email: d.email ?? fields.email });
    }
    showToast({ text: `${p.first}'s details are saved.` });
  };
  const loadHistory = useCallback(async (id) => (await call(actorId, `${API}?action=history&id=${encodeURIComponent(id)}`)).data || [], [actorId]);

  const createUser = async (form) => {
    const json = await call(actorId, API, { method: 'POST', body: form }).catch(fail);
    const row = { additional_roles: [], profile_picture: null, last_login: null, created_at: new Date().toISOString(), ...json.data };
    dirtyRef.current = false;
    setUsers((rows) => [row, ...(rows || [])]);
    clearFilters();
    setAside('person');
    setOpenId(row.id);
    setTab('overview');
    showToast({ text: `Account created for ${row.firstname} ${row.lastname}${row.member_id ? ` · ${row.member_id}` : ''}.` });
    if (form.role === ROLES.MINISTRY_MEMBER || form.role === ROLES.PASTOR) setDialog({ id: row.id, mode: 'details' });
    fetchUsers({ quiet: true });
  };

  const saveRole = async (p, { action, role: r, verifyFirst, payload }) => {
    await flushPending();
    if (verifyFirst) {
      await call(actorId, API, { method: 'PUT', body: { id: p.id, action: 'verify' } }).catch(fail);
      patchUsers([p.id], { status: 'Verified' });
    }
    if (action === 'details') {
      const json = await call(actorId, API, { method: 'PUT', body: { id: p.id, ...payload } }).catch(fail);
      mergeUser(p.id, json.data);
      const what = p.isMM && p.isPastor ? 'ministry roles and pastor titles are' : p.isMM ? 'ministry roles are' : 'pastor title is';
      return `${p.name}'s ${what} saved.${p.isMM ? ' They show up in schedules right away.' : ''}`;
    }
    const json = await call(actorId, API, { method: 'PUT', body: { id: p.id, action, role: r, ...payload } }).catch(fail);
    const roles = [json.data?.role, ...(json.data?.additional_roles || [])].filter(Boolean);
    mergeUser(p.id, json.data, json.data?.role && json.data.role !== ROLES.GUEST ? { member_requested_at: null } : {});
    fetchUsers({ quiet: true });
    return `${nowText(p.name, roles.length ? roles : [r])} They get a notification, and the change is in Reports & Logs.`;
  };

  /* ---------- bulk ---------- */
  const bulk = (kind) => {
    let targets = [];
    let skipped = '';
    if (kind === 'verify') targets = selPeople.filter((p) => p.status === 'Unverified');
    if (kind === 'activate') targets = selPeople.filter((p) => p.status === 'Deactivated');
    if (kind === 'deactivate') {
      targets = selPeople.filter((p) => p.status !== 'Deactivated' && !p.you && !p.roles.includes(ROLES.SUPER_ADMIN));
      if (selPeople.some((p) => p.you || p.roles.includes(ROLES.SUPER_ADMIN))) skipped = ' The Super Admin account was skipped.';
    }
    if (!targets.length) { showToast({ text: 'Nothing to change: none of the selected accounts needed that.' }); return; }
    const done = { verify: 'verified', activate: 'can sign in again', deactivate: 'deactivated' }[kind];
    setSel({});
    deferAction(kind, targets, `${plural(targets.length, 'account')} ${done}.${skipped}`);
  };
  const allOnPage = shown.length > 0 && shown.every((p) => sel[p.id]);
  const toggleAll = () => setSel((s) => {
    const x = { ...s };
    shown.forEach((p) => { x[p.id] = !allOnPage; });
    return x;
  });
  const selectView = (k) => {
    const ids = people.filter(VIEWS[k].test).map((p) => p.id);
    setView(k);
    resetPage();
    setSel(Object.fromEntries(ids.map((id) => [id, true])));
  };

  /* ---------- render ---------- */
  const firstLoad = !users && (load.state === 'loading' || load.state === 'idle');
  const suggestion = !list.length && q ? closestName(people, q) : null;
  const joyChips = [
    n.req > 0 && { key: 'req', label: `${plural(n.req, 'member request')} waiting`, go: () => pickView('req') },
    n.stale > 0 && { key: 'stale', label: `${plural(n.stale, 'account')} unverified for over a week`, go: () => pickView('stale'), select: () => selectView('stale') },
    n.nopos > 0 && { key: 'nopos', label: `${plural(n.nopos, 'Ministry Member')} with no position`, go: () => pickView('nopos') },
    n.never > 0 && { key: 'never', label: `${plural(n.never, 'Guest')} who never signed in`, go: () => pickView('never') },
    n.dupes > 0 && { key: 'dupes', label: `${plural(n.dupes, 'possible duplicate account')}`, go: () => pickView('dupes') },
  ].filter(Boolean);
  const dialogPerson = dialog ? byId.get(dialog.id) : null;
  const minutesOld = load.at ? Math.max(1, Math.round((Date.now() - load.at) / 60000)) : 0;

  return (
    <>
      <div className="umx">
        <header className="umx-head">
          <div className="umx-head-text">
            <span className="umx-crumb">People · {me.isSuper ? 'Super Admin' : 'Admin'}</span>
            <h1>User Management</h1>
            <p>Find, check and change any account. Click a count to filter, click a person to open their panel.</p>
          </div>
          <div className="umx-head-btns">
            <button type="button" className="umx-btn" onClick={() => { downloadCsv(list, `accounts-${new Date().toISOString().slice(0, 10)}.csv`); showToast({ text: `${plural(list.length, 'account')} exported as CSV, as the list is filtered now.` }); }} disabled={!list.length}>
              <Icon name="download" />Export
            </button>
            {can.create && (
              <button type="button" className="umx-btn primary" onClick={() => guarded(() => { setConfirm(null); setAside('create'); setOpenId(null); })}>
                <Icon name="plus" strokeWidth={2.2} />Create user
              </button>
            )}
          </div>
        </header>

        {signedOut && (
          <div className="umx-banner warn" role="alert">
            <Icon name="signIn" />
            <div className="umx-grow"><strong>Your sign-in ran out</strong><span>Anything open here is kept. Sign in again in a new tab, then come back and press Try again.</span></div>
            <a className="umx-btn" href="/login" target="_blank" rel="noopener">Sign in again</a>
            <button type="button" className="umx-btn primary" onClick={() => fetchUsers({ quiet: !!users })}>Try again</button>
          </div>
        )}
        {!signedOut && load.state === 'error' && (
          <div className="umx-banner bad" role="alert">
            <Icon name="alert" />
            <div className="umx-grow">
              <strong>{load.error || "Can't reach the server."}</strong>
              <span>{retryIn ? `Trying again in ${retryIn} second${retryIn === 1 ? '' : 's'}.` : 'Trying again…'}{users ? ` Showing the list from ${plural(minutesOld, 'minute')} ago.` : ''}</span>
            </div>
            <button type="button" className="umx-btn" onClick={() => fetchUsers({ quiet: !!users })}><Icon name="refresh" size={16} />Retry now</button>
          </div>
        )}

        <section className="umx-cards" aria-label="Filter by status">
          {CARDS.map(([k, label, icon, tone]) => (
            <button key={k} type="button" className={`umx-count ${view === k ? 'on' : ''}`} aria-pressed={view === k} onClick={() => pickView(k)}>
              <span className={`umx-count-icon ${tone}`}><Icon name={icon} size={20} /></span>
              <span className="umx-count-text"><span className="umx-count-n">{firstLoad ? '–' : n[k].toLocaleString('en-US')}</span><span className="umx-count-label">{label}</span></span>
            </button>
          ))}
        </section>

        <section className="umx-joybar" aria-label="Joy suggestions">
          <span className="umx-joy-title"><span className="umx-joy-dot" aria-hidden="true"><Icon name="spark" size={15} /></span>Joy noticed</span>
          {firstLoad ? <span className="umx-muted small">Looking…</span>
            : joyChips.length ? joyChips.map((c) => (
              <span key={c.key} className={`umx-joychip ${view === c.key ? 'on' : ''}`}>
                <button type="button" onClick={c.go} aria-pressed={view === c.key}>{c.label}</button>
                {c.select && <button type="button" className="umx-joychip-sel" onClick={c.select} title="Select them all so one button finishes the job">Select</button>}
              </span>
            )) : <span className="umx-muted small">Nothing needs you right now.</span>}
          <form className="umx-ask" onSubmit={(e) => { e.preventDefault(); runJoy(joyInput); }} role="search">
            <label className="umx-sr" htmlFor="umx-ask-input">Ask Joy in plain words</label>
            <Icon name="spark" size={16} />
            <input id="umx-ask-input" value={joyInput} onChange={(e) => setJoyInput(e.target.value)} placeholder="Ask Joy: unverified guests who joined this month" autoComplete="off" />
            <button type="submit" className="umx-btn small" disabled={!joyInput.trim()}>Ask</button>
          </form>
        </section>

        {joy && (
          <div className="umx-joyq" role="status">
            <span className="umx-muted small">Joy searched for</span>
            {joy.chips.map((c) => (
              <button key={c.key} type="button" className="umx-filter-chip" onClick={() => dropJoyChip(c.key)} aria-label={`Remove ${c.label}`}>{c.label}<Icon name="x" size={13} strokeWidth={2.4} /></button>
            ))}
            {q && <span className="umx-filter-chip static">Name: {q}</span>}
            <strong className="umx-joyq-count">{list.length === 1 ? `1 person: ${list[0].name}` : plural(list.length, 'person', 'people')}</strong>
            <button type="button" className="umx-link" onClick={() => { setJoy(null); setJoyInput(''); setQInput(''); setQ(''); }}>Clear</button>
          </div>
        )}

        <div className={`umx-main ${aside ? 'with-aside' : ''}`}>
          <section className="umx-list" aria-label="Accounts">
            {selPeople.length > 0 ? (
              <div className="umx-bulk" aria-label="Bulk actions">
                <strong>{selPeople.length} selected</strong>
                <button type="button" onClick={() => bulk('verify')}>Verify</button>
                {can.deactivate && <button type="button" onClick={() => bulk('activate')}>Activate</button>}
                {can.deactivate && <button type="button" onClick={() => bulk('deactivate')}>Deactivate</button>}
                <button type="button" onClick={() => { downloadCsv(selPeople, 'selected-accounts.csv'); showToast({ text: `${plural(selPeople.length, 'account')} exported as CSV.` }); }}>Export selected</button>
                <button type="button" className="push" onClick={() => setSel({})}>Clear selection</button>
              </div>
            ) : (
              <div className="umx-toolbar">
                <label className="umx-search">
                  <Icon name="search" />
                  <span className="umx-sr">Search accounts</span>
                  <input ref={searchRef} type="search" value={qInput} onChange={(e) => setQInput(e.target.value)} placeholder="Search name, email or member ID" autoComplete="off" />
                  <kbd aria-hidden="true">/</kbd>
                </label>
                <label className="umx-select">Role
                  <select value={role} onChange={(e) => { setRole(e.target.value); resetPage(); }}>
                    <option value="">All roles</option>
                    {roleOptions.map((r) => <option key={r} value={r}>{r}</option>)}
                  </select>
                </label>
                <label className="umx-select">Ministry
                  <select value={ministry} onChange={(e) => { setMinistry(e.target.value); resetPage(); }}>
                    <option value="">All ministries</option>
                    {ministryOptions.map((m) => <option key={m} value={m}>{ministryLabel(m)}</option>)}
                  </select>
                </label>
                {VIEWS[view]?.joy && (
                  <button type="button" className="umx-filter-chip info" onClick={() => pickView('all')} aria-label={`Remove the Joy filter: ${VIEWS[view].label}`}>
                    <Icon name="spark" size={13} />{VIEWS[view].label}<Icon name="x" size={13} strokeWidth={2.4} />
                  </button>
                )}
                {hasFilters && <button type="button" className="umx-link" onClick={clearFilters}>Clear filters</button>}
              </div>
            )}

            <div className="umx-table" role="table" aria-label="Accounts" aria-rowcount={list.length} ref={tableRef} onKeyDown={onTableKey}>
              <div role="row" className="umx-row head">
                <span role="columnheader" className="umx-c-check"><input type="checkbox" checked={allOnPage} onChange={toggleAll} aria-label="Select everyone on this page" disabled={!shown.length} /></span>
                <span role="columnheader" className="umx-c-person">Person</span>
                <span role="columnheader" className="umx-c-roles">Roles</span>
                <span role="columnheader" className="umx-c-min">Ministry</span>
                <span role="columnheader" className="umx-c-status">Status</span>
                <span role="columnheader" className="umx-c-seen">Last active</span>
                <span role="columnheader" className="umx-c-open"><span className="umx-sr">Open</span></span>
              </div>
              {firstLoad ? <SkeletonRows /> : shown.map((p, i) => (
                <Row key={p.id} p={p} idx={i} checked={!!sel[p.id]} open={person?.id === p.id} dark={dark} onToggle={toggleSel} onOpen={openPerson} />
              ))}
              {!firstLoad && !list.length && (
                <div className="umx-empty">
                  <span className="umx-empty-icon"><Icon name="search" size={22} /></span>
                  <strong>{q ? `No one matches “${q}”` : users ? 'No one in this view' : "The list didn't load"}</strong>
                  {suggestion ? (
                    <span className="umx-muted">Did you mean <button type="button" className="umx-link" onClick={() => { setQInput(suggestion.name); setQ(suggestion.name); }}>{suggestion.name}</button>?</span>
                  ) : <span className="umx-muted">{q ? 'Check the spelling, or search by member ID, like JSCI-00508.' : users ? 'Try another status, or clear the filters.' : 'Press Retry now above.'}</span>}
                  {hasFilters && <button type="button" className="umx-btn" onClick={clearFilters}>Clear filters</button>}
                </div>
              )}
            </div>

            <div className="umx-foot">
              <span className="umx-muted">
                {list.length ? `Showing ${start + 1}–${start + shown.length} of ${list.length.toLocaleString('en-US')}${list.length !== people.length ? ` · ${people.length.toLocaleString('en-US')} in all` : ''}` : `Showing 0 of ${people.length.toLocaleString('en-US')}`}
              </span>
              {pages > 1 && (
                <nav className="umx-pages" aria-label="Pages">
                  <button type="button" onClick={() => setPage(pageNow - 1)} disabled={pageNow <= 1} aria-label="Previous page"><Icon name="chevronLeft" /></button>
                  {pageList(pageNow, pages).map((x, i) => (x === '…'
                    ? <span key={`e${i}`} className="umx-ellipsis">…</span>
                    : <button key={x} type="button" className={x === pageNow ? 'on' : ''} aria-current={x === pageNow ? 'page' : undefined} onClick={() => setPage(x)}>{x}</button>))}
                  <button type="button" onClick={() => setPage(pageNow + 1)} disabled={pageNow >= pages} aria-label="Next page"><Icon name="chevronRight" /></button>
                </nav>
              )}
            </div>
          </section>

          {aside && <div className="umx-aside-scrim" onClick={closeAside} aria-hidden="true" />}
          {person && (
            <PersonPanel
              key={person.id}
              p={person}
              people={people}
              tab={tab}
              setTab={setTab}
              dark={dark}
              me={me}
              can={can}
              eventTypes={eventTypes}
              confirming={!!confirm}
              onKeep={() => setConfirm(null)}
              onDrop={() => { const fn = confirm?.fn; dirtyRef.current = false; setConfirm(null); fn?.(); }}
              onDirty={setDirty}
              onClose={closeAside}
              onPrev={() => prevP && openPerson(prevP.id)}
              onNext={() => nextP && openPerson(nextP.id)}
              prevOff={!prevP}
              nextOff={!nextP}
              onOpenPerson={openPerson}
              onVerify={verify}
              onToggleActive={toggleActive}
              onOpenRole={(mode, preset = null) => setDialog({ id: person.id, mode, preset })}
              onRemoveRole={removeRole}
              onSavePerms={savePerms}
              onResetPassword={resetPassword}
              onDelete={deleteUser}
              onSaveDetails={saveDetails}
              loadHistory={loadHistory}
            />
          )}
          {aside === 'person' && !person && users && (
            <aside className="umx-aside" aria-label="Account not found">
              <div className="umx-aside-head bordered"><h2 className="umx-grow">Account not found</h2><button type="button" className="umx-icon-btn" onClick={() => { setAside(null); setOpenId(null); }} aria-label="Close panel"><Icon name="x" /></button></div>
              <div className="umx-aside-body"><span className="umx-muted">It may have been deleted by another admin. The list is up to date now.</span></div>
            </aside>
          )}
          {aside === 'create' && (
            <CreatePanel
              people={people}
              isSuper={me.isSuper}
              confirming={!!confirm}
              onKeep={() => setConfirm(null)}
              onDrop={() => { const fn = confirm?.fn; dirtyRef.current = false; setConfirm(null); fn?.(); }}
              onDirty={setDirty}
              onClose={closeAside}
              onCreate={createUser}
              onOpenPerson={openPerson}
            />
          )}
        </div>
      </div>

      {/* Fixed overlays go to <body>: the dashboard's section animation would
          otherwise become their containing block. */}
      {dialogPerson && typeof document !== 'undefined' && createPortal(
        <RoleChangeDialog
          key={`${dialog.id}-${dialog.mode}`}
          person={dialogPerson}
          mode={dialog.mode}
          preset={dialog.preset || null}
          isSuper={me.isSuper}
          people={people}
          dark={dark}
          onClose={() => setDialog(null)}
          onSave={(args) => saveRole(dialogPerson, args)}
        />,
        document.body,
      )}

      {toast && typeof document !== 'undefined' && createPortal(
        <div className="umx-layer">
          <div key={toast.id} className={`umx-toast ${toast.tone || ''}`} role="status" aria-live="polite">
            <Icon name={toast.tone === 'bad' ? 'alert' : 'checkCircle'} />
            <span className="umx-grow">{toast.text}</span>
            {toast.action && <button type="button" className="umx-toast-act" onClick={() => { setToast(null); toast.action.run(); }}>{toast.action.label}</button>}
            <button type="button" className="umx-toast-x" onClick={() => setToast(null)} aria-label="Dismiss"><Icon name="x" size={16} /></button>
            {toast.countdown && <span className="umx-toast-bar" style={{ animationDuration: `${toast.ttl}ms` }} aria-hidden="true" />}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}

// Only the data props matter: the dashboard re-renders often, and its
// callbacks change identity every time.
const same = (a, b) => a.active === b.active
  && a.dark === b.dark
  && a.me.id === b.me.id && a.me.isSuper === b.me.isSuper
  && ['create', 'edit', 'deactivate', 'resetPassword', 'assignRoles', 'deleteUsers'].every((k) => a.can[k] === b.can[k])
  && (a.ministryNames || []).join('|') === (b.ministryNames || []).join('|')
  && a.eventTypes === b.eventTypes
  && (a.nav?.at || 0) === (b.nav?.at || 0);

export default memo(UserManagement, same);
