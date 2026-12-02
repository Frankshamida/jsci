'use client';

// "Celebrating today": one card for all of the day's celebrants, each with a
// verse. Everyone can react (Love, Fire, Praise, like any post) and send a
// wish - a ready one in one tap, or their own words with an emoji, or one Joy
// suggests. Wishes are saved with the Birthday Greetings, so the celebrant
// reads every one, even after today, and can thank everyone in one post.

import { useEffect, useRef, useState } from 'react';
import { QUICK_WISHES, WISH_EMOJI, ago } from '@/lib/hub';
import { Avatar, FaceStack, Modal, ReactButton, ReactionSummary } from './HubParts';

export default function HubBirthday({ celebrants, today, viewer, dark, joy, canReact, sel, onSel, focusNonce, onReact, onWish, onThanks, showToast }) {
  const c = celebrants[Math.min(sel, celebrants.length - 1)];
  const [text, setText] = useState('');
  const [emoji, setEmoji] = useState('🎂');
  const [list, setList] = useState(false);
  const [sugg, setSugg] = useState(null); // null | 'loading' | [..]
  const [sending, setSending] = useState(false);
  const [inbox, setInbox] = useState(null); // null | 'loading' | [...]
  const inputRef = useRef(null);

  useEffect(() => { setText(''); setList(false); setSugg(null); }, [c?.id]);
  useEffect(() => { if (focusNonce) setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 120); }, [focusNonce]);
  if (!c) return null;

  const dayLabel = new Date(`${today}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' });
  const send = async (message) => {
    const m = String(message || '').trim();
    if (!m) { inputRef.current?.focus(); return; }
    setSending(true);
    const ok = await onWish(c, m, emoji);
    setSending(false);
    if (ok) { setText(''); setSugg(null); }
  };
  const suggest = async () => {
    if (Array.isArray(sugg)) { setSugg(null); return; }
    setSugg('loading');
    try {
      const r = await fetch('/api/community/joy', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actorId: viewer.id, task: 'wishes', celebrantId: c.id }) });
      const d = await r.json();
      if (d.success) setSugg(d.wishes); else { setSugg(null); showToast(d.message || 'Joy could not think of a wish just now', 'error'); }
    } catch { setSugg(null); showToast('Joy could not think of a wish just now', 'error'); }
  };
  const openInbox = async () => {
    setInbox('loading');
    try {
      const r = await fetch(`/api/community/birthday?celebrantId=${viewer.id}&userId=${viewer.id}`, { cache: 'no-store' });
      const d = await r.json();
      setInbox(d.success ? d.data : []);
      // Read now: the Announcements' "My Birthday Greetings" stops counting them.
      fetch('/api/birthday-greetings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ celebrant_user_id: viewer.id }) }).catch(() => {});
    } catch { setInbox([]); }
  };

  let panel;
  if (c.isMe) {
    panel = (
      <>
        <div className="hb-mybday">
          <b>It&apos;s your birthday, {c.first}! 🎂</b>
          <span>{c.wishCount ? `${c.wishCount} ${c.wishCount === 1 ? 'person' : 'people'} from the church family sent you wishes today.` : 'Your church family is celebrating you today.'}</span>
          <div className="hb-row">
            <button type="button" className="hb-btn is-light" onClick={openInbox}><i className="fas fa-gift" aria-hidden="true" /> Read your wishes</button>
            {/* Drafting needs an account that can post (onThanks is null otherwise). */}
            {joy && onThanks && <button type="button" className="hb-btn is-ghost" onClick={() => onThanks(c.wishCount)}><i className="fas fa-wand-magic-sparkles" aria-hidden="true" /> Draft a thank-you</button>}
          </div>
        </div>
        <p className="hb-bverse">Your verse today: “{c.verse.verse}” <cite>{c.verse.ref}</cite></p>
      </>
    );
  } else {
    panel = (
      <>
        <h3 className="hb-bname">Happy birthday, {c.first}!</h3>
        <p className="hb-bverse">“{c.verse.verse}” <cite>{c.verse.ref}</cite></p>
        <div className="hb-wishes">
          {c.senders?.length > 0 && <FaceStack people={c.senders} />}
          <span>{c.wishCount} wish{c.wishCount === 1 ? '' : 'es'} from the church family</span>
          {c.wishes.length > 0 && <button type="button" className="hb-lnk" onClick={() => setList((l) => !l)}>{list ? 'Hide' : 'See them'}</button>}
        </div>
        {list && (
          <div className="hb-wlist">
            {c.wishes.map((w) => (
              <div key={w.id} className="hb-wl"><Avatar name={w.sender_name} picture={w.sender_picture} size="sm" /><div><b>{w.sender_name} {w.emoji}</b>{w.message}<small className="hb-mut"> · {ago(w.created_at)}</small></div></div>
            ))}
          </div>
        )}
        {c.iWished ? (
          <div className="hb-sent"><i className="fas fa-check" aria-hidden="true" /> Your wish is in {c.first}&apos;s birthday inbox.</div>
        ) : (
          <>
            <div className="hb-qw">
              {QUICK_WISHES(c.first).map((q) => <button key={q} type="button" onClick={() => send(q)} disabled={sending}>{q}</button>)}
            </div>
            <div className="hb-win">
              <input ref={inputRef} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); send(text); } }} placeholder={`Write your own wish for ${c.first}…`} aria-label={`Your wish for ${c.first}`} maxLength={500} />
              <button type="button" className="hb-btn is-primary" onClick={() => send(text)} disabled={sending}><i className="fas fa-paper-plane" aria-hidden="true" /> Send</button>
            </div>
            <div className="hb-row">
              <div className="hb-emo" role="group" aria-label="Emoji">
                {WISH_EMOJI.map((e) => <button key={e} type="button" aria-pressed={emoji === e} onClick={() => setEmoji(e)} aria-label={e}>{e}</button>)}
              </div>
              <span className="hb-sp" />
              {joy && <button type="button" className="hb-joyb" onClick={suggest}><i className="fas fa-wand-magic-sparkles" aria-hidden="true" /> {sugg === 'loading' ? 'Thinking…' : 'Help me write'}</button>}
            </div>
            {Array.isArray(sugg) && (
              <div className="hb-sugs">
                {sugg.map((s) => <button key={s} type="button" onClick={() => { setText(s); setSugg(null); setTimeout(() => inputRef.current?.focus(), 30); }}>{s}</button>)}
              </div>
            )}
          </>
        )}
        <p className="hb-note"><i className="fas fa-gift" aria-hidden="true" /> Wishes go to {c.first}&apos;s birthday inbox and stay there after today.</p>
      </>
    );
  }

  return (
    <article className="hb-card hb-post hb-bday" id="hb-post-bday">
      <div className="hb-bh"><b><i className="fas fa-cake-candles" aria-hidden="true" /> Celebrating today</b><span className="hb-mut hb-small">{dayLabel}</span></div>
      {celebrants.length > 1 && (
        <div className="hb-cels" role="tablist" aria-label="Today's celebrants">
          {celebrants.map((p, i) => (
            <button key={p.id} type="button" role="tab" className="hb-cel" aria-selected={i === sel} onClick={() => onSel(i)}>
              <span className="hb-ring"><Avatar name={p.name} picture={p.picture} size="lg" /></span>
              <b>{p.name}</b>
              <small>{p.ministry ? `${p.ministry} · ` : ''}{p.wishCount} wish{p.wishCount === 1 ? '' : 'es'}</small>
            </button>
          ))}
        </div>
      )}
      {celebrants.length === 1 && (
        <div className="hb-cel1"><span className="hb-ring is-on"><Avatar name={c.name} picture={c.picture} size="lg" /></span><div><b>{c.name}</b><small className="hb-mut">{c.ministry}</small></div></div>
      )}
      <div className="hb-bpanel">{panel}</div>
      <div className="hb-rsum">
        <ReactionSummary counts={c.reactionCounts} mine={c.myReaction} dark={dark} />
        <span>{c.wishCount} wish{c.wishCount === 1 ? '' : 'es'}</span>
      </div>
      {!c.isMe && (
        <div className="hb-acts is-two">
          <ReactButton mine={c.myReaction} dark={dark} disabled={!canReact} onPick={(t) => onReact(c, t)} />
          <button type="button" className="hb-act" onClick={() => { if (c.iWished) showToast(`Your wish is already in ${c.first}'s birthday inbox`, 'info'); else inputRef.current?.focus(); }}><i className="fas fa-gift" aria-hidden="true" /><span>Send a wish</span></button>
        </div>
      )}
      {inbox !== null && (
        <Modal title={`Your ${Array.isArray(inbox) ? inbox.length : ''} birthday wishes`} onClose={() => setInbox(null)} dark={dark}>
          <div className="hb-wlist is-tall">
            {inbox === 'loading' ? <p className="hb-mut">Loading…</p> : inbox.length === 0 ? <p className="hb-mut">No wishes yet today. They will be here as they come in.</p> : inbox.map((w) => (
              <div key={w.id} className="hb-wl"><Avatar name={w.sender_name} picture={w.sender_picture} size="sm" /><div><b>{w.sender_name} {w.emoji}</b>{w.message}</div></div>
            ))}
          </div>
          {joy && Array.isArray(inbox) && inbox.length > 0 && (
            <>
              <div className="hb-jsum"><i className="fas fa-wand-magic-sparkles" aria-hidden="true" /><span><b>Joy:</b> want to thank everyone at once? I can draft a thank-you post for you to edit.</span></div>
              <div className="hb-row"><span className="hb-sp" /><button type="button" className={`hb-btn ${onThanks ? '' : 'is-primary'}`} onClick={() => setInbox(null)}>Close</button>{onThanks && <button type="button" className="hb-btn is-primary" onClick={() => { setInbox(null); onThanks(inbox.length); }}><i className="fas fa-wand-magic-sparkles" aria-hidden="true" /> Draft a thank-you</button>}</div>
            </>
          )}
        </Modal>
      )}
    </article>
  );
}
