'use client';

// Small pieces the Events RFID views share: the slide-in drawer, the ⋯ menu
// on a list row, and a person's initials.

import { useEffect, useRef, useState } from 'react';
import './rfidPage.css';

export const JOY_IMG = '/assets/Joy_Mascot_still.webp';

export function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  return ((parts[0][0] || '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

/* "LIM, Hannah" as the door shows it: the last name first and in capitals,
   which is how an ID card and the name screen print it. */
export function DoorName({ name }) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return <>{name || 'Unknown'}</>;
  const last = parts[parts.length - 1];
  return <><span className="last">{last}</span>, {parts.slice(0, -1).join(' ')}</>;
}

/* A panel that slides in from the right. Escape and the backdrop close it.
   Kept mounted while closed, so a chat or a scroll position survives a
   close and reopen. */
export function Drawer({ open, onClose, title, sub, icon, img, strip, children, foot, label }) {
  const panelRef = useRef(null);
  const lastFocus = useRef(null);
  // The parent's close handler is often a new function every render; read it
  // through a ref so the open/close effect below runs once per open.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return undefined;
    lastFocus.current = document.activeElement;
    const onKey = (e) => { if (e.key === 'Escape') closeRef.current?.(); };
    window.addEventListener('keydown', onKey);
    const t = setTimeout(() => panelRef.current?.querySelector('[data-autofocus]')?.focus(), 280);
    return () => {
      window.removeEventListener('keydown', onKey);
      clearTimeout(t);
      // Back to where the person was, unless a reader tap has moved it on.
      const back = lastFocus.current;
      if (back && typeof back.focus === 'function' && document.contains(back)) back.focus({ preventScroll: true });
    };
  }, [open]);
  return (
    <>
      <div className={`rp-scrim ${open ? 'show' : ''}`} onClick={onClose} aria-hidden="true" />
      <aside
        ref={panelRef}
        className={`rp-drawer ${open ? 'open' : ''}`}
        aria-label={label || title}
        aria-hidden={!open}
        inert={open ? undefined : ''}
        role="dialog"
        aria-modal={open ? 'true' : undefined}
      >
        <div className="rp-drawer-head">
          {img ? <img src={img} alt="" /> : <span className="ico"><i className={`fas ${icon}`}></i></span>}
          <div><b>{title}</b>{sub && <span>{sub}</span>}</div>
          <button type="button" onClick={onClose} aria-label="Close"><i className="fas fa-xmark"></i></button>
        </div>
        {strip && <div className="rp-drawer-strip">{strip}</div>}
        {children}
        {foot}
      </aside>
    </>
  );
}

/* The ⋯ button on a list row and the menu under it. Closes on a click
   anywhere else, on Escape and once an item is chosen. `up` opens it above
   the button, for the last rows of a list. */
export function RowMenu({ label, items, up = false }) {
  const [open, setOpen] = useState(false);
  const boxRef = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (!boxRef.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', away);
    window.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); window.removeEventListener('keydown', esc); };
  }, [open]);
  const shown = items.filter(Boolean);
  if (!shown.length) return null;
  return (
    <span ref={boxRef} style={{ position: 'relative', display: 'inline-flex' }}>
      <button type="button" className="rp-dots" aria-haspopup="menu" aria-expanded={open} aria-label={label} onClick={() => setOpen((v) => !v)}>
        <i className="fas fa-ellipsis"></i>
      </button>
      {open && (
        <span className={`rp-menu ${up ? 'up' : ''}`} role="menu">
          {shown.map((it, i) => (it === 'sep'
            ? <hr key={`sep-${i}`} />
            : (
              <button
                key={it.label}
                type="button"
                role="menuitem"
                className={it.danger ? 'danger' : ''}
                onClick={() => { setOpen(false); it.onClick(); }}
              >
                <i className={`fas ${it.icon}`}></i>{it.label}
              </button>
            )))}
        </span>
      )}
    </span>
  );
}
