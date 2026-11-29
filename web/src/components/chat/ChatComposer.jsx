'use client';

// Writing a message: Joy's card (inside this box, never over the chat),
// what you are replying to, quick replies, the + menu (emoji, a verse, a
// Community Hub post, a poll in groups), and the box itself.

import { useEffect, useRef, useState } from 'react';
import { KIND_WORDS, CRISIS_LINE, CHAT_LIMITS } from '@/lib/chat';
import { JoyFace } from './chatUi';

const EMOJI = ['💛', '🙏', '😊', '😂', '🎉', '🔥', '👍', '🙌', '🎸', '🎂', '✨', '🥰', '😢', '🤗', '👏', '✝️'];

/** Joy, when a message has words that could hurt, or words about wanting to die. */
function JoyDock({ flag, mode, name, them, pastor, act }) {
  if (mode === 'better') {
    return (
      <div className="ch-joydock">
        <JoyFace size={64} />
        <div><b>That sounds much better, {name}! 😊</b><p className="tight">Thank you for keeping our chat kind.</p></div>
      </div>
    );
  }
  if (flag === 'abusive') {
    return (
      <div className="ch-joydock" role="alert" id="ch-joydock">
        <JoyFace size={64} />
        <div>
          <b>Let’s keep it kind, {name} 💛</b>
          {mode === 'suggest' ? (
            <>
              <p>Here are kinder ways to say it. Tap one to use it:</p>
              <div className="ch-ja">{KIND_WORDS.map((t) => <button key={t} type="button" className="sug" onClick={() => act.suggest(t)}>{t}</button>)}</div>
            </>
          ) : mode === 'self' ? (
            <p>I highlighted the word that could hurt. Change it and I’ll step aside.</p>
          ) : (
            <>
              <p>That message has words that could hurt {them}. Want help saying it another way?</p>
              <div className="ch-ja">
                <button type="button" onClick={act.kindly}>Help me say it kindly</button>
                <button type="button" className="ghost" onClick={act.selfEdit}>I’ll change it</button>
              </div>
            </>
          )}
          <small><i className="fas fa-lock"></i>Not sent. Only you see this.</small>
        </div>
      </div>
    );
  }
  if (flag === 'harmful') {
    return (
      <div className="ch-joydock care" role="alert" id="ch-joydock">
        <JoyFace size={64} />
        <div>
          <b>{name}, are you okay?</b>
          <p>{mode === 'pray'
            ? `Lord, be close to ${name} right now. Give peace for today, and people who care. Amen. 🙏`
            : 'It sounds like you’re carrying something heavy. You don’t have to carry it alone.'}</p>
          <div className="ch-ja">
            {pastor && <button type="button" className="care" onClick={act.pastor}><i className="fas fa-comment"></i> Talk to {pastor.label}</button>}
            {mode !== 'pray' && <button type="button" className="ghost" onClick={act.pray}>Pray with me</button>}
            <button type="button" className="ghost" onClick={act.sendAnyway}>Send anyway</button>
          </div>
          <small><i className="fas fa-heart"></i>I’ve let our pastors know, so someone can check on you. Only pastors see it.</small>
          <small><i className="fas fa-phone"></i>{CRISIS_LINE}</small>
        </div>
      </div>
    );
  }
  return null;
}

function PollForm({ onSend, onCancel }) {
  const [q, setQ] = useState('');
  const [opts, setOpts] = useState(['', '']);
  const ok = q.trim() && opts.filter((o) => o.trim()).length >= 2;
  return (
    <form className="ch-pollform" onSubmit={(e) => { e.preventDefault(); if (ok) onSend(q.trim(), opts.map((o) => o.trim()).filter(Boolean)); }}>
      <h4>Ask the group</h4>
      <input value={q} onChange={(e) => setQ(e.target.value)} maxLength={CHAT_LIMITS.pollQuestion} placeholder="Which day works for practice?" aria-label="Question" autoFocus />
      {opts.map((o, i) => (
        <input key={i} value={o} maxLength={CHAT_LIMITS.pollOption} placeholder={`Choice ${i + 1}`} aria-label={`Choice ${i + 1}`}
          onChange={(e) => setOpts((all) => all.map((x, j) => (j === i ? e.target.value : x)))} />
      ))}
      <div className="ch-pollform-acts">
        {opts.length < CHAT_LIMITS.pollOptions && <button type="button" className="link" onClick={() => setOpts((all) => [...all, ''])}>+ Add a choice</button>}
        <span />
        <button type="button" className="ghost" onClick={onCancel}>Cancel</button>
        <button type="submit" disabled={!ok}>Send poll</button>
      </div>
    </form>
  );
}

export default function ChatComposer({
  value, setValue, onSend, sending, placeholder, flag, joyMode, joy, reply, onClearReply,
  quick, pop, setPop, verses, hubPosts, loadHubPosts, isGroup, inputRef,
}) {
  const wrapRef = useRef(null);
  // The box grows with what is written, up to a few lines.
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
  }, [value, inputRef]);
  // A click anywhere else closes the + menu.
  useEffect(() => {
    if (!pop) return undefined;
    const close = (e) => { if (!wrapRef.current?.contains(e.target)) setPop(null); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [pop, setPop]);

  const dock = <JoyDock flag={flag} mode={joyMode} {...joy} />;
  const docked = !!(flag || joyMode === 'better');
  const blocked = flag === 'abusive' || flag === 'harmful';

  return (
    <div className="ch-composer" ref={wrapRef}>
      {docked && dock}
      {reply && (
        <div className="ch-rctx"><i className="fas fa-reply"></i><span>Replying to <b>{reply.name}</b>: {reply.text}</span>
          <button type="button" onClick={onClearReply} aria-label="Cancel reply"><i className="fas fa-xmark"></i></button></div>
      )}
      {!docked && quick.length > 0 && (
        <div className="ch-qr" aria-label="Quick replies">
          {quick.map((t) => <button key={t} type="button" onClick={() => { setValue(t); inputRef.current?.focus(); }}>{t}</button>)}
        </div>
      )}
      {pop && (
        <div className="ch-pop">
          {pop === 'tools' && (
            <div className="ch-pick">
              <button type="button" onClick={() => setPop('emoji')}><b>Emoji</b>💛 🙏 😊 🎉 🔥</button>
              <button type="button" onClick={() => setPop('verse')}><b>A verse</b>From the Bible Reader</button>
              <button type="button" onClick={() => { setPop('hub'); loadHubPosts(); }}><b>A Community Hub post</b>Share it into this chat</button>
              {isGroup && <button type="button" onClick={() => setPop('poll')}><b>A poll</b>Ask the group to choose</button>}
            </div>
          )}
          {pop === 'emoji' && (
            <div className="ch-emo">{EMOJI.map((e) => <button key={e} type="button" onClick={() => { setValue(`${value}${e}`); setPop(null); inputRef.current?.focus(); }}>{e}</button>)}</div>
          )}
          {pop === 'verse' && (
            <div className="ch-pick"><h4>Share a verse</h4>
              {verses.map((v) => <button key={v.ref} type="button" onClick={() => { onSend({ kind: 'verse', meta: v }); setPop(null); }}><b>{v.ref}</b>{v.text}</button>)}
            </div>
          )}
          {pop === 'hub' && (
            <div className="ch-pick"><h4>Share a post from the Community Hub</h4>
              {hubPosts === null && <p className="ch-muted">Loading posts…</p>}
              {hubPosts?.length === 0 && <p className="ch-muted">No posts in the Hub yet.</p>}
              {(hubPosts || []).map((h) => (
                <button key={h.id} type="button" onClick={() => {
                  onSend({ kind: 'hub', meta: { postId: h.id, authorId: h.author_id, author: h.author_name, text: String(h.content || '').slice(0, 600), reactions: h.likeCount || 0, comments: h.commentCount || 0 } });
                  setPop(null);
                }}><b>{h.author_name}</b>{String(h.content || '(a photo)').slice(0, 140)}</button>
              ))}
            </div>
          )}
          {pop === 'poll' && <PollForm onCancel={() => setPop(null)} onSend={(q, opts) => { onSend({ kind: 'poll', meta: { q, opts } }); setPop(null); }} />}
        </div>
      )}
      <form className={`ch-iw${flag ? ' flag' : ''}`} onSubmit={(e) => { e.preventDefault(); onSend(); }}>
        <button type="button" className="ch-ib ch-more" aria-label="Add an emoji, a verse, a Hub post or a poll" onClick={() => setPop(pop === 'tools' ? null : 'tools')}><i className="fas fa-plus"></i></button>
        <button type="button" className="ch-ib ch-wide" aria-label="Emoji" onClick={() => setPop(pop === 'emoji' ? null : 'emoji')}><i className="far fa-face-smile"></i></button>
        <button type="button" className="ch-ib ch-wide" aria-label="Share a verse" onClick={() => setPop(pop === 'verse' ? null : 'verse')}><i className="fas fa-book-bible"></i></button>
        <button type="button" className="ch-ib ch-wide" aria-label="Share a Community Hub post" onClick={() => { setPop(pop === 'hub' ? null : 'hub'); loadHubPosts(); }}><i className="fas fa-people-group"></i></button>
        {isGroup && <button type="button" className="ch-ib ch-wide" aria-label="Start a poll" onClick={() => setPop(pop === 'poll' ? null : 'poll')}><i className="fas fa-square-poll-horizontal"></i></button>}
        <label className="ch-sr" htmlFor="ch-input">Message</label>
        <textarea id="ch-input" ref={inputRef} rows={1} value={value} maxLength={CHAT_LIMITS.text} placeholder={placeholder}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); onSend(); } }} />
        <button type="submit" className="ch-send" aria-label="Send" disabled={!value.trim() || blocked || sending}><i className="fas fa-paper-plane"></i></button>
      </form>
      <p className="ch-hint">Enter to send, Shift + Enter for a new line. Joy checks your words before they go.</p>
    </div>
  );
}
