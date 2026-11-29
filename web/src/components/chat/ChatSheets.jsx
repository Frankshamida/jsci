'use client';

// The Report to Super Admin form, and the details drawer (a person, or a
// ministry group and its members).

import { REPORT_KINDS, firstName, groupLook, lastSeenLabel, ministryLabel } from '@/lib/chat';
import { Avatar, GroupAvatar, JoyFace, personName } from './chatUi';

export function ReportSheet({ sheet, setSheet, onSubmit, onClose, myFirst }) {
  if (sheet.done) {
    return (
      <div className="ch-sheet ch-sent" role="dialog" aria-label="Report sent">
        <JoyFace size={110} />
        <h3>Sent to the Super Admin</h3>
        <p>Thank you for telling us, {myFirst}. You’ll get a notification when they reply.{sheet.attach?.personId ? ` ${firstName(sheet.attach.name)} won’t be told.` : ''}</p>
        <button type="button" className="ch-btn" onClick={onClose}>Back to Chat</button>
      </div>
    );
  }
  return (
    <form className="ch-sheet" role="dialog" aria-label="Report to Super Admin" onSubmit={(e) => { e.preventDefault(); if (sheet.kind) onSubmit(); }}>
      <div className="ch-sh-h"><span className="ch-rc-ic"><i className="fas fa-shield-halved"></i></span><h3>Report to Super Admin</h3>
        <button type="button" className="x" onClick={onClose} aria-label="Close"><i className="fas fa-xmark"></i></button></div>
      <p className="ch-muted">Tell us what happened. Only the Super Admin reads this.</p>
      <div className="ch-kinds" role="group" aria-label="What is it about?">
        {REPORT_KINDS.map((k) => (
          <button key={k.key} type="button" aria-pressed={sheet.kind === k.key} onClick={() => setSheet((s) => ({ ...s, kind: k.key }))}>
            <i className={`fas ${k.icon}`}></i>{k.label}
          </button>
        ))}
      </div>
      {sheet.attach && (
        <div className="ch-att"><div><small>{sheet.attach.label || `Message from ${sheet.attach.name}`} (attached)</small>{sheet.attach.text}</div>
          <button type="button" onClick={() => setSheet((s) => ({ ...s, attach: null }))} aria-label="Remove the attachment"><i className="fas fa-xmark"></i></button></div>
      )}
      <label className="ch-fl" htmlFor="ch-report-details">Anything else we should know? <span className="ch-muted">(optional)</span>
        <textarea id="ch-report-details" value={sheet.details} maxLength={1000} placeholder="What happened, and when"
          onChange={(e) => setSheet((s) => ({ ...s, details: e.target.value }))} />
      </label>
      <div className="ch-priv"><i className="fas fa-lock"></i><span>{sheet.attach?.personId ? `${firstName(sheet.attach.name)} won’t know you reported this.` : 'Your report stays between you and the Super Admin.'}</span></div>
      {sheet.error && <p className="ch-err" role="alert">{sheet.error}</p>}
      <div className="ch-sh-acts">
        <button type="button" className="ch-btn ghost" onClick={onClose}>Cancel</button>
        <button type="submit" className="ch-btn" disabled={!sheet.kind || sheet.sending}><i className="fas fa-paper-plane"></i>{sheet.sending ? 'Sending…' : 'Send report'}</button>
      </div>
    </form>
  );
}

export function InfoDrawer({ kind, person, group, meId, muted, onClose, onMute, onReport, onMessage, onHubProfile, canReport }) {
  if (kind === 'group' && group) {
    const look = groupLook(group.key);
    const members = (group.members || []).filter((m) => !m.former);
    return (
      <aside className="ch-info" aria-label={`About ${look.label}`}>
        <button type="button" className="ch-ib x" onClick={onClose} aria-label="Close"><i className="fas fa-xmark"></i></button>
        <div className="ch-who"><GroupAvatar groupKey={group.key} size={76} /><b>{look.label}</b>
          <small>Ministry group · {members.length} {members.length === 1 ? 'member' : 'members'}</small>
          <small>Made from the ministry list. People join and leave with it.</small></div>
        <div className="ch-row3">
          <button type="button" onClick={onMute}><i className={`fas ${muted ? 'fa-bell' : 'fa-bell-slash'}`}></i>{muted ? 'Unmute' : 'Mute'}</button>
          <button type="button" onClick={onHubProfile}><i className="fas fa-people-group"></i>The Hub</button>
          {canReport ? <button type="button" onClick={onReport}><i className="fas fa-flag"></i>Report</button> : <span />}
        </div>
        <div className="ch-box"><h4>Members</h4>
          {members.map((m) => (
            <div key={m.id} className="ch-mem">
              <Avatar person={m} size={38} dot />
              <div><b>{personName(m)}{m.id === meId ? ' (you)' : ''}</b><small>{m.position}{m.is_lead ? ' · leads the group' : ''}</small></div>
              {m.id !== meId && <button type="button" onClick={() => onMessage(m.id)} aria-label={`Message ${personName(m)}`}><i className="fas fa-comment"></i></button>}
            </div>
          ))}
        </div>
      </aside>
    );
  }
  if (!person) return null;
  return (
    <aside className="ch-info" aria-label={`About ${personName(person)}`}>
      <button type="button" className="ch-ib x" onClick={onClose} aria-label="Close"><i className="fas fa-xmark"></i></button>
      <div className="ch-who"><Avatar person={person} size={76} dot /><b>{personName(person)}</b>
        <small>{[ministryLabel(person.ministries?.[0]), person.position].filter(Boolean).join(' · ')}</small>
        <small>{person.is_online ? 'Active now' : `Last seen ${lastSeenLabel(person.chat_last_seen)}`}</small></div>
      <div className="ch-row3">
        <button type="button" onClick={onHubProfile}><i className="fas fa-people-group"></i>Hub profile</button>
        <button type="button" onClick={onMute}><i className={`fas ${muted ? 'fa-bell' : 'fa-bell-slash'}`}></i>{muted ? 'Unmute' : 'Mute'}</button>
        {canReport ? <button type="button" onClick={onReport}><i className="fas fa-flag"></i>Report</button> : <span />}
      </div>
      {person.birthday_today && <div className="ch-box bday"><p><i className="fas fa-cake-candles"></i> It’s {firstName(personName(person))}’s birthday today!</p></div>}
    </aside>
  );
}
