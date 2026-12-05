'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSmartPoll } from '@/lib/pollingConfig';
import { pawCall } from './pawClient';
import './paw.css';

// ============================================================
// The frame every My Ministry page shares: the title, who you are here, the
// bell, and the page's tabs.
// The bell lists your own notices about lineups, excuses, subs, songs and
// meetings. It refreshes every 30 seconds (and when opened); tapping a notice
// marks it read and opens the page and tab it is about.
// ============================================================

const ago = (iso) => {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'Just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} d ago`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};
const ICON = { success: 'fa-circle-check', warning: 'fa-triangle-exclamation', danger: 'fa-circle-xmark', substitute: 'fa-people-arrows', lineup: 'fa-music' };

export function PawBell({ onOpen, onChanged }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const [error, setError] = useState('');
  const [away, setAway] = useState(false); // not in My Ministry: no bell here
  const box = useRef(null);

  const load = useCallback(async () => {
    try {
      const json = await pawCall('/api/paw/notifications');
      setItems(json.data.items || []);
      setUnread(json.data.unread || 0);
      setError('');
    } catch (err) {
      if (err.status === 403) setAway(true);
      setError(err.message);
      throw err;
    }
  }, []);
  useEffect(() => { load().catch(() => {}); }, [load]);
  useSmartPoll(load, 30000, { enabled: !away, immediate: false });

  useEffect(() => {
    if (!open) return undefined;
    load().catch(() => {});
    const away = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open, load]);

  const markRead = async (ids) => {
    if (!ids.length) return;
    setItems((list) => list.map((n) => (ids.includes(n.id) ? { ...n, is_read: true } : n)));
    setUnread((u) => Math.max(0, u - ids.length));
    try {
      await pawCall('/api/paw/notifications', { method: 'PUT', body: { ids } });
      onChanged?.();
    } catch { load().catch(() => {}); }
  };
  const tap = (n) => {
    if (!n.is_read) markRead([n.id]);
    setOpen(false);
    if (n.link) onOpen?.(n.link);
  };

  if (away) return null;
  return (
    <div className="pw-bellbox" ref={box}>
      <button type="button" className="pw-bell" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen((o) => !o)}
        aria-label={unread ? `${unread} new notices` : 'Notices'} title="Notices">
        <i className="fas fa-bell" aria-hidden="true"></i>
        {unread > 0 && <span className="pw-bell-n">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <div className="pw-bellp" role="dialog" aria-label="My Ministry notices">
          <header>
            <h4>Notices</h4>
            {unread > 0
              ? <button type="button" className="pw-link" onClick={() => markRead(items.filter((n) => !n.is_read).map((n) => n.id))}>Mark all read</button>
              : <small>Refreshes every 30 s</small>}
          </header>
          {error && !items.length && <p className="pw-bell-empty">{error}</p>}
          {!error && !items.length && <p className="pw-bell-empty"><i className="fas fa-bell-slash"></i> Nothing yet. Excuses, subs, lineups, songs and meetings show here.</p>}
          <div className="pw-bell-list">
            {items.map((n) => (
              <button type="button" key={n.id} className={`pw-bell-item ${n.is_read ? '' : 'new'} t-${n.type}`} onClick={() => tap(n)}>
                <span className="pw-bell-ic" aria-hidden="true"><i className={`fas ${ICON[n.type] || 'fa-circle-info'}`}></i></span>
                <span className="pw-bell-txt">
                  <b>{n.title}</b>
                  {n.message && <small>{n.message}</small>}
                </span>
                <span className="pw-bell-when">{ago(n.created_at)}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * tabs: [{ key, label, icon?, badge? }]
 * bell: false while the page is kept but not shown (no polling behind it)
 */
export default function PawShell({ title, eyebrow = '', role, tabs, tab, onTab, right, onOpen, onBellChanged, bell = true, children }) {
  return (
    <div className="pw">
      <header className="pw-head">
        <div className="pw-head-t">
          {eyebrow && <small>{eyebrow}</small>}
          <h2>{title}</h2>
        </div>
        {role && <span className="pw-role">{role}</span>}
        <div className="pw-head-r">
          {right}
          {bell && <PawBell onOpen={onOpen} onChanged={onBellChanged} />}
        </div>
      </header>
      {tabs?.length > 0 && (
        <nav className="pw-tabs" role="tablist" aria-label={`${title} tabs`}>
          {tabs.map((t) => (
            <button key={t.key} type="button" role="tab" className="pw-tab" aria-selected={tab === t.key} onClick={() => onTab(t.key)}>
              {t.icon && <i className={`fas ${t.icon}`} aria-hidden="true"></i>}
              {t.label}
              {t.badge > 0 && <span className="pw-tab-n">{t.badge}</span>}
            </button>
          ))}
        </nav>
      )}
      <div className="pw-body">{children}</div>
    </div>
  );
}

/** A role word for the header pill. */
export function roleWord(me) {
  if (!me) return '';
  if (me.canPlot && !me.isAdmin) return 'Schedule Plotter';
  if (me.isAdmin) return 'Admin';
  if (me.isPastor) return 'Pastor';
  const p = me.positions || [];
  if (p.includes('Song Leader')) return 'Song Leader';
  if (p.includes('Lyrics') || p.includes('Media Live') || p.includes('Technical')) return 'Media';
  if (p.includes('Dancer')) return 'Dancer';
  if (p.some((x) => ['Keyboard', 'Guitarist', 'Bass', 'Drummer'].includes(x))) return 'Musician';
  if (p.includes('Backup Singer')) return 'Singer';
  return 'Member';
}
