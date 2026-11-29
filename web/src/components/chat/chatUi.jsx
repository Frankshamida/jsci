'use client';

// Small pieces the chat screens share: pictures, the moving Joy, and the
// "what's this message" line used in lists and replies.

import { useEffect, useState } from 'react';
import { initials, nameHue, groupLook } from '@/lib/chat';

export const JOY_MOVING = '/assets/Joy_Mascot.webp';
export const JOY_STILL = '/assets/Joy_Mascot_still.webp';

/** Joy's picture: the moving one, or the still one for people who turn motion off. */
export function useJoySrc() {
  const [src, setSrc] = useState(JOY_MOVING);
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const set = () => setSrc(mq?.matches ? JOY_STILL : JOY_MOVING);
    set();
    mq?.addEventListener?.('change', set);
    return () => mq?.removeEventListener?.('change', set);
  }, []);
  return src;
}

export function JoyFace({ size = 72, className = '' }) {
  const src = useJoySrc();
  return (
    <span className={`ch-joy ${className}`} style={{ width: size, height: size }} aria-hidden="true">
      <img src={src} alt="" width={size} height={size} decoding="async" />
    </span>
  );
}

/** A person's picture (or initials), with the online dot and the birthday cake. */
export function Avatar({ person, size = 44, dot = false, ring = '' }) {
  const name = person?.name || [person?.firstname, person?.lastname].filter(Boolean).join(' ');
  const pic = person?.profile_picture || person?.picture;
  return (
    <span className={`ch-avw${ring ? ` ring-${ring}` : ''}`} style={{ width: size, height: size }}>
      {pic ? (
        <img className="ch-av" src={pic} alt="" referrerPolicy="no-referrer" style={{ width: size, height: size }} />
      ) : (
        <span className="ch-av" style={{ width: size, height: size, '--h': nameHue(person?.id || name), fontSize: Math.round(size * 0.34) }} aria-hidden="true">{initials(name)}</span>
      )}
      {dot && <i className={`ch-dot${person?.is_online ? ' on' : ''}`} aria-hidden="true"></i>}
      {person?.birthday_today && size >= 40 && <i className="ch-cake" aria-hidden="true"><i className="fas fa-cake-candles"></i></i>}
    </span>
  );
}

export function GroupAvatar({ groupKey, size = 44 }) {
  const look = groupLook(groupKey);
  return (
    <span className="ch-gav" style={{ width: size, height: size, '--h': look.hue, fontSize: Math.round(size * 0.42), borderRadius: Math.round(size * 0.3) }} aria-hidden="true">
      <i className={`fas ${look.icon}`}></i>
    </span>
  );
}

export const personName = (p) => p?.name || [p?.firstname, p?.lastname].filter(Boolean).join(' ') || 'A member';

/** One line describing a message: for replies and the report form. */
export function messageLine(m) {
  if (!m) return '';
  if (m.is_unsent) return 'Message unsent';
  if (m.kind === 'hub') return `Community Hub post by ${m.meta?.author || 'a member'}`;
  if (m.kind === 'verse') return m.meta?.ref || 'A verse';
  if (m.kind === 'poll') return `Poll: ${m.meta?.q || ''}`;
  return m.content || '';
}

/** Text with @mentions picked out. */
export function withMentions(text, myFirst) {
  const parts = String(text || '').split(/(@[\p{L}\d_]+)/u);
  return parts.map((p, i) => (p.startsWith('@') && p.length > 1
    ? <span key={i} className={`ch-mention${myFirst && p.slice(1).toLowerCase() === myFirst.toLowerCase() ? ' me' : ''}`}>{p}</span>
    : p));
}
