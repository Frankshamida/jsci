'use client';

// The messages of one conversation (a direct chat or a ministry group):
// day dividers, bubbles grouped by sender with the picture at the bottom of
// the bubble, cards (Hub posts, verses, polls), reactions, replies, Seen, and
// the actions beside each bubble (never cut off by the edge).

import { Fragment } from 'react';
import { REACTIONS, dayLabel, timeLabel, firstName } from '@/lib/chat';
import { Avatar, personName, messageLine, withMentions } from './chatUi';

function Card({ m, onOpenHub, onVote }) {
  if (m.kind === 'hub') {
    const h = m.meta || {};
    return (
      <div className="ch-bubble card">
        <div className="ch-card-h"><i className="fas fa-people-group"></i>Community Hub</div>
        <div className="ch-card-a"><b>{h.author || 'A member'}</b></div>
        <p className="ch-card-t">{h.text}</p>
        <div className="ch-card-f">
          <span>{h.reactions ? `💛 ${h.reactions}` : ''}{h.comments ? ` · ${h.comments} comments` : ''}</span>
          <button type="button" onClick={() => onOpenHub(h.postId)}>Open in Hub</button>
        </div>
      </div>
    );
  }
  if (m.kind === 'verse') {
    return (
      <div className="ch-bubble card verse">
        <div className="ch-card-h"><i className="fas fa-book-bible"></i>{m.meta?.ref}</div>
        <p className="ch-card-v">{m.meta?.text}</p>
      </div>
    );
  }
  if (m.kind === 'poll') {
    const p = m.meta || {};
    const counts = p.counts || [];
    const total = counts.reduce((a, n) => a + n, 0);
    return (
      <div className="ch-bubble card">
        <div className="ch-card-h"><i className="fas fa-square-poll-horizontal"></i>Poll</div>
        <b className="ch-card-q">{p.q}</b>
        {(p.opts || []).map((o, i) => (
          <button key={i} type="button" className="ch-poll" aria-pressed={p.mine === i} onClick={() => onVote(m, i)}>
            <i style={{ width: `${total ? Math.round((counts[i] / total) * 100) : 0}%` }}></i>
            <span>{p.mine === i ? '✓ ' : ''}{o}</span><span>{counts[i] || 0}</span>
          </button>
        ))}
        <div className="ch-card-f"><span>{total} {total === 1 ? 'vote' : 'votes'} · tap to {p.mine == null ? 'vote' : 'change'}</span></div>
      </div>
    );
  }
  return null;
}

/**
 * @param {object[]} messages   oldest first
 * @param {object}   who        id -> { name/firstname, profile_picture, position, is_lead }
 */
export default function ChatMessages({
  messages, meId, who, isGroup, canLead, canReport, ui, set, act,
}) {
  const myFirst = firstName(personName(who[meId]));
  const byId = Object.fromEntries(messages.map((m) => [m.id, m]));
  const lastMine = !isGroup ? [...messages].reverse().find((m) => m.sender_id === meId) : null;
  let day = '';

  return messages.map((m, i) => {
    const d = dayLabel(m.created_at);
    const divider = d !== day ? (day = d) : null;
    const prev = messages[i - 1];
    const next = messages[i + 1];
    const sameAs = (o) => o && o.sender_id === m.sender_id && dayLabel(o.created_at) === d;
    const first = !sameAs(prev) || divider;
    const last = !sameAs(next);
    const mine = m.sender_id === meId;
    const sender = who[m.sender_id] || { id: m.sender_id, name: 'A member' };
    const reacts = Object.entries(m.reactions || {}).filter(([, ids]) => ids?.length);
    const isCard = ['hub', 'verse', 'poll'].includes(m.kind);
    const editing = ui.edit?.id === m.id;
    const quoted = m.reply_to ? byId[m.reply_to] : null;
    const tagged = !mine && myFirst && new RegExp(`@${myFirst}\\b`, 'i').test(m.content || '');

    let acts = null;
    if (!m.is_unsent && !editing && !String(m.id).startsWith('tmp-')) {
      if (ui.unsendAsk === m.id) {
        acts = (
          <div className="ch-acts show"><span className="ch-ask">Unsend for everyone?
            <button type="button" className="yes" onClick={() => act.unsend(m)}>Unsend</button>
            <button type="button" onClick={() => set.unsendAsk(null)}>Keep</button></span></div>
        );
      } else if (ui.reactFor === m.id) {
        acts = (
          <div className="ch-acts show">
            {REACTIONS.map((e) => <button key={e} type="button" className="em" aria-label={`React ${e}`} onClick={() => act.react(m, e)}>{e}</button>)}
          </div>
        );
      } else {
        acts = (
          <div className="ch-acts">
            <button type="button" title="React" aria-label="React" onClick={() => set.reactFor(m.id)}><i className="far fa-face-smile"></i></button>
            <button type="button" title="Reply" aria-label="Reply" onClick={() => act.reply(m)}><i className="fas fa-reply"></i></button>
            {isGroup && canLead && <button type="button" title={m.is_pinned ? 'Unpin' : 'Pin for everyone'} aria-label={m.is_pinned ? 'Unpin' : 'Pin'} onClick={() => act.pin(m)}><i className="fas fa-thumbtack"></i></button>}
            {mine && m.kind === 'text' && <button type="button" title="Edit" aria-label="Edit" onClick={() => act.startEdit(m)}><i className="fas fa-pen"></i></button>}
            {mine && <button type="button" className="bad" title="Unsend" aria-label="Unsend" onClick={() => set.unsendAsk(m.id)}><i className="fas fa-trash-can"></i></button>}
            {!mine && canReport && <button type="button" className="bad" title="Report to Super Admin" aria-label="Report to Super Admin" onClick={() => act.report(m)}><i className="fas fa-flag"></i></button>}
          </div>
        );
      }
    }

    let body;
    if (m.is_unsent) body = <div className="ch-bubble unsent"><i className="fas fa-ban"></i> Message unsent</div>;
    else if (editing) {
      body = (
        <div className="ch-bubble ch-edit">
          <textarea value={ui.edit.text} aria-label="Edit your message" className={ui.edit.flag ? 'flag' : ''} autoFocus
            onChange={(e) => act.editChange(e.target.value)} />
          <div>
            <button type="button" className="ghost" onClick={act.editCancel}>Cancel</button>
            <button type="button" onClick={act.editSave} disabled={!ui.edit.text.trim() || ui.edit.flag === 'abusive'}>Save</button>
          </div>
        </div>
      );
    } else if (isCard) body = <Card m={m} onOpenHub={act.openHub} onVote={act.vote} />;
    else {
      body = (
        <div className={`ch-bubble${tagged ? ' tagged' : ''}${String(m.id).startsWith('tmp-') ? ' sending' : ''}`}>
          {quoted && <span className="ch-quote"><b>{quoted.sender_id === meId ? 'You' : firstName(personName(who[quoted.sender_id]))}</b> · {messageLine(quoted)}</span>}
          {withMentions(m.content, myFirst)}
          {m.is_edited && <span className="ch-edited">edited</span>}
        </div>
      );
    }

    const seen = !isGroup && mine && m === lastMine && !m.is_unsent
      ? (m.is_read ? <> · <i className="fas fa-check-double"></i> Seen</> : String(m.id).startsWith('tmp-') ? ' · Sending…' : ' · Delivered')
      : null;

    return (
      <Fragment key={m.id}>
        {divider && <div className="ch-day"><span>{divider}</span></div>}
        <div id={`ch-m-${m.id}`} className={`ch-msg ${mine ? 'me' : 'them'}${first ? ' first' : ''}${last ? ' last' : ''}${ui.open === m.id ? ' open' : ''}`}
          onClick={(e) => { if (!e.target.closest('button,textarea,a')) set.open(ui.open === m.id ? null : m.id); }}>
          <div className="ch-row">
            {!mine && <span className="ch-mav">{last && <Avatar person={sender} size={30} />}</span>}
            <div className="ch-b">
              {isGroup && !mine && first && (
                <span className="ch-name" style={{ '--h': sender.hue ?? 200 }}>
                  {firstName(personName(sender)) || 'A member'}{sender.is_lead && sender.position ? <i>{sender.position}</i> : null}
                </span>
              )}
              {m.is_pinned && <span className="ch-pinned"><i className="fas fa-thumbtack"></i> Pinned</span>}
              {body}
            </div>
            {acts}
          </div>
          {(reacts.length > 0 || last) && (
            <div className="ch-sub">
              {reacts.length > 0 && (
                <div className="ch-rx">
                  {reacts.map(([e, ids]) => (
                    <button key={e} type="button" className={ids.includes(meId) ? 'mine' : ''} onClick={() => act.react(m, e)}
                      title={ids.map((id) => (id === meId ? 'You' : firstName(personName(who[id])))).join(', ')}>
                      {e}{ids.length > 1 ? ` ${ids.length}` : ''}
                    </button>
                  ))}
                </div>
              )}
              {last && <span className="ch-time">{timeLabel(m.created_at)}{seen}</span>}
            </div>
          )}
        </div>
      </Fragment>
    );
  });
}
