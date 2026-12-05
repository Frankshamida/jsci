'use client';

// Small pieces the three Reports & Logs pages share: the fetch helper, the
// slide-in drawer, Joy's picture and a person's initials.

import { useEffect, useRef } from 'react';
import './reportsLogs.css';

export const JOY_IMG = '/assets/Joy_Mascot_still.webp';

/**
 * JSON from one of this app's routes, as the signed-in person; throws the
 * route's own message. Its `data`, or the whole answer with { whole: true }.
 */
export async function api(url, actorId, { method = 'GET', body, whole = false } = {}) {
  const res = await fetch(url, {
    method,
    headers: { ...(actorId ? { 'x-actor-id': String(actorId) } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify({ actorId, ...body }) : undefined,
    cache: 'no-store',
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) throw new Error(json?.message || `Something went wrong (${res.status}). Please try again.`);
  return whole ? json : json.data;
}

export const askJoy = (actorId, body) => api('/api/reports/joy', actorId, { method: 'POST', body });

export function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  return ((parts[0][0] || '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

export const plural = (n, one, many = `${one}s`) => `${Number(n || 0).toLocaleString('en-US')} ${Number(n) === 1 ? one : many}`;

/* A panel that slides in from the right. Escape and the backdrop close it.
   Kept mounted while closed, so a chat survives a close and reopen. */
export function Drawer({ open, onClose, title, sub, img, strip, children, foot }) {
  const panelRef = useRef(null);
  const lastFocus = useRef(null);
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
      const back = lastFocus.current;
      if (back && typeof back.focus === 'function' && document.contains(back)) back.focus({ preventScroll: true });
    };
  }, [open]);
  return (
    <>
      <div className={`rl-scrim ${open ? 'show' : ''}`} onClick={onClose} aria-hidden="true" />
      <aside
        ref={panelRef}
        className={`rl-drawer ${open ? 'open' : ''}`}
        aria-label={title}
        aria-hidden={!open}
        inert={open ? undefined : ''}
        role="dialog"
        aria-modal={open ? 'true' : undefined}
      >
        <div className="rl-drawer-head">
          {img && <img src={img} alt="" />}
          <div><b>{title}</b>{sub && <span>{sub}</span>}</div>
          <button type="button" onClick={onClose} aria-label="Close"><i className="fas fa-xmark"></i></button>
        </div>
        {strip && <div className="rl-drawer-strip">{strip}</div>}
        {children}
        {foot}
      </aside>
    </>
  );
}

/** A switch that is a real checkbox underneath. */
export function Switch({ checked, onChange, label, disabled }) {
  return (
    <span className="rl-switch">
      <input type="checkbox" checked={!!checked} onChange={(e) => onChange(e.target.checked)} aria-label={label} disabled={disabled} />
      <span aria-hidden="true"></span>
    </span>
  );
}
