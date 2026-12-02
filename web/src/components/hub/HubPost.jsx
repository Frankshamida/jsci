'use client';

// One post in the Community Hub's feed: who wrote it, what kind it is, its
// words, verse, event or photos, and one tidy action bar (React, or "I'm
// praying" on a prayer request · Comment · Message). The two newest comments
// show; the rest open on tap. Long threads get Joy's one-line summary.

import { useEffect, useRef, useState } from 'react';
import { ago, typeOf } from '@/lib/hub';
import { Avatar, Collage, ReactButton, ReactionSummary, TypePill } from './HubParts';

const eventDay = (iso) => (iso ? new Date(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Asia/Manila' }) : '');
const seatsLine = (ev) => {
  if (!ev.open) return ev.registered ? `Registration closed · ${ev.registered} registered` : 'Registration closed';
  if (ev.slotsLeft != null && ev.max) return `${ev.slotsLeft} of ${ev.max} seats left`;
  return 'Registration is open';
};
export const openEvent = (ev) => { if (ev?.slug) window.open(`/events/${ev.slug}`, '_blank', 'noopener'); };

export default function HubPost({
  post, viewer, dark, isNew, canReact, canPin, joy,
  onReact, onPray, onPhotos, onWho, onProfile, onMessage, onPin, onDelete, onReport, onSaved, onCommentCount, showToast, askConfirm,
  onOpenEvent = null,
}) {
  // Inside the dashboard the event opens in Events; elsewhere its public page.
  const goEvent = (ev) => (onOpenEvent && ev?.id ? onOpenEvent(ev) : openEvent(ev));
  const type = typeOf(post);
  const anon = !!post.is_anonymous && !post.author_id && !post.mine;
  const own = !!post.mine;
  const isEvent = type === 'event';
  const [menu, setMenu] = useState(false);
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const [comments, setComments] = useState(null);
  const [input, setInput] = useState('');
  const [summary, setSummary] = useState(post.joy_summary && post.joy_summary_count === post.commentCount ? post.joy_summary : null);
  const [prayer, setPrayer] = useState(null); // 'loading' | text
  const [editing, setEditing] = useState(null); // { text, remove: [], files: [], previews: [] }
  const [saving, setSaving] = useState(false);
  const [editC, setEditC] = useState(null); // { id, text }
  const menuRef = useRef(null);
  const inputRef = useRef(null);
  const asked = useRef(false);

  useEffect(() => {
    if (!menu) return undefined;
    const away = (e) => { if (!menuRef.current?.contains(e.target)) setMenu(false); };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [menu]);

  // ---- Comments ----
  const loadComments = async () => {
    try {
      const r = await fetch(`/api/community/comments?postId=${post.id}&userId=${viewer.id}`, { cache: 'no-store' });
      const d = await r.json();
      if (d.success) { setComments(d.data || []); onCommentCount(post.id, (d.data || []).length); }
    } catch { setComments((c) => c || []); }
  };
  const toggleComments = () => {
    const next = !open;
    setOpen(next);
    if (next) {
      loadComments();
      setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 60);
      // Joy's line over a long thread, once per post per visit.
      if (joy && post.commentCount >= 6 && !summary && !asked.current) {
        asked.current = true;
        fetch('/api/community/joy', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actorId: viewer.id, task: 'summary', postId: post.id }) })
          .then((r) => r.json()).then((d) => { if (d.success && d.summary) setSummary(d.summary); }).catch(() => {});
      }
    }
  };
  const sendComment = async () => {
    const content = input.trim();
    if (!content) return;
    setInput('');
    try {
      const r = await fetch('/api/community/comments', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ postId: post.id, authorId: viewer.id, authorName: viewer.name, content }) });
      const d = await r.json();
      if (!d.success) { setInput(content); showToast(d.message || 'Could not add the comment', 'error'); return; }
      setAll(true);
      loadComments();
    } catch { setInput(content); showToast('Could not add the comment', 'error'); }
  };
  const likeComment = async (c) => {
    setComments((list) => list.map((x) => (x.id === c.id ? { ...x, liked: !x.liked, likeCount: (x.likeCount || 0) + (x.liked ? -1 : 1) } : x)));
    try {
      const r = await fetch('/api/community/comments/like', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ commentId: c.id, userId: viewer.id }) });
      if (!r.ok) loadComments();
    } catch { loadComments(); }
  };
  const saveComment = async () => {
    if (!editC?.text.trim()) return;
    try {
      const r = await fetch('/api/community/comments', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: editC.id, userId: viewer.id, content: editC.text.trim() }) });
      const d = await r.json();
      if (d.success) { setEditC(null); loadComments(); } else showToast('Could not update the comment', 'error');
    } catch { showToast('Could not update the comment', 'error'); }
  };
  const deleteComment = (c) => askConfirm('Delete this comment?', async () => {
    try {
      const r = await fetch(`/api/community/comments?id=${c.id}&userId=${viewer.id}`, { method: 'DELETE' });
      const d = await r.json();
      if (d.success) loadComments(); else showToast('Could not delete the comment', 'error');
    } catch { showToast('Could not delete the comment', 'error'); }
  });

  // ---- Pray with Joy ----
  const prayWithJoy = async () => {
    if (prayer) { setPrayer(null); return; }
    setPrayer('loading');
    try {
      const r = await fetch('/api/community/joy', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actorId: viewer.id, task: 'pray', postId: post.id }) });
      const d = await r.json();
      if (d.success && d.prayer) setPrayer(d.prayer);
      else { setPrayer(null); showToast(d.message || 'Joy could not write a prayer just now', 'error'); }
    } catch { setPrayer(null); showToast('Joy could not write a prayer just now', 'error'); }
  };

  // ---- Edit ----
  const startEdit = () => { setMenu(false); setEditing({ text: post.content || '', remove: [], files: [], previews: [] }); };
  const cancelEdit = () => { editing?.previews.forEach((u) => URL.revokeObjectURL(u)); setEditing(null); };
  const addEditFiles = (fileList) => {
    const keep = (post.images || []).length - editing.remove.length + editing.files.length;
    const files = [...fileList].filter((f) => f.type.startsWith('image/')).slice(0, Math.max(0, 10 - keep));
    setEditing((e) => ({ ...e, files: [...e.files, ...files], previews: [...e.previews, ...files.map((f) => URL.createObjectURL(f))] }));
  };
  const saveEdit = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      let r;
      if (editing.files.length || editing.remove.length) {
        const fd = new FormData();
        fd.append('id', post.id);
        fd.append('userId', viewer.id);
        fd.append('content', editing.text);
        fd.append('removeImageIds', JSON.stringify(editing.remove));
        editing.files.forEach((f) => fd.append('newImages', f));
        r = await fetch('/api/community', { method: 'PUT', body: fd });
      } else {
        r = await fetch('/api/community', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: post.id, userId: viewer.id, content: editing.text }) });
      }
      const d = await r.json();
      if (d.success) { cancelEdit(); onSaved(); showToast('Post updated', 'success'); } else showToast(d.message || 'Could not update the post', 'error');
    } catch { showToast('Could not update the post', 'error'); }
    setSaving(false);
  };

  const person = anon ? null : { id: post.author_id, name: post.author_name, picture: post.author_picture, label: post.author_label };
  const firstName = String(post.author_name || '').split(' ')[0];
  const nComments = comments ? comments.length : post.commentCount || 0;
  const shown = comments ? (all ? comments : comments.slice(-2)) : [];

  const menuItems = [];
  if (!own && !isEvent && person?.id) menuItems.push({ icon: 'fa-message', label: `Message ${firstName}`, run: () => onMessage(post) });
  if (!isEvent && person?.id) menuItems.push({ icon: 'fa-user', label: 'View profile', run: () => onProfile(person) });
  if (canPin) menuItems.push({ icon: 'fa-thumbtack', label: post.is_pinned ? 'Unpin' : 'Pin to the top', run: () => onPin(post) });
  if (own) {
    menuItems.push({ icon: 'fa-pen', label: 'Edit post', run: startEdit });
    menuItems.push({ icon: 'fa-trash', label: 'Delete post', run: () => onDelete(post), danger: true });
  } else if (!isEvent) {
    menuItems.push({ icon: 'fa-flag', label: 'Report to the admins', run: () => onReport(post) });
  }

  // ---- The third button: Register on an event, Share on your own, else Message ----
  let third = null;
  if (isEvent && post.event) {
    third = <button type="button" className="hb-act" onClick={() => goEvent(post.event)}><i className="fas fa-calendar-check" aria-hidden="true" /><span>{post.event.open ? 'Register' : 'Event page'}</span></button>;
  } else if (own && (post.images || []).length > 0) {
    // The photo page (/community/image/<id>) is what a shared link opens.
    third = (
      <button type="button" className="hb-act" onClick={async () => {
        const url = `${window.location.origin}/community/image/${post.id}`;
        try { if (navigator.share) await navigator.share({ title: 'Community Hub', url }); else { await navigator.clipboard.writeText(url); showToast('Link copied', 'success'); } } catch { /* closed */ }
      }}><i className="fas fa-share-nodes" aria-hidden="true" /><span>Share</span></button>
    );
  } else if (!own && person?.id) {
    third = <button type="button" className="hb-act" onClick={() => onMessage(post)}><i className="far fa-message" aria-hidden="true" /><span>Message</span></button>;
  }

  return (
    <article className={`hb-card hb-post ${isNew ? 'is-new' : ''}`} id={`hb-post-${post.id}`}>
      {post.is_pinned && <div className="hb-pin"><i className="fas fa-thumbtack" aria-hidden="true" /> Pinned by the pastors</div>}
      <div className="hb-ph">
        {isEvent ? <Avatar icon="fa-calendar-days" /> : anon ? <Avatar anon /> : <Avatar name={post.author_name} picture={post.author_picture} />}
        <div className="hb-an">
          {person?.id ? <button type="button" className="hb-name" onClick={() => onProfile(person)}>{post.author_name}</button> : <b className="hb-name">{isEvent ? 'Events' : post.author_name}</b>}
          <small>
            {isNew && <span className="hb-newdot" title="New since your last visit" />}
            {anon ? 'Prayer request' : isEvent ? 'Joyful Sound Church' : post.author_label}
            {(anon || isEvent || post.author_label) ? ' · ' : ''}{ago(post.created_at)}
            {post.is_anonymous && !anon && <span className="hb-tp is-prayer" title="Posted without a name: only the admins see who it is"><i className="fas fa-eye-slash" aria-hidden="true" />No name shown</span>}
            <TypePill type={type} />
          </small>
        </div>
        {menuItems.length > 0 && (
          <div className="hb-menuwrap" ref={menuRef}>
            <button type="button" className="hb-x" onClick={() => setMenu((m) => !m)} aria-label="More" aria-expanded={menu}><i className="fas fa-ellipsis" /></button>
            {menu && (
              <div className="hb-menu" role="menu">
                {menuItems.map((m) => (
                  <button key={m.label} type="button" role="menuitem" className={m.danger ? 'is-danger' : ''} onClick={() => { setMenu(false); m.run(); }}>
                    <i className={`fas ${m.icon}`} aria-hidden="true" />{m.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {editing ? (
        <div className="hb-edit">
          <textarea value={editing.text} onChange={(e) => setEditing((x) => ({ ...x, text: e.target.value }))} rows={4} aria-label="Edit your post" />
          {((post.images || []).length > 0 || editing.previews.length > 0) && (
            <div className="hb-thumbs">
              {(post.images || []).filter((img) => !editing.remove.includes(img.id)).map((img) => (
                <span key={img.id}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={img.delivery_url} alt="" />
                  <button type="button" onClick={() => setEditing((x) => ({ ...x, remove: [...x.remove, img.id] }))} aria-label="Remove photo"><i className="fas fa-xmark" /></button>
                </span>
              ))}
              {editing.previews.map((u, i) => (
                <span key={u}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={u} alt="" />
                  <button type="button" onClick={() => setEditing((x) => { URL.revokeObjectURL(u); return { ...x, files: x.files.filter((_, j) => j !== i), previews: x.previews.filter((_, j) => j !== i) }; })} aria-label="Remove photo"><i className="fas fa-xmark" /></button>
                </span>
              ))}
            </div>
          )}
          <div className="hb-row">
            <label className="hb-btn is-sm"><i className="fas fa-image" aria-hidden="true" /> Add photos<input type="file" accept="image/*" multiple hidden onChange={(e) => { addEditFiles(e.target.files); e.target.value = ''; }} /></label>
            <span className="hb-sp" />
            <button type="button" className="hb-btn is-sm" onClick={cancelEdit}>Cancel</button>
            <button type="button" className="hb-btn is-sm is-primary" onClick={saveEdit} disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
          </div>
        </div>
      ) : (
        <>
          {post.content && !isEvent && <div className="hb-pb">{post.content}</div>}
          {type === 'verse' && post.verse_text && (
            <div className="hb-vcard"><q>{post.verse_text}</q><cite>{post.verse_ref} · KJV</cite></div>
          )}
          {isEvent && (
            <>
              <div className="hb-pb">{post.event?.open ? 'Registration is open. Groups and families can register together in one form.' : post.content}</div>
              {post.event && (
                <div className="hb-evp">
                  <div className="hb-evp-art">
                    {post.event.image
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={post.event.image} alt="" loading="lazy" />
                      : <span className="hb-evp-ph"><i className="fas fa-calendar-days" aria-hidden="true" />{post.event.title}</span>}
                  </div>
                  <div className="hb-evb">
                    <div>
                      <b>{post.event.title}</b>
                      <small>{eventDay(post.event.date)}{post.event.place ? ` · ${post.event.place}` : ''}</small>
                      <span className={`hb-seats ${post.event.open ? '' : 'is-closed'}`}>{seatsLine(post.event)}</span>
                    </div>
                    <button type="button" className="hb-btn is-primary" onClick={() => goEvent(post.event)}>{post.event.open ? 'Register' : 'Open'}</button>
                  </div>
                </div>
              )}
            </>
          )}
          {!isEvent && <Collage images={post.images} onOpen={(i) => onPhotos(post, i)} />}
        </>
      )}

      {type === 'prayer' && (
        <>
          <div className="hb-praying">
            <i className="fas fa-hands-praying" aria-hidden="true" />
            <span>{post.prayingCount ? `${post.prayingCount} ${post.prayingCount === 1 ? 'person is' : 'people are'} praying${post.iPray ? ', you too' : ''}` : 'Be the first to pray'}</span>
            <span className="hb-sp" />
            {joy && <button type="button" className="hb-joyb" onClick={prayWithJoy}><i className="fas fa-wand-magic-sparkles" aria-hidden="true" /> Pray with Joy</button>}
          </div>
          {prayer && (
            <div className="hb-prayer-box">
              <b>A prayer you can pray</b>
              <span>{prayer === 'loading' ? 'Joy is writing a prayer…' : prayer}</span>
              {prayer !== 'loading' && (
                <div className="hb-row">
                  <button type="button" className="hb-btn is-sm is-primary" onClick={() => { if (!post.iPray) onPray(post); setPrayer(null); }}>{post.iPray ? 'Close' : 'I prayed this'}</button>
                </div>
              )}
            </div>
          )}
        </>
      )}

      <div className="hb-rsum">
        <ReactionSummary counts={post.reactionCounts} mine={post.myReaction} dark={dark} onOpen={() => onWho(post)} />
        {nComments > 0 && <button type="button" className="hb-rsum-btn" onClick={toggleComments}>{nComments} comment{nComments > 1 ? 's' : ''}</button>}
      </div>
      <div className={`hb-acts ${third ? '' : 'is-two'}`}>
        {type === 'prayer'
          ? <button type="button" className={`hb-act ${post.iPray ? 'is-on is-pray' : ''}`} onClick={() => onPray(post)}><i className="fas fa-hands-praying" aria-hidden="true" /><span>{post.iPray ? 'Praying' : "I'm praying"}</span></button>
          : <ReactButton mine={post.myReaction} dark={dark} disabled={!canReact} onPick={(t) => onReact(post, t)} />}
        <button type="button" className="hb-act" onClick={toggleComments}><i className="far fa-comment" aria-hidden="true" /><span>Comment</span></button>
        {third}
      </div>

      {open && (
        <div className="hb-cmts">
          {summary && <div className="hb-jsum"><i className="fas fa-wand-magic-sparkles" aria-hidden="true" /><span><b>Joy:</b> {summary}</span></div>}
          {comments === null && <p className="hb-mut hb-small">Loading comments…</p>}
          {comments && !all && comments.length > 2 && (
            <button type="button" className="hb-lnk" onClick={() => setAll(true)}>View {comments.length - 2} earlier comment{comments.length - 2 > 1 ? 's' : ''}</button>
          )}
          {shown.map((c) => {
            const mineC = c.author_id === viewer.id;
            return (
              <div key={c.id} className="hb-cm">
                <Avatar name={c.author_name} picture={c.author_picture} size="sm" />
                <div>
                  {editC?.id === c.id ? (
                    <div className="hb-cedit">
                      <input value={editC.text} onChange={(e) => setEditC({ ...editC, text: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') saveComment(); if (e.key === 'Escape') setEditC(null); }} aria-label="Edit your comment" autoFocus />
                      <button type="button" className="hb-lnk" onClick={saveComment}>Save</button>
                      <button type="button" className="hb-lnk is-mut" onClick={() => setEditC(null)}>Cancel</button>
                    </div>
                  ) : (
                    <div className="hb-bub"><b>{c.author_name}</b>{c.content}</div>
                  )}
                  <div className="hb-cmeta">
                    <span>{ago(c.created_at)}</span>
                    {canReact && <button type="button" className={c.liked ? 'is-on' : ''} onClick={() => likeComment(c)}>{c.liked ? 'Loved' : 'Love'}{c.likeCount ? ` · ${c.likeCount}` : ''}</button>}
                    {mineC && editC?.id !== c.id && <button type="button" onClick={() => setEditC({ id: c.id, text: c.content })}>Edit</button>}
                    {mineC && <button type="button" onClick={() => deleteComment(c)}>Delete</button>}
                  </div>
                </div>
              </div>
            );
          })}
          <div className="hb-cin">
            <Avatar name={viewer.name} picture={viewer.picture} size="sm" />
            <input ref={inputRef} value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); sendComment(); } }} placeholder="Write a comment…" aria-label="Write a comment" maxLength={1000} />
            <button type="button" className="hb-send" onClick={sendComment} aria-label="Send" disabled={!input.trim()}><i className="fas fa-paper-plane" /></button>
          </div>
        </div>
      )}
    </article>
  );
}
