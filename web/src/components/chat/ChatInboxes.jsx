'use client';

// The two inboxes that live in Chat: Reports (Super Admin only) and Care
// (pastors only).

import { useState } from 'react';
import { reportKind, firstName, careOpener, CARE_VERSE, dayLabel, timeLabel, ministryLabel } from '@/lib/chat';
import { Avatar, JoyFace } from './chatUi';

const when = (iso) => `${dayLabel(iso)}, ${timeLabel(iso)}`;

export function ReportsInbox({ reports, onMessage, onStatus, busy }) {
  if (reports === null) return <div className="ch-skel"><span></span><span></span></div>;
  if (!reports.length) return <div className="ch-empty"><i className="fas fa-shield-halved"></i><p>No reports. When a member uses Report to Super Admin, it shows here and you get a notification.</p></div>;
  return (
    <div className="ch-inbox">
      {reports.map((r) => {
        const k = reportKind(r.kind);
        const done = r.status === 'done';
        return (
          <article key={r.id} className={`ch-icard${done ? ' closed' : ''}`}>
            <header>
              <Avatar person={{ id: r.reporter.id, name: r.reporter.name, picture: r.reporter.picture }} size={40} />
              <div><b>{r.reporter.name}</b><small>{k.label} · {when(r.created_at)}</small></div>
              <span className={`ch-st${done ? ' ok' : ''}`}>{done ? 'Resolved' : 'New'}</span>
            </header>
            {r.details && <p>{r.details}</p>}
            {r.attached && (
              <div className="ch-att"><div><small>{r.attached.label || `Message from ${r.attached.name}`}</small>{r.attached.text}</div></div>
            )}
            {done && r.resolved_by_name && <small className="ch-muted">Resolved by {r.resolved_by_name}</small>}
            <div className="ch-ja">
              <button type="button" onClick={() => onMessage(r.reporter.id)}><i className="fas fa-comment"></i> Message {firstName(r.reporter.name)}</button>
              <button type="button" className="ghost" disabled={busy === r.id} onClick={() => onStatus(r, done ? 'new' : 'done')}>{done ? 'Reopen' : 'Mark resolved'}</button>
            </div>
          </article>
        );
      })}
    </div>
  );
}

function CareCard({ c, onMessage, onAct, busy }) {
  const [note, setNote] = useState('');
  const first = firstName(c.member.name);
  const open = c.status !== 'done';
  return (
    <article className={`ch-icard${c.status === 'new' ? ' need' : ''}${open ? '' : ' closed'}`}>
      <header>
        <Avatar person={{ id: c.member.id, name: c.member.name, picture: c.member.picture }} size={40} />
        <div><b>{c.member.name} may be having a hard day</b><small>{c.member.ministry ? `${ministryLabel(c.member.ministry)} · ` : ''}{when(c.created_at)}</small></div>
        <span className={`ch-st${c.status === 'new' ? ' need' : c.status === 'done' ? ' ok' : ''}`}>
          {c.status === 'new' ? 'Needs care' : c.status === 'done' ? 'Cared for' : `${firstName(c.taken_by_name || 'A pastor')} is caring`}
        </span>
      </header>
      <div className="ch-cq"><small>What Joy noticed{c.place ? ` · ${c.place}` : ''}</small>“{c.text}”</div>
      {c.choices?.length > 0 && <div className="ch-chose">What {first} did:{c.choices.map((x) => <span key={x}>{x}</span>)}</div>}
      {open && (
        <>
          <div className="ch-sugg">
            <JoyFace size={48} />
            <div>
              <b>Joy suggests</b>
              <p>Reach out soon, gently and in your own words, without quoting the message back. For example:</p>
              <em>“{careOpener(first)}”</em>
              <em>{CARE_VERSE.ref}: {CARE_VERSE.text}</em>
            </div>
          </div>
          <div className="ch-ja">
            <button type="button" className="care" onClick={() => onMessage(c)}><i className="fas fa-comment"></i> Message {first}</button>
            {c.status === 'new' && <button type="button" className="ghost" disabled={busy === c.id} onClick={() => onAct(c, 'take')}>I’ll take this</button>}
            <button type="button" className="ghost" disabled={busy === c.id} onClick={() => onAct(c, 'done')}>Mark as cared for</button>
          </div>
          {c.member.phone && <p className="ch-safe"><i className="fas fa-phone"></i>{first}’s number: <b>{c.member.phone}</b></p>}
        </>
      )}
      <div className="ch-notes">
        <h4><i className="fas fa-lock"></i>Care notes · only pastors see these</h4>
        {c.notes?.length > 0 && (
          <ul>{c.notes.map((n, i) => <li key={i}><small>{n.byName} · {when(n.at)}</small>{n.text}</li>)}</ul>
        )}
        {open && (
          <form className="ch-nrow" onSubmit={(e) => { e.preventDefault(); if (note.trim()) onAct(c, 'note', note.trim()).then((ok) => ok && setNote('')); }}>
            <label className="ch-sr" htmlFor={`note-${c.id}`}>Add a care note</label>
            <input id={`note-${c.id}`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder="Add a note for the pastors" />
            <button type="submit" disabled={!note.trim() || busy === c.id}>Save</button>
          </form>
        )}
        {!open && <button type="button" className="ch-link" onClick={() => onAct(c, 'reopen')}>Reopen</button>}
      </div>
      {open && <p className="ch-safe"><i className="fas fa-heart"></i>If {first} may be in danger right now, call <b>911</b> or the NCMH Crisis Hotline <b>1553</b>.</p>}
    </article>
  );
}

export function CareInbox({ alerts, onMessage, onAct, busy }) {
  if (alerts === null) return <div className="ch-skel"><span></span><span></span></div>;
  if (!alerts.length) return <div className="ch-empty"><i className="fas fa-hand-holding-heart"></i><p>No one in the Care inbox. When a member writes about wanting to die, Joy cares for them and adds them here, and you get a notification.</p></div>;
  return <div className="ch-inbox">{alerts.map((c) => <CareCard key={c.id} c={c} onMessage={onMessage} onAct={onAct} busy={busy} />)}</div>;
}
