'use client';

import { useState } from 'react';
import { initials, firstName } from './pawClient';

export function Avatar({ name, picture, size = 30 }) {
  const [broken, setBroken] = useState(false);
  return (
    <span className="pw-av" style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }} aria-hidden="true">
      {picture && !broken ? <img src={picture} alt="" referrerPolicy="no-referrer" loading="lazy" onError={() => setBroken(true)} /> : initials(name)}
    </span>
  );
}

/**
 * A person on a lineup or in a picker.
 * state: 'on' | 'pend' | 'out' | 'locked' | 'pick' (not picked, can be)
 */
export function Chip({ name, picture, state = 'on', tag, group, onClick, title, short }) {
  const body = (
    <>
      <Avatar name={name} picture={picture} size={26} />
      <span className="pw-chip-n">{short || firstName(name)}</span>
      {tag && <em>{tag}</em>}
    </>
  );
  const cls = `pw-chip g-${group || 'sing'} s-${state}`;
  if (onClick) {
    return (
      <button type="button" className={cls} onClick={onClick} title={title || name} aria-pressed={state === 'on'} disabled={state === 'locked' || state === 'out-locked'}>
        {body}
      </button>
    );
  }
  return <span className={cls} title={title || name}>{body}</span>;
}

export function Empty({ icon = 'fa-circle-info', children, action }) {
  return (
    <div className="pw-empty">
      <i className={`fas ${icon}`} aria-hidden="true"></i>
      <div>{children}</div>
      {action}
    </div>
  );
}

export function Alert({ tone = 'info', icon, children }) {
  const ic = icon || { bad: 'fa-triangle-exclamation', warn: 'fa-clock', ok: 'fa-circle-check', info: 'fa-circle-info' }[tone];
  return (
    <div className={`pw-alert ${tone}`} role={tone === 'bad' ? 'alert' : undefined}>
      <i className={`fas ${ic}`} aria-hidden="true"></i>
      <div>{children}</div>
    </div>
  );
}

export function Pill({ tone = '', children }) {
  return <span className={`pw-pill ${tone}`}>{children}</span>;
}

export function DateBlock({ ymd, on }) {
  const d = new Date(`${ymd}T00:00:00Z`);
  return (
    <span className={`pw-dblock ${on ? 'on' : ''}`}>
      <small>{d.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }).toUpperCase()}</small>
      <b>{d.getUTCDate()}</b>
    </span>
  );
}

export function SongSource({ link }) {
  const sp = /spotify\.com|spotify:/i.test(link || '');
  const yt = /youtu\.?be/i.test(link || '');
  if (!sp && !yt) return null;
  return <span className={`pw-src ${sp ? 'sp' : 'yt'}`}><i className={`fab ${sp ? 'fa-spotify' : 'fa-youtube'}`} aria-hidden="true"></i>{sp ? 'Spotify' : 'YouTube'}</span>;
}
