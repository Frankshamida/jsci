'use client';

// The Community Hub's composer: a post, a verse, a prayer request (with "post
// without my name"), a testimony, or - for the pastors and admins - an
// announcement. Up to 10 photos. Joy can help write (the writer edits and
// posts it themselves), and her kindness check asks before a phone number or
// hurtful words go out: it never blocks.

import { useEffect, useRef, useState } from 'react';
import { kindnessCheck, POST_TYPES, withoutPhones } from '@/lib/hub';
import { Avatar } from './HubParts';

const MAX_PHOTOS = 10;
const blank = { type: 'post', text: '', verseRef: '', anon: false };

export default function HubComposer({ viewer, migrated, isStaff, joy, request, onPosted, showToast }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(blank);
  const [verse, setVerse] = useState({ state: 'idle', ref: '', text: '' }); // idle | looking | found | missing
  const [files, setFiles] = useState([]);
  const [previews, setPreviews] = useState([]);
  const [undo, setUndo] = useState(null);
  const [joyBusy, setJoyBusy] = useState(null);
  const [flag, setFlag] = useState(null);
  const [posting, setPosting] = useState(false);
  const textRef = useRef(null);
  const types = migrated ? POST_TYPES.filter((t) => !t.staffOnly || isStaff) : POST_TYPES.slice(0, 1);

  // Opened from elsewhere: the Bible Reader's Share, Joy's thank-you draft.
  useEffect(() => {
    if (!request?.nonce) return;
    setOpen(true);
    setForm({ ...blank, type: types.some((t) => t.key === request.type) ? request.type : 'post', text: request.text || '' });
    setFlag(null);
    setUndo(null);
    setTimeout(() => { textRef.current?.focus({ preventScroll: true }); textRef.current?.closest('.hb-comp')?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 80);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request?.nonce]);

  // Look the verse up as it is typed (word for word, KJV).
  useEffect(() => {
    if (form.type !== 'verse') return undefined;
    const ref = form.verseRef.trim();
    if (!ref || !/\d+\s*:\s*\d+/.test(ref)) { setVerse({ state: 'idle', ref: '', text: '' }); return undefined; }
    setVerse((v) => ({ ...v, state: 'looking' }));
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/community/verse?ref=${encodeURIComponent(ref)}&actorId=${viewer.id}`);
        const d = await r.json();
        setVerse(d.success ? { state: 'found', ref: d.ref, text: d.text } : { state: 'missing', ref: '', text: '', message: d.message });
      } catch { setVerse({ state: 'missing', ref: '', text: '' }); }
    }, 600);
    return () => clearTimeout(t);
  }, [form.type, form.verseRef, viewer.id]);

  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);

  const set = (patch) => { setForm((f) => ({ ...f, ...patch })); setFlag(null); };
  const reset = () => {
    setOpen(false); setForm(blank); setVerse({ state: 'idle', ref: '', text: '' });
    previews.forEach((u) => URL.revokeObjectURL(u)); setFiles([]); setPreviews([]); setUndo(null); setFlag(null);
  };
  const start = (type) => { setOpen(true); set({ type }); setTimeout(() => textRef.current?.focus({ preventScroll: true }), 40); };
  const addFiles = (list) => {
    const picked = [...list].filter((f) => f.type.startsWith('image/')).slice(0, MAX_PHOTOS - files.length);
    if (list.length > picked.length) showToast(`Up to ${MAX_PHOTOS} photos in one post`, 'warning');
    setFiles((f) => [...f, ...picked]);
    setPreviews((p) => [...p, ...picked.map((f) => URL.createObjectURL(f))]);
  };
  const dropFile = (i) => { URL.revokeObjectURL(previews[i]); setFiles((f) => f.filter((_, j) => j !== i)); setPreviews((p) => p.filter((_, j) => j !== i)); };

  const askJoy = async (mode) => {
    if (mode === 'undo') { set({ text: undo }); setUndo(null); return; }
    setJoyBusy(mode);
    try {
      const r = await fetch('/api/community/joy', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actorId: viewer.id, task: 'write', mode, type: form.type, text: [form.text, verse.text && `(${verse.ref}: ${verse.text})`].filter(Boolean).join('\n') }) });
      const d = await r.json();
      if (d.success && d.text) { setUndo(form.text); set({ text: d.text }); } else showToast(d.message || 'Joy could not help just now', 'error');
    } catch { showToast('Joy could not help just now', 'error'); }
    setJoyBusy(null);
  };

  const canPost = !posting && (form.text.trim() || files.length || (form.type === 'verse' && verse.state === 'found'));
  const send = async (flagReason = null) => {
    if (!canPost) return;
    if (form.type === 'verse' && verse.state !== 'found') { showToast('Look up the verse first, like John 3:16', 'warning'); return; }
    if (!flagReason) {
      const f = kindnessCheck(form.text);
      if (f) { setFlag(f); return; }
    }
    setPosting(true);
    const fields = {
      authorId: viewer.id,
      content: form.text.trim(),
      postType: form.type,
      ...(form.type === 'verse' ? { verseRef: verse.ref, verseText: verse.text } : {}),
      ...(form.type === 'prayer' && form.anon ? { isAnonymous: 'true' } : {}),
      ...(flagReason ? { flagReason } : {}),
    };
    try {
      let r;
      if (files.length) {
        const fd = new FormData();
        Object.entries(fields).forEach(([k, v]) => fd.append(k, v));
        files.forEach((f) => fd.append('images', f));
        r = await fetch('/api/community', { method: 'POST', body: fd });
      } else {
        r = await fetch('/api/community', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(fields) });
      }
      const d = await r.json();
      if (!d.success) { showToast(d.message || 'Could not post', 'error'); setPosting(false); return; }
      reset();
      onPosted(d.data);
      showToast(flagReason ? 'Posted. The admins may take a look at it.' : 'Posted to the church family', 'success');
    } catch { showToast('Could not post', 'error'); }
    setPosting(false);
  };

  if (!open) {
    return (
      <section className="hb-card hb-comp">
        <div className="hb-comp-row">
          <Avatar name={viewer.name} picture={viewer.picture} />
          <button type="button" className="hb-fake" onClick={() => start('post')}>Share something with the church family…</button>
        </div>
        <div className={`hb-qtypes ${types.length > 1 ? '' : 'is-one'}`}>
          {/* A label, so the tap opens the photo picker straight away. */}
          <label className="hb-qbtn">
            <i className="fas fa-image is-photo" aria-hidden="true" /><span>Photo</span>
            <input type="file" accept="image/*" multiple hidden onChange={(e) => { if (e.target.files?.length) { addFiles(e.target.files); start('post'); } e.target.value = ''; }} />
          </label>
          {types.filter((t) => ['verse', 'prayer', 'testimony'].includes(t.key)).map((t) => (
            <button key={t.key} type="button" className="hb-qbtn" onClick={() => start(t.key)}><i className={`fas ${t.icon} is-${t.tone}`} aria-hidden="true" /><span>{t.short}</span></button>
          ))}
        </div>
      </section>
    );
  }

  const anon = form.type === 'prayer' && form.anon;
  const info = POST_TYPES.find((t) => t.key === form.type) || POST_TYPES[0];
  return (
    <section className="hb-card hb-comp is-open">
      <div className="hb-comp-row">
        {anon ? <Avatar anon /> : <Avatar name={viewer.name} picture={viewer.picture} />}
        <div><b>{anon ? 'A church member' : viewer.name}</b><br /><span className="hb-mut hb-small">Posting to the church family</span></div>
        <span className="hb-sp" />
        <button type="button" className="hb-x" onClick={reset} aria-label="Close"><i className="fas fa-xmark" /></button>
      </div>
      {types.length > 1 && (
        <div className="hb-types" role="group" aria-label="What kind of post">
          {types.map((t) => (
            <button key={t.key} type="button" aria-pressed={form.type === t.key} onClick={() => set({ type: t.key })}>
              <i className={`fas ${t.icon} is-${t.tone}`} aria-hidden="true" />{t.label}
            </button>
          ))}
        </div>
      )}
      {form.type === 'verse' && (
        <>
          <input className="hb-field" value={form.verseRef} onChange={(e) => set({ verseRef: e.target.value })} placeholder="Look up a verse, e.g. Jeremiah 29:11" aria-label="Verse" autoComplete="off" />
          {verse.state === 'found' && <div className="hb-vprev">{verse.text}<cite>{verse.ref} · KJV</cite></div>}
          {verse.state === 'looking' && <p className="hb-note">Looking it up…</p>}
          {verse.state === 'missing' && <p className="hb-note">{verse.message || 'That verse was not found. Try John 3:16 or Psalm 23:1.'}</p>}
        </>
      )}
      <textarea ref={textRef} value={form.text} onChange={(e) => set({ text: e.target.value })} placeholder={info.placeholder} aria-label="Your post" maxLength={5000} />
      {previews.length > 0 && (
        <div className="hb-thumbs">
          {previews.map((u, i) => (
            <span key={u}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={u} alt="" />
              <button type="button" onClick={() => dropFile(i)} aria-label="Remove photo"><i className="fas fa-xmark" /></button>
            </span>
          ))}
        </div>
      )}
      {form.type === 'prayer' && (
        <label className="hb-check">
          <input type="checkbox" checked={form.anon} onChange={(e) => set({ anon: e.target.checked })} />
          <span>Post without my name<small className="hb-mut">Only the admins can see who it is.</small></span>
        </label>
      )}
      {joy && (
        <div className="hb-jopts">
          {form.text.trim() ? (
            <>
              <button type="button" className="hb-joyb" onClick={() => askJoy('warm')} disabled={!!joyBusy}><i className="fas fa-wand-magic-sparkles" aria-hidden="true" /> {joyBusy === 'warm' ? 'Writing…' : 'Warmer'}</button>
              <button type="button" className="hb-joyb" onClick={() => askJoy('short')} disabled={!!joyBusy}><i className="fas fa-wand-magic-sparkles" aria-hidden="true" /> {joyBusy === 'short' ? 'Writing…' : 'Shorter'}</button>
              {form.type !== 'verse' && <button type="button" className="hb-joyb" onClick={() => askJoy('verse')} disabled={!!joyBusy}><i className="fas fa-wand-magic-sparkles" aria-hidden="true" /> {joyBusy === 'verse' ? 'Finding one…' : 'Add a verse'}</button>}
            </>
          ) : (
            <button type="button" className="hb-joyb" onClick={() => askJoy('draft')} disabled={!!joyBusy}><i className="fas fa-wand-magic-sparkles" aria-hidden="true" /> {joyBusy === 'draft' ? 'Writing…' : 'Help me write'}</button>
          )}
          {undo != null && <button type="button" className="hb-lnk" onClick={() => askJoy('undo')}><i className="fas fa-rotate-left" aria-hidden="true" /> Undo</button>}
        </div>
      )}
      {flag && (
        <div className={`hb-flag ${flag.care ? 'is-care' : ''}`} role="alert">
          <b><i className="fas fa-wand-magic-sparkles" aria-hidden="true" /> Joy: {flag.title}</b>
          <span>{flag.text}</span>
          <div className="hb-row">
            {flag.fix && <button type="button" className="hb-btn is-sm is-primary" onClick={() => { set({ text: withoutPhones(form.text) }); }}>{flag.fix}</button>}
            <button type="button" className="hb-btn is-sm" onClick={() => textRef.current?.focus()}>Edit it</button>
            <button type="button" className="hb-btn is-sm" onClick={() => send(flag.reason)}>Post anyway</button>
          </div>
        </div>
      )}
      <div className="hb-row">
        {files.length < MAX_PHOTOS && (
          <label className="hb-btn is-sm"><i className="fas fa-image" aria-hidden="true" /> Add photos
            <input type="file" accept="image/*" multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
          </label>
        )}
        <span className="hb-kline"><i className="fas fa-shield-heart" aria-hidden="true" /> Keep it kind and true</span>
        <span className="hb-sp" />
        <button type="button" className="hb-btn is-primary" onClick={() => send()} disabled={!canPost}>
          <i className="fas fa-paper-plane" aria-hidden="true" /> {posting ? 'Posting…' : 'Post'}
        </button>
      </div>
    </section>
  );
}
