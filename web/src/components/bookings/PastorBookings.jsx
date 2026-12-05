'use client';

// Dashboard > Bookings - a pastor's requests, and (for the church office)
// every booking. Fits the window (canvas XcYbAzJfPAMweeSrsGSftk): the list
// and the picked request scroll inside their own cards.
//   left    the requests, by tab. Open requests come first: sent to every
//           pastor free then, and the first to accept takes it (Not for me
//           leaves it to the others)
//   right   the picked request: what they asked, whether the pastor is free,
//           and the answer - Accept (with what to give), Suggest a new time,
//           or Give it back (it goes to the other pastors free then) - with a
//           live preview of what the person will see
//   office  assign a request nobody took, check a receipt, record cash

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ACTIVE_STATUSES, CHURCH_SERVICES, GIVE_KINDS, addDays, dayLabel, hmToMin, minToHm, peso, phParts, serviceBySlug,
  shortStamp, suggestedFor, timeLabel, todayYmd, whenLabel,
} from '@/lib/bookings';
import { Modal, StatusChip, api, timesFor, useAvailability } from '@/components/bookings/BookingBits';
import { Assign } from '@/components/bookings/OfficeCalendar';
import { ago, answerText, useNarrow } from '@/components/bookings/calendarKit';
import '@/components/bookings/fit.css';

const shortDay = (iso) => (iso ? dayLabel(phParts(iso).ymd, { year: false, weekday: false }) : '');
const firstOf = (name) => String(name || 'They').trim().split(/\s+/)[0] || 'They';
const whereShort = (b) => (b.venueKind === 'venue' ? b.venuePlace || 'at their venue' : b.venuePlace ? `${b.venuePlace}, at the church` : 'at the church');
const whereLong = (b) => (b.venueKind === 'venue' ? b.venuePlace || 'At their venue' : b.venuePlace ? `${b.venuePlace}, at the church` : 'At the church');
const whenShort = (iso) => whenLabel(iso, { year: false });
const BLOCKING = CHURCH_SERVICES.filter((c) => c.blocks).map((c) => c.name);
const isFuture = (b) => new Date(b.startAt).getTime() > Date.now();
// The office steps in: nobody took it in time, every pastor asked passed, or
// a pastor asked the office to move it. (A fresh open request is still the
// pastors' to take: "Not taken yet".)
const needsPastor = (b) => isFuture(b) && ((b.status === 'declined')
  || (b.needsReassign && ACTIVE_STATUSES.includes(b.status)));
const openFresh = (b) => b.open && !b.needsReassign && isFuture(b);
const openForMe = (b) => b.open && b.askedMe && !b.passedByMe;

const PASTOR_TABS = [
  ['open', 'Open requests', (b) => openForMe(b) && isFuture(b)],
  ['waiting', 'Waiting for you', (b) => (b.status === 'pending' && !!b.pastorId) || b.status === 'new_time'],
  ['pay', 'Awaiting payment', (b) => b.status === 'awaiting_payment'],
  ['confirmed', 'Confirmed', (b) => b.status === 'confirmed'],
  ['done', 'Done', (b) => b.status === 'completed'],
  ['closed', 'Passed or closed', (b) => (b.open && b.passedByMe) || b.status === 'declined' || b.status === 'cancelled'],
];
const OFFICE_TABS = [
  ['assign', 'Needs a pastor', needsPastor],
  ['open', 'Not taken yet', openFresh],
  ['receipts', 'Receipts to check', (b) => b.paymentStatus === 'review'],
  ['waiting', 'Waiting for pastors', (b) => (b.status === 'pending' && !!b.pastorId && !b.needsReassign) || b.status === 'new_time'],
  ['pay', 'Awaiting payment', (b) => b.status === 'awaiting_payment' && b.paymentStatus !== 'review'],
  ['confirmed', 'Confirmed', (b) => b.status === 'confirmed'],
  ['done', 'Done', (b) => b.status === 'completed'],
  ['closed', 'Declined or cancelled', (b) => (b.status === 'declined' && !isFuture(b)) || b.status === 'cancelled'],
];

/** "You are free that afternoon." - from the pastor's calendar for that day. */
function FreeCheck({ b, actorId, office }) {
  const [state, setState] = useState(null);
  const ymd = phParts(b.startAt).ymd;
  const start = phParts(b.startAt).minutes;
  const who = b.pastorId || (b.open && b.askedMe ? actorId : null);
  useEffect(() => {
    if (!who) return undefined;
    let alive = true;
    const pastor = office && b.pastorId ? `&pastorId=${encodeURIComponent(b.pastorId)}` : '';
    api(`/api/bookings/calendar?actorId=${encodeURIComponent(actorId)}&from=${ymd}&days=1${pastor}`).then((r) => { if (alive) setState(r.ok ? r : null); });
    return () => { alive = false; };
  }, [who, b.pastorId, b.id, ymd, actorId, office]);
  if (!who || !state) return null;

  const end = start + (Number(b.minutes) || 60);
  const part = start < 720 ? ['that morning', 360, 720] : start < 1020 ? ['that afternoon', 720, 1020] : ['that evening', 1020, 1320];
  const from = Math.min(part[1], start);
  const to = Math.max(part[2], end);
  const near = [];
  (state.bookings || []).forEach((x) => {
    if (x.id === b.id || x.status === 'declined' || x.status === 'cancelled') return;
    [x.startAt, x.status === 'new_time' ? x.proposedStartAt : null].filter(Boolean).forEach((at) => {
      const p = phParts(at);
      const m = Number(x.minutes) || 60;
      if (p.ymd === ymd && p.minutes < to && p.minutes + m > from) near.push(`${x.serviceName} · ${timeLabel(p.hm)}`);
    });
  });
  (state.services || []).forEach((s) => {
    const m = hmToMin(s.hm);
    if (BLOCKING.includes(s.name) && s.ymd === ymd && m < to && m + s.minutes > from) near.push(`${s.name} · ${timeLabel(s.hm)}`);
  });
  (state.meetings || []).forEach((m) => {
    const p = phParts(m.at);
    if (p.ymd === ymd && p.minutes < to && p.minutes + 60 > from) near.push(`${m.title} · ${timeLabel(p.hm)}`);
  });
  const plan = state.plan?.[ymd];
  const day = dayLabel(ymd, { year: false, weekday: false });
  if (plan?.s === 'off') {
    return <div className="bk-free busy"><span><b>You marked {day} as not available.</b> Accept only if you can still go, or suggest a new time.</span></div>;
  }
  if (plan?.s === 'some' && (start < hmToMin(plan.from) || end > hmToMin(plan.to))) {
    return <div className="bk-free busy"><span><b>This is outside your hours that day</b> ({timeLabel(plan.from)} to {timeLabel(plan.to)}).</span></div>;
  }
  if (near.length) {
    return <div className="bk-free busy"><span><b>Something else is near this time.</b> {near.join(' · ')}</span></div>;
  }
  return (
    <div className="bk-free">
      <span><b>You are free {part[0]}.</b> Nothing else is on your calendar from {timeLabel(minToHm(from))} to {timeLabel(minToHm(Math.min(to, 1439)))} on {day}.</span>
    </div>
  );
}

/** New date and an open time for it, from the pastor's own open times. */
function NewTime({ b, ymd, setYmd, hm, setHm }) {
  const { data, loading } = useAvailability(b.serviceSlug, (ymd || todayYmd()).slice(0, 7), b.id);
  const times = ymd ? timesFor(data, ymd, b.pastorId).filter((t) => t.ok) : [];
  useEffect(() => { if (hm && !times.some((t) => t.hm === hm)) setHm(''); }, [ymd, data]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="bk-amt">
      <label className="bk-f" htmlFor={`nd-${b.id}`}>New date
        <input id={`nd-${b.id}`} type="date" className="bk-in" min={addDays(todayYmd(), 1)} value={ymd} onChange={(e) => setYmd(e.target.value)} />
      </label>
      <label className="bk-f" htmlFor={`nt-${b.id}`}>New time
        <select id={`nt-${b.id}`} className="bk-in" value={hm} onChange={(e) => setHm(e.target.value)} disabled={loading || !times.length}>
          <option value="">{loading ? 'Loading…' : times.length ? 'Pick a time' : 'No open time that day'}</option>
          {times.map((t) => <option key={t.hm} value={t.hm}>{timeLabel(t.hm)}</option>)}
        </select>
      </label>
    </div>
  );
}

/** 1 · Your answer, 2 · What should they give?, the preview and Send. */
function Answer({ b, actorId, onChanged, showToast, propose = false }) {
  const service = serviceBySlug(b.serviceSlug);
  const sug = suggestedFor(service, b.venueKind);
  const startYmd = phParts(b.startAt).ymd;
  const startHm = phParts(b.startAt).hm;
  const first = firstOf(b.requesterName);
  const pastor = b.open ? 'A pastor' : b.pastorName || 'Your pastor';
  const [answer, setAnswer] = useState(propose ? 'newtime' : 'accept');
  const [give, setGive] = useState(service?.price === 'love' ? 'love' : service?.price === 'free' ? 'free' : 'amount');
  const [amount, setAmount] = useState(sug ? String(sug.min) : '');
  const [payBy, setPayBy] = useState('week');
  const [suggested, setSuggested] = useState('');
  const [note, setNote] = useState('');
  const [ymd, setYmd] = useState(startYmd);
  const [hm, setHm] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState({ text: '', field: '' });

  const today = todayYmd();
  const due = (k) => { const d = k === 'day' ? startYmd : addDays(startYmd, k === '3days' ? -3 : -7); return d < today ? today : d; };
  const payChoices = [['week', '1 week before'], ['3days', '3 days before'], ['day', 'On the day']];
  const amt = Math.round(Number(String(amount).replace(/[,₱\s]/g, ''))) || 0;
  const answers = b.open
    ? [['accept', 'Accept and take it'], ['pass', 'Not for me']]
    : propose ? [['newtime', 'Suggest a new time'], ['decline', 'Give it back']] : [['accept', 'Accept'], ['newtime', 'Suggest a new time'], ['decline', 'Give it back']];

  let title = `${b.serviceName} · ${dayLabel(startYmd, { year: false })} · ${timeLabel(startHm)}`;
  let chip; let chipClass; let body; let sendLabel; let sendNote;
  if (answer === 'newtime') {
    chip = 'New time suggested'; chipClass = 'newtime';
    if (ymd && hm) title = `${b.serviceName} · new time: ${dayLabel(ymd, { year: false })} · ${timeLabel(hm)}`;
    body = `${pastor} suggested a new time. Take it, or send your request to the other pastors.`;
    sendLabel = 'Send the new time';
    sendNote = `${first} and the church office get a bell and an email. The new time shows as dashed grey on your calendar until ${first} answers.`;
  } else if (answer === 'decline') {
    chip = 'Waiting for a pastor'; chipClass = 'wait';
    body = `${pastor} cannot take this date, so your request went to the other pastors free then. If none of them can, the church office finds one.`;
    sendLabel = 'Give it back';
    sendNote = `It comes off your calendar and goes to the other pastors free then. ${first} is told by bell and email.`;
  } else if (answer === 'pass') {
    chip = 'Waiting for a pastor'; chipClass = 'wait';
    body = 'Your request is with the pastors free then. The first to accept takes it.';
    sendLabel = 'Not for me';
    sendNote = `${first} sees nothing change. It stays open for the other pastors; if nobody takes it in 24 hours, the church office assigns it.`;
  } else {
    const map = {
      amount: [`Pay ${peso(amt)} by ${dayLabel(due(payBy), { year: false, weekday: false })}`, 'pay',
        `${pastor} accepted. Pay ${peso(amt)} by ${dayLabel(due(payBy), { year: false })} to confirm your date: by card, GCash or bank QR, or at the church office.`,
        `It shows on your calendar as Awaiting payment, then turns gold when ${first} pays.`],
      love: ['Love offering', 'love', `${pastor} accepted, and it is confirmed. Nothing is required. You may give a love offering for the pastor if you wish, on the day or online.`, 'It is confirmed right away and shows gold on your calendar.'],
      donation: ['Donation to the church', 'love', `${pastor} accepted, and it is confirmed. You may give a donation to the church. It is recorded in Giving and you get a receipt.`, 'It is confirmed right away and shows gold on your calendar.'],
      free: ['Free', 'free', `${pastor} accepted, and it is confirmed. There is nothing to pay.`, 'It is confirmed right away and shows gold on your calendar.'],
    };
    const m = map[give];
    [chip, chipClass, body] = m;
    sendLabel = b.open ? (give === 'amount' ? `Take it and ask for ${peso(amt)}` : 'Take it and confirm') : give === 'amount' ? `Accept and ask for ${peso(amt)}` : 'Accept and confirm';
    sendNote = `${first} and the church office get a bell and an email.${b.open ? ' The other pastors see that you took it.' : ''} ${m[3]}`;
  }
  const words = answer === 'decline' ? reason.trim() : note.trim();

  const send = async () => {
    setMsg({ text: '', field: '' });
    let payload;
    if (answer === 'accept') {
      if (give === 'amount' && !(amt >= 50)) { setMsg({ text: 'Please write the amount (₱50 or more).', field: 'amount' }); return; }
      payload = { action: 'accept', give, amount: amt, payBy, suggested, note };
    } else if (answer === 'newtime') {
      if (!ymd || !hm) { setMsg({ text: 'Please pick the new date and time.', field: 'when' }); return; }
      payload = { action: 'propose', ymd, hm, note };
    } else if (answer === 'pass') {
      payload = { action: 'pass' };
    } else {
      if (reason.trim().length < 3) { setMsg({ text: `Please give a short reason. ${first} will see it.`, field: 'reason' }); return; }
      payload = { action: 'decline', reason };
    }
    setBusy(true);
    const r = await api(`/api/bookings/${b.id}`, { method: 'PATCH', body: { actorId, ...payload } });
    setBusy(false);
    if (!r.ok) {
      setMsg({ text: r.message, field: r.field || '' });
      if (['TAKEN', 'STALE'].includes(r.code)) onChanged(null);
      return;
    }
    showToast?.(answer === 'accept' ? `${b.open ? 'It is yours.' : 'Sent.'} ${first} has been told.` : answer === 'newtime' ? 'The new time was sent.' : answer === 'pass' ? 'Passed. It stays open for the other pastors.' : 'Given back. It went to the other pastors free then.', 'success');
    onChanged(r.booking);
  };

  return (
    <>
      <div className="bk-sub">
        <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>1 · Your answer</h3>
        <div className="bk-seg" role="group" aria-label="Your answer">
          {answers.map(([k, label]) => <button key={k} type="button" aria-pressed={answer === k} onClick={() => { setAnswer(k); setMsg({ text: '', field: '' }); }}>{label}</button>)}
        </div>
        {answer === 'newtime' && (
          <>
            <NewTime b={b} ymd={ymd} setYmd={setYmd} hm={hm} setHm={setHm} />
            <span>{first} can take the new time, or send it to the other pastors. The old time stays held until {first} answers.</span>
          </>
        )}
        {answer === 'decline' && (
          <>
            <label className="bk-f" htmlFor={`why-${b.id}`}>Reason ({first} sees this)
              <textarea id={`why-${b.id}`} className="bk-in" rows={3} maxLength={500} value={reason} aria-invalid={msg.field === 'reason'}
                placeholder="I am sorry, I will be away for a mission trip that week." onChange={(e) => setReason(e.target.value)} />
            </label>
            <span>It goes back to the other pastors free then. If none of them are, the church office finds one.</span>
          </>
        )}
      </div>

      {answer === 'accept' && (
        <div className="bk-sub">
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>2 · What should they give?</h3>
          <div className="bk-gives" role="group" aria-label="What should they give">
            {Object.entries(GIVE_KINDS).map(([k, g]) => (
              <button key={k} type="button" className="bk-give" aria-pressed={give === k} onClick={() => setGive(k)}><b>{g.title}</b><span>{g.text}</span></button>
            ))}
          </div>
          {give === 'amount' && (
            <div className="bk-amt">
              <label className="bk-f" htmlFor={`amt-${b.id}`}>Amount
                <span className="bk-peso"><span>₱</span><input id={`amt-${b.id}`} inputMode="numeric" value={amount} aria-invalid={msg.field === 'amount'}
                  onChange={(e) => setAmount(e.target.value.replace(/[^\d,]/g, '').slice(0, 9))} /></span>
                {sug && <small>Suggested: {peso(sug.min)}–{peso(sug.max)} {sug.label}</small>}
              </label>
              <label className="bk-f" htmlFor={`by-${b.id}`}>Pay by
                <select id={`by-${b.id}`} className="bk-in" value={payBy} onChange={(e) => setPayBy(e.target.value)}>
                  {payChoices.map(([k, label]) => <option key={k} value={k}>{label}{k === 'day' ? '' : ` · ${dayLabel(due(k), { year: false })}`}</option>)}
                </select>
                <small>Unpaid by then: you and the office get a reminder</small>
              </label>
            </div>
          )}
          {(give === 'love' || give === 'donation') && (
            <div className="bk-amt one">
              <label className="bk-f" htmlFor={`sug-${b.id}`}>Suggested amount (optional)
                <span className="bk-peso"><span>₱</span><input id={`sug-${b.id}`} inputMode="numeric" value={suggested}
                  onChange={(e) => setSuggested(e.target.value.replace(/[^\d,]/g, '').slice(0, 9))} /></span>
              </label>
              <span className="bk-fine">{give === 'donation' ? 'Donations go to the church, not to you, and get a receipt in Giving.' : `A love offering is a gift for you. ${first} decides what to give.`}</span>
            </div>
          )}
        </div>
      )}

      {answer !== 'decline' && answer !== 'pass' && (
        <label className="bk-f" htmlFor={`note-${b.id}`}>Note to {first}
          <textarea id={`note-${b.id}`} className="bk-in" rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)}
            placeholder={answer === 'accept' ? `Congratulations! Let us meet before the day to plan the program.` : 'Would this time work for you?'} />
        </label>
      )}

      <div className="bk-preview" aria-live="polite">
        <small>WHAT {first.toUpperCase()} WILL SEE</small>
        <div className="bk-preview-top"><b>{title}</b><span className={`bk-st ${chipClass}`}>{chip}</span></div>
        <span>{body}</span>
        {words && <span>“{words}”</span>}
      </div>

      {msg.text && <div className="bk-msg err" role="alert">{msg.text}</div>}
      <div className="bk-sendrow">
        <button type="button" className={`bk-send ${answer === 'decline' ? 'red' : ''}`} disabled={busy} onClick={send}>{busy ? 'Sending…' : sendLabel}</button>
        <span>{sendNote}</span>
      </div>
    </>
  );
}

/** The church office: give it to a pastor, check a receipt, record cash, cancel. */
function OfficeTools({ b, actorId, onChanged, showToast, onMessage, onOpen }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [dialog, setDialog] = useState(null); // 'reject' | 'cancel'
  const [why, setWhy] = useState('');
  const act = async (action, extra = {}, done = '') => {
    setBusy(true); setMsg('');
    const r = await api(`/api/bookings/${b.id}`, { method: 'PATCH', body: { actorId, action, ...extra } });
    setBusy(false);
    if (!r.ok) { setMsg(r.message); return; }
    setDialog(null); setWhy('');
    if (done) showToast?.(done, 'success');
    onChanged(r.booking);
  };
  const canAssign = (needsPastor(b) || openFresh(b)) && isFuture(b);
  const canCash = b.giveKind === 'amount' && b.paymentStatus !== 'paid' && ['awaiting_payment', 'confirmed'].includes(b.status);
  const open = ACTIVE_STATUSES.includes(b.status);
  if (!canAssign && b.paymentStatus !== 'review' && !canCash && !open) return null;
  return (
    <section className="bk-office" aria-label="Church office">
      <h3>Church office</h3>
      {canAssign && (
        <div className="bf-assign-wrap">
          {openFresh(b) && <span className="bk-fine">Still open for the pastors (sent {ago(b.openedAt)}). You can assign it now, or wait: after 24 hours it comes to you.</span>}
          <Assign key={b.id + b.updatedAt} b={b} actorId={actorId} onMessage={onMessage} onOpen={onOpen}
            onDone={(text) => { showToast?.(text, 'success'); onChanged(null); }} />
        </div>
      )}
      {b.paymentStatus === 'review' && (
        <div className="bk-office-row">
          <span className="bk-fine" style={{ flex: '1 1 240px' }}>
            {b.requesterName} sent a receipt for {peso(b.amount)}.{' '}
            {b.proofUrl && <a href={b.proofUrl} target="_blank" rel="noopener noreferrer">See the receipt</a>}
          </span>
          <button type="button" className="bk-btn gold" disabled={busy} onClick={() => act('verify', {}, 'Marked as paid. The receipt was emailed.')}>It matches · mark paid</button>
          <button type="button" className="bk-btn" disabled={busy} onClick={() => setDialog('reject')}>Not matched</button>
        </div>
      )}
      {canCash && b.paymentStatus !== 'review' && (
        <div className="bk-office-row">
          <span className="bk-fine" style={{ flex: '1 1 240px' }}>Paid in cash at the office?</span>
          <button type="button" className="bk-btn" disabled={busy} onClick={() => act('record-cash', {}, 'Cash payment recorded.')}>Record {peso(b.amount)} cash</button>
        </div>
      )}
      {open && <div><button type="button" className="bk-btn small link-red" onClick={() => setDialog('cancel')}>Cancel this booking</button></div>}
      {msg && !dialog && <div className="bk-msg err" role="alert">{msg}</div>}
      {dialog && (
        <Modal title={dialog === 'reject' ? 'The receipt does not match' : `Cancel ${b.serviceName}?`} onClose={() => { setDialog(null); setMsg(''); }}>
          <span className="bk-fine">{dialog === 'reject' ? `${b.requesterName} is told, and can send another receipt or pay another way.` : `${b.requesterName} and the pastor are told by bell and email.`}</span>
          <label className="bk-f" htmlFor={`ow-${b.id}`}>{dialog === 'reject' ? 'What is wrong (they see this)' : 'Why (they see this)'}
            <textarea id={`ow-${b.id}`} className="bk-in" rows={3} maxLength={500} value={why} onChange={(e) => setWhy(e.target.value)} />
          </label>
          {msg && <div className="bk-msg err" role="alert">{msg}</div>}
          <div className="bk-modal-btns">
            <button type="button" className="bk-btn" onClick={() => { setDialog(null); setMsg(''); }}>Back</button>
            {dialog === 'reject'
              ? <button type="button" className="bk-btn gold" disabled={busy} onClick={() => act('reject-proof', { reason: why }, 'They were told.')}>Send</button>
              : <button type="button" className="bk-btn red" disabled={busy || !why.trim()} onClick={() => act('cancel', { reason: why }, 'Booking cancelled.')}>Cancel booking</button>}
          </div>
        </Modal>
      )}
    </section>
  );
}

/** After it is answered: what was agreed, and what is left to do. */
function Settled({ b, actorId, onChanged, showToast }) {
  const [mode, setMode] = useState(null); // 'propose' | 'done'
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const first = firstOf(b.requesterName);
  const past = !isFuture(b);
  const canDone = (b.status === 'confirmed' || (b.status === 'awaiting_payment' && b.paymentStatus === 'paid')) && !!b.pastorId;
  const unpass = async () => {
    setBusy(true); setMsg('');
    const r = await api(`/api/bookings/${b.id}`, { method: 'PATCH', body: { actorId, action: 'unpass' } });
    setBusy(false);
    if (!r.ok) { setMsg(r.message); if (r.code === 'TAKEN') onChanged(null); return; }
    showToast?.('Back on your list.', 'success');
    onChanged(r.booking);
  };
  const markDone = async () => {
    setBusy(true); setMsg('');
    const r = await api(`/api/bookings/${b.id}`, { method: 'PATCH', body: { actorId, action: 'done' } });
    setBusy(false);
    if (!r.ok) { setMsg(r.message); return; }
    showToast?.(`Marked as done. ${first} gets a thank-you.`, 'success');
    onChanged(r.booking);
  };
  const facts = [];
  if (b.status === 'new_time') facts.push(['You suggested', whenLabel(b.proposedStartAt)], ['They asked for', whenLabel(b.startAt)]);
  if (b.giveKind) facts.push(['To give', b.giveKind === 'amount' ? `${peso(b.amount)}${b.payBy ? ` · by ${dayLabel(b.payBy, { year: false })}` : ''}` : `${GIVE_KINDS[b.giveKind].title}${b.suggestedAmount ? ` · suggested ${peso(b.suggestedAmount)}` : ''}`]);
  if (b.giveKind === 'amount') facts.push(['Payment', b.paymentStatus === 'paid' ? `Paid ${peso(b.paidAmount)}${b.paymentMethod ? ` · ${b.paymentMethod}` : ''}` : b.paymentStatus === 'review' ? 'Receipt being checked' : b.paymentWay === 'office' ? 'Will pay at the office' : 'Not paid yet']);
  if (b.receiptNo) facts.push(['Receipt', b.receiptNo]);
  if (b.pastorNote) facts.push(['Your note', `“${b.pastorNote}”`]);
  if (b.declineReason) facts.push(['Reason', `“${b.declineReason}”`]);
  const open = ['new_time', 'awaiting_payment', 'confirmed'].includes(b.status) && !!b.pastorId;
  return (
    <>
      {facts.length > 0 && (
        <div className="bk-kv" style={{ background: 'var(--bk-cream)', borderRadius: 16, padding: 16 }}>
          {facts.map(([k, v]) => <div key={k}><span>{k}</span><span>{v}</span></div>)}
        </div>
      )}
      {b.status === 'new_time' && <span className="bk-fine">Waiting for {first} to take the new time or send it to the other pastors. Both times stay held until then.</span>}
      {b.open && b.passedByMe && (
        <div className="bk-actions">
          <span className="bk-fine" style={{ flex: '1 1 260px' }}>You passed. It stays open for the other pastors; if nobody accepts it within 24 hours, the church office assigns it.</span>
          <button type="button" className="bk-btn" disabled={busy} onClick={unpass}>Undo</button>
        </div>
      )}
      {msg && <div className="bk-msg err" role="alert">{msg}</div>}
      {(open || canDone) && mode !== 'propose' && (
        <div className="bk-actions">
          {canDone && (
            <button type="button" className="bk-btn gold" disabled={busy || !past} onClick={markDone}>
              {past ? (busy ? 'Saving…' : 'Mark as done') : `Mark as done · opens on ${dayLabel(phParts(b.startAt).ymd, { year: false })}`}
            </button>
          )}
          {open && isFuture(b) && <button type="button" className="bk-btn" onClick={() => setMode('propose')}>{b.status === 'new_time' ? 'Suggest another time or give it back' : 'Change the time or give it back'}</button>}
        </div>
      )}
      {mode === 'propose' && (
        <>
          <Answer b={b} actorId={actorId} propose showToast={showToast} onChanged={(x) => { setMode(null); onChanged(x); }} />
          <div><button type="button" className="bk-btn small" onClick={() => setMode(null)}>Back</button></div>
        </>
      )}
    </>
  );
}

function Detail({ b, actorId, onChanged, showToast, office, onMessage, onOpen, onBack }) {
  const service = serviceBySlug(b.serviceSlug);
  const answers = (service?.fields || []).filter((f) => b.details?.[f.key]);
  const mineToAnswer = !office && isFuture(b) && ((b.status === 'pending' && !!b.pastorId && b.pastorId === actorId) || openForMe(b));
  const phone = b.requesterPhone ? ` · ${b.requesterPhone}` : '';
  return (
    <article className="bk-detail" id={`bk-${b.id}`} aria-labelledby={`bkd-${b.id}`}>
      {onBack && <button type="button" className="bf-linkbtn" style={{ alignSelf: 'flex-start' }} onClick={onBack}>‹ All requests</button>}
      {b.open && !office && !b.passedByMe && (
        <span className="bf-chip navy">Open request · sent to {b.askedCount === 1 ? 'you' : `you and ${b.askedCount - 1} other ${b.askedCount === 2 ? 'pastor' : 'pastors'}`} {ago(b.openedAt)} · the first to accept takes it</span>
      )}
      <div className="bk-detail-top">
        <div>
          <h2 id={`bkd-${b.id}`}>{b.serviceName}</h2>
          <span>Requested {shortDay(b.createdAt)} by {b.requesterName} · {b.requesterKind || 'guest'} account{phone}</span>
        </div>
        <StatusChip b={b} side="pastor" />
      </div>
      <dl className="bk-dl">
        <div><dt>When</dt><dd>{whenLabel(b.startAt)}</dd></div>
        <div><dt>Where</dt><dd>{whereLong(b)}</dd></div>
        {office && <div><dt>Pastor</dt><dd>{b.pastorName || (b.open ? `Not taken yet · sent to ${(b.askedNames || []).join(', ') || 'no pastor'}` : 'No pastor yet')}</dd></div>}
        {answers.map((f) => <div key={f.key}><dt>{f.label}</dt><dd>{answerText(f, b.details[f.key])}</dd></div>)}
        {b.note && <div style={{ gridColumn: '1 / -1' }}><dt>Their note</dt><dd>“{b.note}”</dd></div>}
        {office && b.requesterEmail && <div><dt>Email</dt><dd><a href={`mailto:${b.requesterEmail}`}>{b.requesterEmail}</a></dd></div>}
        <div><dt>Booking</dt><dd>{b.ref}</dd></div>
      </dl>
      {ACTIVE_STATUSES.includes(b.status) && isFuture(b) && <FreeCheck b={b} actorId={actorId} office={office} />}
      {mineToAnswer
        ? <Answer key={b.id} b={b} actorId={actorId} onChanged={onChanged} showToast={showToast} />
        : <Settled key={b.id + b.status} b={b} actorId={actorId} onChanged={onChanged} showToast={showToast} />}
      {office && <OfficeTools b={b} actorId={actorId} onChanged={onChanged} showToast={showToast} onMessage={onMessage} onOpen={onOpen} />}
      {b.history.length > 0 && (
        <ul className="bk-hist" aria-label="What happened">
          {b.history.slice().reverse().map((h, i) => <li key={`${h.at}-${i}`}><i aria-hidden="true" /><span><b>{h.what}</b><br />{shortStamp(h.at)}{h.by ? ` · ${h.by}` : ''}</span></li>)}
        </ul>
      )}
    </article>
  );
}

const DOW3 = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

/** One request in the list. */
function Row({ b, on, office, onPick }) {
  const at = phParts(b.startAt);
  const dow = DOW3[new Date(`${at.ymd}T00:00:00Z`).getUTCDay()];
  const mon = dayLabel(at.ymd, { year: false, weekday: false }).split(' ')[0].toUpperCase();
  let tag = null;
  if (b.open && !office) tag = b.passedByMe ? <span className="bf-chip">You passed</span> : <span className="bf-chip navy">Open · {b.askedCount} asked · {ago(b.openedAt)}</span>;
  else if (office) tag = <StatusChip b={b} side="pastor" small />;
  return (
    <button type="button" className="bf-row" aria-current={on ? 'true' : undefined} onClick={onPick}>
      <span className="bf-row-date" aria-hidden="true"><small>{dow}</small><b>{Number(at.ymd.slice(8))}</b><small>{mon}</small></span>
      <span className="bf-row-t">
        <b>{b.serviceName}</b>
        <span>{timeLabel(at.hm)} · {whereShort(b)}</span>
        <span>{b.requesterName} · {b.requesterKind || 'guest'}{office ? ` · ${b.pastorName || (b.open ? 'not taken yet' : 'no pastor yet')}` : ` · sent ${shortDay(b.createdAt)}`}</span>
        {tag}
      </span>
    </button>
  );
}

export default function PastorBookings({ userData, active = true, focus = null, showToast, onOpen, onMessage, isPastor = true, isOffice = false }) {
  const actorId = userData?.id;
  const narrow = useNarrow(900);
  const [view, setView] = useState(isPastor ? 'pastor' : 'office');
  const [state, setState] = useState({ bookings: [], loading: true, error: '' });
  const [tab, setTab] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [phoneDetail, setPhoneDetail] = useState(false);
  const office = view === 'office';
  const TABS = office ? OFFICE_TABS : PASTOR_TABS;

  const load = useCallback(async () => {
    if (!actorId) return;
    const r = await api(`/api/bookings?actorId=${encodeURIComponent(actorId)}&scope=${office ? 'office' : 'pastor'}`);
    setState((s) => ({ bookings: r.ok ? r.bookings : s.bookings, loading: false, error: r.ok ? '' : r.message }));
  }, [actorId, office]);
  useEffect(() => { if (active) { setState((s) => ({ ...s, loading: true })); load(); } }, [active, load]);
  useEffect(() => {
    if (!active) return undefined;
    const t = setInterval(load, 45000);
    return () => clearInterval(t);
  }, [active, load]);
  useEffect(() => {
    if (!active) return;
    const q = new URLSearchParams(window.location.search);
    const id = q.get('b');
    if (id) {
      setOpenId(id);
      setPhoneDetail(true);
      q.delete('b');
      const rest = q.toString();
      window.history.replaceState(window.history.state, '', `${window.location.pathname}${rest ? `?${rest}` : ''}`);
    }
  }, [active]);
  useEffect(() => {
    if (focus?.id) { setOpenId(focus.id); setTab(null); setPhoneDetail(true); }
    if (focus?.tab) { setTab(focus.tab); if (!focus.id) setOpenId(null); }
  }, [focus]);

  const { bookings, loading, error } = state;
  const counts = useMemo(() => Object.fromEntries(TABS.map(([k, , fn]) => [k, bookings.filter(fn).length])), [TABS, bookings]);
  // The tab: the asked-for booking's, else the first with something in it.
  const opened = bookings.find((b) => b.id === openId);
  const openedTab = opened ? TABS.find(([, , fn]) => fn(opened))?.[0] : null;
  const current = (tab && TABS.some(([k]) => k === tab) ? tab : null) || openedTab || TABS.find(([k]) => counts[k] > 0)?.[0] || TABS[0][0];
  const fn = TABS.find(([k]) => k === current)?.[2] || TABS[0][2];
  const list = bookings.filter(fn);
  const ordered = ['done', 'closed'].includes(current) ? list.slice().reverse() : list;
  const picked = ordered.find((b) => b.id === openId) || (narrow ? null : ordered[0]) || null;

  const changed = (b) => {
    if (b) {
      setState((s) => ({ ...s, bookings: s.bookings.map((x) => (x.id === b.id ? { ...x, ...b, requesterKind: x.requesterKind, requesterEmail: x.requesterEmail } : x)) }));
      setOpenId(b.id);
      setTab(null);
    }
    setTimeout(load, 300);
  };

  const shownTabs = TABS.filter(([k]) => k !== 'closed' || counts.closed > 0);
  const sub = office
    ? 'Every booking. Requests nobody took, and receipts to check, come first.'
    : 'Open requests go to every pastor free then. The first to accept takes it.';
  const emptyText = current === 'open' && !office
    ? 'No open requests right now. When someone asks for a service at a time you are free, it shows here and you get a bell and an email.'
    : current === 'assign' ? 'Every request has a pastor. Nice.' : 'No bookings in this list right now.';
  const showList = !narrow || !phoneDetail || !picked;
  const showDetail = !narrow || (phoneDetail && picked);

  return (
    <div className="bk-dash bf">
      <div className="bf-head">
        <div className="bf-head-t">
          <h1>{office ? 'Church bookings' : 'Bookings'}</h1>
          <span>{sub}</span>
        </div>
        {isPastor && isOffice && (
          <div className="bf-sw" role="group" aria-label="Show">
            <button type="button" aria-pressed={!office} onClick={() => { setView('pastor'); setTab(null); setOpenId(null); setPhoneDetail(false); }}>My requests</button>
            <button type="button" aria-pressed={office} onClick={() => { setView('office'); setTab(null); setOpenId(null); setPhoneDetail(false); }}>Church office</button>
          </div>
        )}
        {isPastor && !narrow && <button type="button" className="bf-pillbtn" onClick={() => onOpen?.('my-calendar')}>My calendar</button>}
        {isPastor && <button type="button" className="bf-pillbtn" onClick={() => onOpen?.('my-availability')}>{narrow ? 'My hours' : 'Set my hours'}</button>}
      </div>

      {error && <p className="bf-note-box red" role="alert">{error}</p>}

      <div className="bf-body">
        {showList && (
          <section className="bf-card bf-listcard" aria-label="Requests">
            <div className="bf-tabs" role="tablist" aria-label="Lists">
              {shownTabs.map(([k, label]) => (
                <button key={k} type="button" role="tab" aria-selected={current === k} onClick={() => { setTab(k); setOpenId(null); setPhoneDetail(false); }}>
                  {label}{counts[k] ? <span className={`n ${['done', 'closed', 'confirmed'].includes(k) ? 'grey' : ''}`}>{counts[k]}</span> : null}
                </button>
              ))}
            </div>
            <div className="bf-scroll" role="tabpanel">
              {loading && !bookings.length && <div className="bf-skel" style={{ margin: 14, minHeight: 200 }} />}
              {!loading && !ordered.length && (
                <div className="bf-empty" style={{ padding: 24 }}><b>Nothing here</b><span>{emptyText}</span></div>
              )}
              {ordered.map((b) => (
                <Row key={b.id} b={b} office={office} on={picked?.id === b.id} onPick={() => { setOpenId(b.id); setPhoneDetail(true); }} />
              ))}
            </div>
          </section>
        )}
        {showDetail && (
          <section className="bf-card bf-detailcard" aria-label="The picked request">
            <div className="bf-scroll">
              {picked
                ? <Detail key={picked.id} b={picked} actorId={actorId} onChanged={changed} showToast={showToast} office={office}
                  onMessage={onMessage} onOpen={onOpen} onBack={narrow ? () => setPhoneDetail(false) : null} />
                : !loading && <div className="bf-empty" style={{ padding: 24, height: '100%' }}><b>Pick a request</b><span>Its details and your answer show here.</span></div>}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
