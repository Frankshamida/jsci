'use client';

// Small pieces the Community Hub is built from: faces, the reaction button
// and its picker, the photo collage and viewer, and the modals (who reacted,
// a member's profile). See CommunityHub.jsx.

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ReactionIcon, REACTION_TYPES } from '@/components/community/ReactionIcon';
import { avatarColor, initialsOf, REACTION_LABELS, typeInfo } from '@/lib/hub';

// ---- A face: their picture, else their initials on a colour of their own ----
export function Avatar({ name, picture, size = 'md', anon = false, icon = null, className = '' }) {
  if (anon) return <span className={`hb-av hb-av-${size} is-anon ${className}`} aria-hidden="true"><i className="fas fa-hands-praying" /></span>;
  if (icon) return <span className={`hb-av hb-av-${size} is-icon ${className}`} aria-hidden="true"><i className={`fas ${icon}`} /></span>;
  if (picture) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className={`hb-av hb-av-${size} ${className}`} src={picture} alt="" aria-hidden="true" loading="lazy" />;
  }
  return <span className={`hb-av hb-av-${size} ${className}`} style={{ background: avatarColor(name) }} aria-hidden="true">{initialsOf(name)}</span>;
}

/** A few faces overlapping, for "who is praying" and "who sent wishes". */
export function FaceStack({ people = [], max = 5 }) {
  return (
    <span className="hb-stack" aria-hidden="true">
      {people.slice(0, max).map((p, i) => <Avatar key={p.id || i} name={p.name} picture={p.picture} size="xs" />)}
    </span>
  );
}

export function TypePill({ type }) {
  if (!type || type === 'post') return null;
  const t = typeInfo(type);
  return <span className={`hb-tp is-${t.tone}`}><i className={`fas ${t.icon}`} aria-hidden="true" />{t.label}</span>;
}

// ---- React: tap for Love (or to take yours back); hold, or rest the mouse, for all three ----
export function ReactButton({ mine, onPick, dark, disabled = false }) {
  const [open, setOpen] = useState(false);
  const [pop, setPop] = useState(false);
  const wrap = useRef(null);
  const holdT = useRef(null);
  const hoverT = useRef(null);
  const held = useRef(false);

  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (!wrap.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  useEffect(() => () => { clearTimeout(holdT.current); clearTimeout(hoverT.current); }, []);

  const pick = (type) => {
    setOpen(false);
    if (type !== mine) { setPop(true); setTimeout(() => setPop(false), 450); }
    onPick(type);
  };
  const press = () => { held.current = false; clearTimeout(holdT.current); holdT.current = setTimeout(() => { held.current = true; setOpen(true); }, 450); };
  const release = () => clearTimeout(holdT.current);

  return (
    <div
      className="hb-rwrap"
      ref={wrap}
      onPointerEnter={(e) => { if (e.pointerType !== 'mouse' || disabled) return; clearTimeout(hoverT.current); hoverT.current = setTimeout(() => setOpen(true), 600); }}
      onPointerLeave={(e) => { if (e.pointerType !== 'mouse') return; clearTimeout(hoverT.current); hoverT.current = setTimeout(() => setOpen(false), 350); }}
    >
      {open && (
        <div className="hb-pick" role="menu" aria-label="Reactions">
          {REACTION_TYPES.map((t) => (
            <button key={t} type="button" role="menuitemradio" aria-checked={mine === t} title={REACTION_LABELS[t]} aria-label={REACTION_LABELS[t]} onClick={() => pick(t)}>
              <ReactionIcon type={t} dark={dark} active size={32} />
            </button>
          ))}
        </div>
      )}
      <button
        type="button"
        className={`hb-act ${mine ? `is-on is-${mine}` : ''}`}
        disabled={disabled}
        onPointerDown={press}
        onPointerUp={release}
        onPointerCancel={release}
        onContextMenu={(e) => e.preventDefault()}
        onClick={() => { if (held.current) { held.current = false; return; } pick(mine || 'heart'); }}
        aria-label={mine ? `${REACTION_LABELS[mine]}. Tap to take it back` : 'React with Love. Hold for more'}
      >
        {mine ? <ReactionIcon type={mine} dark={dark} active size={21} className={pop ? 'hb-pop' : ''} /> : <i className="far fa-heart" aria-hidden="true" />}
        <span>{mine ? REACTION_LABELS[mine] : 'React'}</span>
      </button>
    </div>
  );
}

/** The faces of the reactions on a post, and how many: opens who reacted. */
export function ReactionSummary({ counts, mine, dark, onOpen }) {
  const total = counts?.total || 0;
  if (!total) return <span />;
  const types = REACTION_TYPES.filter((t) => (counts[t] || 0) > 0).sort((a, b) => counts[b] - counts[a]);
  const text = mine ? (total > 1 ? `You and ${total - 1} other${total > 2 ? 's' : ''}` : 'You') : String(total);
  const inner = (
    <>
      <span className="hb-rbadges">{types.map((t) => <span key={t} className="hb-rb"><ReactionIcon type={t} dark={dark} active size={18} /></span>)}</span>
      {text}
    </>
  );
  return onOpen ? <button type="button" className="hb-rsum-btn" onClick={onOpen}>{inner}</button> : <span className="hb-rsum-btn">{inner}</span>;
}

// ---- Photos ----
export function Collage({ images, onOpen }) {
  const list = images || [];
  if (!list.length) return null;
  const n = Math.min(list.length, 5);
  return (
    <div className={`hb-collage c${n}`}>
      {list.slice(0, 5).map((img, i) => (
        <button key={img.id || i} type="button" className="hb-ci" onClick={() => onOpen(i)} aria-label={`Open photo ${i + 1} of ${list.length}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={img.delivery_url} alt={img.file_name || 'Photo'} loading="lazy" />
          {i === 4 && list.length > 5 && <span className="hb-more">+{list.length - 5}</span>}
        </button>
      ))}
    </div>
  );
}

// ---- A layer over the page (portal), closed by Esc or a click outside ----
function useEscape(onClose, on = true) {
  useEffect(() => {
    if (!on) return undefined;
    const key = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', key); document.body.style.overflow = prev; };
  }, [onClose, on]);
}

export function Modal({ title, onClose, children, wide = false, dark = false }) {
  useEscape(onClose);
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className={`hb-ov ${dark ? 'is-dark' : ''}`} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`hb-mbox ${wide ? 'is-wide' : ''}`} role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined}>
        <div className="hb-mhead"><h3>{title}</h3><button type="button" className="hb-x" onClick={onClose} aria-label="Close"><i className="fas fa-xmark" /></button></div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function Lightbox({ post, index, onIndex, onClose }) {
  const imgs = post?.images || [];
  useEscape(onClose, !!post);
  useEffect(() => {
    if (!post) return undefined;
    const key = (e) => {
      if (e.key === 'ArrowRight') onIndex((index + 1) % imgs.length);
      if (e.key === 'ArrowLeft') onIndex((index - 1 + imgs.length) % imgs.length);
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [post, index, imgs.length, onIndex]);
  if (!post || !imgs.length || typeof document === 'undefined') return null;
  const img = imgs[index] || imgs[0];
  return createPortal(
    <div className="hb-lb" role="dialog" aria-modal="true" aria-label="Photo viewer">
      <div className="hb-lb-top">
        <span>{post.author_name} · {index + 1} of {imgs.length}</span>
        <button type="button" className="hb-x is-light" onClick={onClose} aria-label="Close"><i className="fas fa-xmark" /></button>
      </div>
      <div className="hb-lb-img" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={img.delivery_url} alt={img.file_name || 'Photo'} />
        {imgs.length > 1 && (
          <>
            <button type="button" className="hb-lb-nav is-l" onClick={() => onIndex((index - 1 + imgs.length) % imgs.length)} aria-label="Previous photo"><i className="fas fa-chevron-left" /></button>
            <button type="button" className="hb-lb-nav is-r" onClick={() => onIndex((index + 1) % imgs.length)} aria-label="Next photo"><i className="fas fa-chevron-right" /></button>
          </>
        )}
      </div>
      {post.content ? <div className="hb-lb-cap">{post.content}</div> : <div />}
    </div>,
    document.body,
  );
}

// ---- Who reacted: All, Love, Fire, Praise ----
export function WhoReacted({ postId, dark, onClose }) {
  const [state, setState] = useState({ loading: true, data: [], counts: {} });
  const [tab, setTab] = useState('all');
  useEffect(() => {
    let alive = true;
    fetch(`/api/community/like?postId=${postId}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => { if (alive) setState({ loading: false, data: d.data || [], counts: d.counts || {} }); })
      .catch(() => { if (alive) setState({ loading: false, data: [], counts: {} }); });
    return () => { alive = false; };
  }, [postId]);
  const list = tab === 'all' ? state.data : state.data.filter((r) => r.reactionType === tab);
  return (
    <Modal title="Reactions" onClose={onClose} dark={dark}>
      <div className="hb-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'all'} onClick={() => setTab('all')}>All {state.data.length || ''}</button>
        {REACTION_TYPES.filter((t) => state.counts[t]).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
            <ReactionIcon type={t} dark={dark} active size={18} /> {state.counts[t]}
          </button>
        ))}
      </div>
      <div className="hb-mlist">
        {state.loading ? <p className="hb-mut">Loading…</p> : list.length === 0 ? <p className="hb-mut">No reactions yet.</p> : list.map((r) => (
          <div key={`${r.userId}-${r.reactionType}`} className="hb-mrow">
            <Avatar name={r.name} picture={r.picture} size="sm" />
            <b>{r.name}</b>
            <ReactionIcon type={r.reactionType} dark={dark} active size={20} />
          </div>
        ))}
      </div>
    </Modal>
  );
}

// ---- A member's profile (no email, nothing private) ----
export function ProfileCard({ person, dark, onClose, onMessage }) {
  const [info, setInfo] = useState(null);
  useEffect(() => {
    let alive = true;
    if (!person?.id) return undefined;
    fetch(`/api/profile/update?userId=${person.id}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => { if (alive) setInfo(d.success ? d.data : {}); })
      .catch(() => { if (alive) setInfo({}); });
    return () => { alive = false; };
  }, [person?.id]);
  const picture = person?.picture || info?.profile_picture || null;
  return (
    <Modal title="Profile" onClose={onClose} dark={dark}>
      <div className="hb-prof">
        <Avatar name={person.name} picture={picture} size="xl" />
        <h4>{person.name}</h4>
        <p className="hb-mut">{person.label || info?.ministry || info?.role || 'Church member'}</p>
        {info?.life_verse && <p className="hb-prof-verse"><i className="fas fa-book-bible" aria-hidden="true" /> Life verse: {info.life_verse}</p>}
        {onMessage && <button type="button" className="hb-btn is-primary" onClick={() => { onClose(); onMessage(); }}><i className="fas fa-message" aria-hidden="true" /> Message {person.name.split(' ')[0]}</button>}
      </div>
    </Modal>
  );
}
