'use client';

// Dashboard > My bookings - every church service this account asked for, on
// one screen (canvas XcYbAzJfPAMweeSrsGSftk, boards "Bookings" and
// "PhoneBookings"). Nobody picks a pastor: a request goes to every pastor
// free then, and the first to accept takes it.
//   left     the requests: Upcoming · Done · Cancelled
//   middle   the picked one: where it is (5 steps), what is happening now, and
//            what to do next - pay, take a new time, send it to the other
//            pastors, change the time, cancel
//   right    this account's booking notices (a bell on smaller windows)
// On a phone: the list, then the booking on its own screen.

import { useCallback, useEffect, useMemo, useState } from 'react';
import ProofDrop from '@/components/ProofDrop';
import {
  ACTIVE_STATUSES, GIVE_KINDS, PAY_WAYS, dayLabel, peso, phParts, serviceBySlug, shortStamp, timeLabel, whenLabel,
} from '@/lib/bookings';
import { Icon, Modal, SlotPicker, StatusChip, api } from '@/components/bookings/BookingBits';
import { Sheet, ago, answerText, useNarrow, useWidth } from '@/components/bookings/calendarKit';
import '@/components/bookings/bookings.css';
import '@/components/bookings/fit.css';

const DOW3 = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const MESSENGER_URL = 'https://m.me/CebuCityJoyfulSound';
const whereOf = (b) => (b.venueKind === 'venue' ? b.venuePlace || 'At your venue' : b.venuePlace ? `${b.venuePlace}, at the church` : 'At the church');
const shortDay = (iso) => (iso ? dayLabel(phParts(iso).ymd, { year: false, weekday: false }) : '');
const upcoming = (b) => ACTIVE_STATUSES.includes(b.status) || (b.status === 'declined' && new Date(b.startAt).getTime() > Date.now());
const needsMe = (b) => (b.status === 'awaiting_payment' && b.paymentStatus === 'unpaid') || b.status === 'new_time' || (b.status === 'declined' && upcoming(b));

// The church's accounts, and whether card (Stripe) and GCash · Maya · QR Ph
// (HitPay) are switched on - asked for once per page.
let payInfo = null;
const loadPayInfo = () => {
  payInfo ||= fetch('/api/payment-methods').then((r) => r.json()).then((j) => ({
    channels: (Array.isArray(j) ? j : j.data || []).filter((m) => ['bank', 'online'].includes(String(m.category || '').toLowerCase())),
    card: j.card ? !!j.card.ready : true,
    wallet: !!j.wallet?.ready,
  })).catch(() => { payInfo = null; return { channels: [], card: true, wallet: false }; });
  return payInfo;
};

/** Pay to confirm: GCash · Maya · QR Ph (HitPay), card, GCash or bank QR, or at the office. */
function PayBox({ b, actorId, onChanged, showToast, phone = false }) {
  const [info, setInfo] = useState(null);
  const [way, setWay] = useState(b.paymentWay || 'card');
  const [open, setOpen] = useState(!phone);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [file, setFile] = useState(null);
  useEffect(() => {
    let alive = true;
    loadPayInfo().then((i) => {
      if (!alive) return;
      setInfo(i);
      // The way chosen before, if it is still on; else the first one that is.
      setWay((w) => ((w === 'wallet' && !i.wallet) || (w === 'card' && !i.card) ? (i.wallet ? 'wallet' : i.card ? 'card' : 'qr') : w));
    });
    return () => { alive = false; };
  }, []);
  const channels = info ? info.channels : null;
  const ways = Object.entries(PAY_WAYS).filter(([k]) => (k === 'wallet' ? !!info?.wallet : k === 'card' ? info?.card !== false : true));
  // The one big "Pay" on a phone: HitPay when it is on, else card.
  const quick = info?.wallet ? 'wallet' : 'card';

  const payCard = async () => {
    setBusy(true); setMsg('');
    const r = await api('/api/bookings/stripe/checkout', { method: 'POST', body: { actorId, bookingId: b.id } });
    if (r.ok && r.url) { window.location.assign(r.url); return; }
    setBusy(false); setMsg(r.message);
  };
  // GCash, Maya or QR Ph: HitPay's page, then back to My bookings (?wallet=paid).
  const payWallet = async () => {
    setBusy(true); setMsg('');
    const r = await api('/api/bookings/hitpay/checkout', { method: 'POST', body: { actorId, bookingId: b.id } });
    if (r.ok && r.url) { window.location.assign(r.url); return; }
    setBusy(false); setMsg(r.message);
  };
  const sendProof = async () => {
    if (!file) { setMsg('Add the picture or file of your receipt first.'); return; }
    setBusy(true); setMsg('');
    const form = new FormData();
    form.append('actorId', actorId); form.append('bookingId', b.id); form.append('file', file);
    const r = await api('/api/bookings/proof', { method: 'POST', form });
    setBusy(false);
    if (!r.ok) { setMsg(r.message); return; }
    showToast?.('Receipt sent. The church office will check it.', 'success');
    onChanged(r.booking);
  };
  const atOffice = async () => {
    setBusy(true); setMsg('');
    const r = await api(`/api/bookings/${b.id}`, { method: 'PATCH', body: { actorId, action: 'pay-way', way: 'office' } });
    setBusy(false);
    if (!r.ok) { setMsg(r.message); return; }
    showToast?.('The church office knows you will pay there.', 'success');
    onChanged(r.booking);
  };

  if (b.paymentStatus === 'review') {
    return (
      <section className="bk-paybox" aria-label="Payment">
        <div className="bk-paybox-head"><h3>We got your receipt</h3><span>Amount: <b>{peso(b.amount)}</b></span></div>
        <span className="bk-fine">The church office is checking it. Your date is confirmed once they do, and you get an email.</span>
      </section>
    );
  }
  const due = b.payBy ? dayLabel(b.payBy, { year: false }) : '';
  return (
    <>
      {phone && (
        <div className="bk-phone-only" style={{ flexDirection: 'column', gap: 12 }}>
          <div className="bk-amount">
            <small>AMOUNT SET BY YOUR PASTOR</small>
            <b>{peso(b.amount)}</b>
            <span>Due {due}{b.pastorNote ? ` · ${b.pastorNote.slice(0, 60)}${b.pastorNote.length > 60 ? '…' : ''}` : ''}</span>
          </div>
          <button type="button" className="bk-btn gold full" style={{ minHeight: 52, fontSize: 16 }} disabled={busy || !info} onClick={quick === 'wallet' ? payWallet : payCard}>{busy && way === quick ? 'Opening…' : `Pay ${peso(b.amount)}${quick === 'wallet' ? ' by GCash, Maya or QR Ph' : ''}`}</button>
          {!open && <button type="button" className="bk-btn full" onClick={() => { setOpen(true); setWay('qr'); }}>{quick === 'wallet' ? 'Card, bank QR or at the office' : 'GCash, bank QR or at the office'}</button>}
          {msg && !open && <div className="bk-msg err" role="alert">{msg}</div>}
        </div>
      )}
      <section className={`bk-paybox ${phone && !open ? 'bk-desk-only' : ''}`} aria-labelledby={`pay-${b.id}`}>
        <div className="bk-paybox-head">
          <h3 id={`pay-${b.id}`}>Pay to confirm your date</h3>
          <span>Amount set by your pastor: <b>{peso(b.amount)}</b>{due ? ` · due ${due}` : ''}</span>
        </div>
        <div className="bk-radios" role="radiogroup" aria-label="How to pay">
          {ways.map(([k, w]) => (
            <label key={k} className={`bk-radio ${way === k ? 'on' : ''}`}>
              <input type="radio" name={`pay-${b.id}`} checked={way === k} onChange={() => { setWay(k); setMsg(''); }} />
              <span><b>{w.title}</b><small>{w.text}</small></span>
            </label>
          ))}
        </div>
        {way === 'wallet' && (
          <div className="bk-payrow">
            <button type="button" className="bk-btn gold" style={{ minHeight: 52, padding: '0 26px', fontSize: 16 }} disabled={busy} onClick={payWallet}>{busy ? 'Opening HitPay…' : `Pay ${peso(b.amount)}`}</button>
            <span>On HitPay&apos;s page: GCash, or scan the QR Ph code with Maya or any bank app. No receipt to upload.</span>
          </div>
        )}
        {way === 'card' && (
          <div className="bk-payrow">
            <button type="button" className="bk-btn gold" style={{ minHeight: 52, padding: '0 26px', fontSize: 16 }} disabled={busy} onClick={payCard}>{busy ? 'Opening the card form…' : `Pay ${peso(b.amount)} by card`}</button>
            <span>Your receipt is emailed and saved here.</span>
          </div>
        )}
        {way === 'qr' && (
          <>
            {channels === null && <div className="bk-skel" style={{ height: 80 }} />}
            {channels && !channels.length && <span className="bk-fine">The church has not added its GCash or bank details yet. Please pay by card or at the office.</span>}
            {channels && channels.length > 0 && (
              <div className="bk-qr">
                {channels.map((c) => (
                  <div className="bk-qr-card" key={c.id}>
                    <b>{c.name}</b>
                    {c.qr_url && <img src={c.qr_url} alt={`QR code for ${c.name}`} loading="lazy" />}
                    {c.account_name && <span>{c.account_name}</span>}
                    {c.account_number && <span style={{ fontWeight: 600 }}>{c.account_number}</span>}
                  </div>
                ))}
              </div>
            )}
            <span className="bk-fine">Send exactly {peso(b.amount)}, then add a screenshot of the receipt. Write {b.ref} in the message if you can.</span>
            <ProofDrop file={file} onPick={setFile} id={`proof-${b.id}`} />
            <div className="bk-payrow"><button type="button" className="bk-btn gold" disabled={busy || !file} onClick={sendProof}>{busy ? 'Sending…' : 'Send my receipt'}</button></div>
          </>
        )}
        {way === 'office' && (
          <div className="bk-payrow">
            <span>Pay {peso(b.amount)} in cash at the church office{due ? ` by ${due}` : ''}. The office records it, and your date is confirmed.</span>
            {b.paymentWay === 'office'
              ? <span className="bk-st ok sm">The office knows</span>
              : <button type="button" className="bk-btn gold" disabled={busy} onClick={atOffice}>I will pay at the office</button>}
          </div>
        )}
        {msg && <div className="bk-msg err" role="alert">{msg}</div>}
      </section>
    </>
  );
}

/** The five steps and where this booking is on them. */
function trackOf(b) {
  const done = b.status === 'completed';
  const cancelled = b.status === 'cancelled';
  const accepted = !!b.giveKind && !['pending', 'declined', 'new_time'].includes(b.status);
  const paid = b.paymentStatus === 'paid';
  const sent = { label: b.askedCount ? `Sent to ${b.askedCount === 1 ? '1 pastor' : `${b.askedCount} pastors`}` : 'Request sent', when: shortDay(b.createdAt), s: 'done' };
  if (cancelled) {
    return [sent, { label: 'Cancelled', when: shortDay(b.cancelledAt), s: 'off' }, { label: 'Confirmed', when: '—', s: 'next' }, { label: 'Reminders', when: '—', s: 'next' }, { label: 'Done', when: '—', s: 'next' }];
  }
  let answer;
  if (b.open) answer = b.needsReassign ? { label: 'Church office assigns', when: 'Soon', s: 'now' } : { label: 'First pastor accepts', when: 'Waiting', s: 'now' };
  else if (b.status === 'pending') answer = { label: `${short(b.pastorName)} answers`, when: 'Soon', s: 'now' };
  else if (b.status === 'new_time') answer = { label: 'New time suggested', when: shortDay(b.answeredAt), s: 'now' };
  else if (b.status === 'declined') answer = { label: 'Given back', when: shortDay(b.answeredAt), s: 'now' };
  else answer = { label: `${short(b.pastorName) || 'Pastor'} accepted`, when: shortDay(b.answeredAt), s: 'done' };
  const day = { label: 'Done', when: shortDay(b.startAt), s: done ? 'done' : 'next' };
  if (b.giveKind === 'amount') {
    return [sent, answer,
      { label: `Pay ${peso(b.amount)}`, when: paid ? `Paid ${shortDay(b.paidAt)}` : `By ${dayLabel(b.payBy, { year: false, weekday: false })}`, s: paid ? 'done' : (b.status === 'awaiting_payment' ? 'now' : 'next') },
      { label: 'Confirmed', when: paid ? 'Your date is set' : 'After payment', s: b.status === 'confirmed' || done ? 'done' : 'next' },
      day];
  }
  return [sent, answer,
    { label: 'Confirmed', when: b.giveKind ? GIVE_KINDS[b.giveKind].title : 'When accepted', s: accepted || done ? 'done' : 'next' },
    { label: 'Reminders', when: done ? 'Sent' : '1 day and 2 hours before', s: done ? 'done' : 'next' },
    day];
}

const short = (name) => String(name || '').replace(/^Ptr\.\s+/i, 'Ptr. ');
const ini = (name) => String(name || '').replace(/^(Ptr\.|Pastor|Dr\.|Rev\.)\s+/i, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
const names = (list) => (list.length <= 1 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);

/** The coloured box: what is happening now, in one line. */
function nowOf(b) {
  const pastor = b.pastorName || 'Your pastor';
  if (b.status === 'cancelled') return { tone: 'grey', title: 'This request was cancelled', line: 'The pastors asked were told, and the time is free again.' };
  if (b.status === 'completed') return { tone: 'grey', title: 'Done', line: `${pastor} marked it as done${b.completedAt ? ` on ${dayLabel(phParts(b.completedAt).ymd, { year: false })}` : ''}. Thank you for letting us serve you.` };
  if (b.open && b.needsReassign) return { tone: 'gold', title: 'No pastor has accepted yet', line: 'The church office is finding one for you. You hear by bell and email; there is nothing else to do.' };
  if (b.open) {
    const who = b.askedNames?.length ? names(b.askedNames) : `${b.askedCount} pastors`;
    return { tone: 'gold', title: 'Waiting for the first pastor to accept', line: `Sent to ${who} ${ago(b.openedAt)}. Whoever says yes first is your pastor.` };
  }
  if (b.status === 'pending') return { tone: 'gold', title: `Waiting for ${pastor}`, line: `The church office asked ${pastor} to take it. You hear by bell and email.` };
  if (b.status === 'new_time') return { tone: 'gold', title: `New time: ${whenLabel(b.proposedStartAt)}`, line: `${pastor} cannot do ${whenLabel(b.startAt, { year: false })}. Take the new time, or send your request to the other pastors. The old time is held until you answer.` };
  if (b.status === 'declined') return { tone: 'gold', title: `${pastor} gave it back`, line: b.declineReason ? `“${b.declineReason}” Send it to the other pastors free then; your date and time stay the same.` : 'Send it to the other pastors free then; your date and time stay the same.' };
  if (b.status === 'awaiting_payment') {
    if (b.paymentStatus === 'review') return { tone: 'gold', title: 'We got your receipt', line: 'The church office is checking it. Your date is confirmed once they do.' };
    return { tone: 'gold', title: `Pay ${peso(b.amount)} by ${dayLabel(b.payBy, { year: false })}`, line: `${pastor} accepted and asked for ${peso(b.amount)}. Pay by then to keep the date.` };
  }
  const give = b.giveKind === 'free' ? 'It is free.' : b.giveKind === 'love' ? 'A love offering: give as you wish on the day.'
    : b.giveKind === 'donation' ? 'A donation to the church, if you wish. It is recorded in Giving.' : b.paymentStatus === 'paid' ? `Paid ${peso(b.paidAmount)}${b.receiptNo ? ` · receipt ${b.receiptNo}` : ''}.` : '';
  return { tone: 'green', title: 'All set', line: `${pastor} leads it. ${give} Reminders come 1 day and 2 hours before.` };
}

function Detail({ b, actorId, onChanged, showToast, onMessage, onGive, onBook, canMessage, onBack }) {
  const [dialog, setDialog] = useState(null); // 'time' | 'cancel'
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState('');
  const [msg, setMsg] = useState('');
  const act = async (action, extra = {}, done = '') => {
    setBusy(true); setMsg('');
    const r = await api(`/api/bookings/${b.id}`, { method: 'PATCH', body: { actorId, action, ...extra } });
    setBusy(false);
    if (!r.ok) { setMsg(r.message); return false; }
    if (done) showToast?.(done, 'success');
    setDialog(null);
    onChanged(r.booking);
    return true;
  };
  const service = serviceBySlug(b.serviceSlug);
  const future = new Date(b.startAt).getTime() > Date.now();
  const track = trackOf(b);
  const now = nowOf(b);
  const answers = (service?.fields || []).filter((f) => b.details?.[f.key]);
  const live = ACTIVE_STATUSES.includes(b.status) && future;
  let who;
  if (b.open && b.needsReassign) who = { ini: 'SH', cls: 'gold2', name: 'Church office', sub: 'Assigning a pastor' };
  else if (b.open) who = { ini: '?', cls: 'gold', name: 'First to accept', sub: `${b.askedCount} ${b.askedCount === 1 ? 'pastor' : 'pastors'} asked` };
  else if (b.pastorName && b.status !== 'cancelled') who = { ini: ini(b.pastorName), cls: '', name: b.pastorName, sub: b.status === 'completed' ? 'Led it' : b.answeredAt ? `Accepted ${shortDay(b.answeredAt)}` : 'Your pastor' };
  else who = { ini: '—', cls: 'soft', name: 'No pastor', sub: b.status === 'cancelled' ? 'Cancelled' : 'Not yet' };

  return (
    <article className="bf-mb" id={`bk-${b.id}`} aria-labelledby={`bk-t-${b.id}`}>
      {onBack && <button type="button" className="bf-linkbtn" style={{ alignSelf: 'flex-start' }} onClick={onBack}>‹ My bookings</button>}
      <div className="bf-mb-top">
        <div className="bf-mb-t">
          <StatusChip b={b} small />
          <h2 id={`bk-t-${b.id}`}>{b.serviceName}</h2>
          <span>{whenLabel(b.startAt)} · {whereOf(b)}</span>
        </div>
        <div className="bf-mb-who">
          <span className={`bf-gh-av ${who.cls}`} aria-hidden="true">{who.ini}</span>
          <span><b>{who.name}</b><span>{who.sub}</span></span>
        </div>
      </div>

      <ol className="bf-track" aria-label="Where it is">
        {track.map((t, i) => <li key={`${t.label}-${i}`} className={t.s}><i aria-hidden="true">{t.s === 'done' ? '✓' : i + 1}</i><b>{t.label}</b><small>{t.when}</small></li>)}
      </ol>

      <div className={`bf-nowbox ${now.tone}`} role="status">
        <b>{now.title}</b>
        <span>{now.line}</span>
        {b.pastorNote && ['awaiting_payment', 'confirmed', 'new_time'].includes(b.status) && <span className="bf-quote">“{b.pastorNote}” · {b.pastorName}</span>}
        {b.status === 'new_time' && future && (
          <div className="bf-two">
            <button type="button" className="bf-btn gold" disabled={busy} onClick={() => act('take-time', {}, 'You took the new time.')}>Take the new time</button>
            <button type="button" className="bf-btn" disabled={busy} onClick={() => act('resend', {}, 'Sent to the other pastors free then.')}>Send to the other pastors</button>
          </div>
        )}
        {b.status === 'declined' && future && (
          <div className="bf-two"><button type="button" className="bf-btn gold" disabled={busy} onClick={() => act('resend', {}, 'Sent to the other pastors free then.')}>Send to the other pastors</button></div>
        )}
        {b.status === 'confirmed' && b.giveKind === 'donation' && (
          <div className="bf-two"><button type="button" className="bf-btn gold" onClick={() => onGive?.('donations')}>Give a donation</button></div>
        )}
      </div>

      {b.status === 'awaiting_payment' && b.giveKind === 'amount' && (
        <PayBox b={b} actorId={actorId} onChanged={onChanged} showToast={showToast} phone />
      )}

      {msg && <p className="bf-note-box red" role="alert">{msg}</p>}

      {answers.length > 0 && (
        <dl className="bf-answers" aria-label={`Your answers (${b.ref})`}>
          {answers.map((f) => <div key={f.key}><dt>{f.label}</dt><dd>{answerText(f, b.details[f.key])}</dd></div>)}
          {b.note && <div><dt>Your note</dt><dd>“{b.note}”</dd></div>}
          <div><dt>Booking</dt><dd>{b.ref}</dd></div>
        </dl>
      )}

      {dialog === 'cancel' && (
        <div className="bf-confirm" role="alertdialog" aria-label="Cancel this request?">
          <b>Cancel your {b.serviceName}?</b>
          <span>{b.open ? 'The pastors asked are told, and the time is free again.' : 'Your pastor and the church office are told.'}{b.paymentStatus === 'paid' ? ' You paid for it: the church office will contact you about a refund.' : ''}</span>
          <label className="bf-f" htmlFor={`bk-cancel-${b.id}`}>Why <span className="bf-opt">(optional)</span>
            <textarea id={`bk-cancel-${b.id}`} className="bk-in" rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
          <div className="bf-two">
            <button type="button" className="bf-btn" onClick={() => setDialog(null)}>Keep it</button>
            <button type="button" className="bf-btn ink" disabled={busy} onClick={() => act('cancel', { reason }, 'Booking cancelled.')}>{busy ? 'Cancelling…' : 'Yes, cancel it'}</button>
          </div>
        </div>
      )}

      <div className="bf-mb-acts">
        {live && (canMessage && b.pastorId && onMessage
          ? <button type="button" className="bf-btn small" onClick={() => onMessage(b.pastorId)}>Message {short(b.pastorName)}</button>
          : <a className="bf-btn small" href={MESSENGER_URL} target="_blank" rel="noopener noreferrer">Message the church office</a>)}
        {live && b.status !== 'new_time' && <button type="button" className="bf-btn small" onClick={() => setDialog('time')}>Change the time</button>}
        {live && dialog !== 'cancel' && <button type="button" className="bf-btn small red" onClick={() => setDialog('cancel')}>Cancel</button>}
        {!live && <button type="button" className="bf-btn small gold" onClick={() => onBook?.(b.serviceSlug)}>Book again</button>}
      </div>

      {dialog === 'time' && (
        <Modal title="Change the time" onClose={() => setDialog(null)}>
          <span className="bk-fine">{b.pastorId ? `${b.pastorName}'s open times. They answer again.` : 'Times when a pastor is free. It goes to the pastors free then.'}{b.paymentStatus === 'paid' ? ' What you paid stays on the booking.' : ''}</span>
          {msg && <div className="bk-msg err" role="alert">{msg}</div>}
          <SlotPicker slug={b.serviceSlug} pastorId={b.pastorId} exceptId={b.id} startMonth={phParts(b.startAt).ymd.slice(0, 7)} busy={busy}
            cta="Ask for this time" onPick={({ ymd, hm }) => act('new-time', { ymd, hm }, b.pastorId ? 'Sent. Your pastor will answer.' : 'Sent to the pastors free then.')} />
        </Modal>
      )}
    </article>
  );
}

const TABS = [['upcoming', 'Upcoming'], ['done', 'Done'], ['cancelled', 'Cancelled']];

export default function MyBookings({ userData, active = true, focus = null, showToast, onMessage, onGive, onBook, canMessage = false, isOffice = false }) {
  const actorId = userData?.id;
  const narrow = useNarrow(900);
  // Notifications get their own column only when there is room for three
  // (about 1060px of page: a 1440 screen with the sidebar open); else a bell.
  const wideWindow = !useNarrow(1240);
  const [frameRef, frameW] = useWidth();
  const wide = frameW ? frameW >= 1060 : wideWindow;
  const [state, setState] = useState({ bookings: [], notes: [], loading: true, error: '' });
  const [tab, setTab] = useState('upcoming');
  const [openId, setOpenId] = useState(null);
  const [phoneDetail, setPhoneDetail] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const [banner, setBanner] = useState(null);

  const load = useCallback(async () => {
    if (!actorId) return;
    const r = await api(`/api/bookings?actorId=${encodeURIComponent(actorId)}&scope=mine`);
    setState((s) => ({ bookings: r.ok ? r.bookings : s.bookings, notes: r.ok ? r.notes || [] : s.notes, loading: false, error: r.ok ? '' : r.message }));
  }, [actorId]);
  useEffect(() => { if (active) load(); }, [active, load]);
  useEffect(() => {
    if (!active) return undefined;
    const t = setInterval(load, 45000);
    return () => clearInterval(t);
  }, [active, load]);

  // Back from Stripe (?card=paid&b=..) or HitPay (?wallet=paid&b=..), or a
  // notice that names a booking.
  useEffect(() => {
    if (!active) return;
    const q = new URLSearchParams(window.location.search);
    const card = q.get('card');
    const wallet = q.get('wallet');
    const b = q.get('b');
    if (b) { setOpenId(b); setPhoneDetail(true); }
    if (card) {
      setBanner(card === 'paid' ? { ok: true, text: 'Payment received. Thank you! Your date is confirmed, and the receipt is in your email.' }
        : card === 'processing' ? { ok: true, text: 'Your card payment is still going through. We will tell you when it is done.' }
          : card === 'refunded' ? { ok: false, text: 'This booking was already paid or cancelled, so your card payment was given back.' }
            : { ok: false, text: 'The card payment was not finished. You can try again, or pay another way.' });
    } else if (wallet) {
      setBanner(wallet === 'paid' ? { ok: true, text: 'Payment received through HitPay. Thank you! Your date is confirmed, and the receipt is in your email.' }
        : wallet === 'processing' ? { ok: true, text: 'Your payment is still going through. We will tell you when it is done.' }
          : wallet === 'refunded' ? { ok: false, text: 'This booking was already paid or cancelled, so your payment was given back through HitPay.' }
            : wallet === 'manual' ? { ok: false, text: 'This booking was already paid or cancelled. The church office will send your QR Ph payment back.' }
              : { ok: false, text: 'The payment was not finished. You can try again, or pay another way.' });
    }
    if (card || wallet || b) {
      q.delete('card'); q.delete('wallet'); q.delete('b');
      const rest = q.toString();
      window.history.replaceState(window.history.state, '', `${window.location.pathname}${rest ? `?${rest}` : ''}`);
      if (card === 'paid' || wallet === 'paid') load();
    }
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (focus?.id) { setOpenId(focus.id); setTab('upcoming'); setPhoneDetail(true); } }, [focus]);

  const { bookings, notes, loading, error } = state;
  const groups = useMemo(() => ({
    upcoming: bookings.filter(upcoming),
    done: bookings.filter((b) => b.status === 'completed').reverse(),
    cancelled: bookings.filter((b) => b.status === 'cancelled' || (b.status === 'declined' && !upcoming(b))).reverse(),
  }), [bookings]);
  // A booking asked for by id opens in its own tab.
  const byId = bookings.find((b) => b.id === openId);
  const shownTab = byId ? (groups.done.includes(byId) ? 'done' : groups.cancelled.includes(byId) ? 'cancelled' : 'upcoming') : tab;
  const list = groups[shownTab];
  const picked = list.find((b) => b.id === openId) || (narrow ? null : (list.find(needsMe) || list[0])) || null;
  const unread = notes.filter((n) => !n.is_read);

  const changed = (b) => {
    setState((s) => ({ ...s, bookings: s.bookings.map((x) => (x.id === b.id ? b : x)) }));
    setOpenId(b.id);
    setTimeout(load, 300);
  };
  const markRead = async (ids) => {
    if (!ids.length) return;
    setState((s) => ({ ...s, notes: s.notes.map((n) => (ids.includes(n.id) ? { ...n, is_read: true } : n)) }));
    await Promise.all(ids.map((id) => fetch('/api/notifications', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) }).catch(() => {})));
  };
  const openNote = (n) => {
    markRead(n.is_read ? [] : [n.id]);
    const id = new URLSearchParams(String(n.link || '').split('?')[1] || '').get('b');
    if (id) { setOpenId(id); setPhoneDetail(true); setShowNotes(false); }
  };
  const book = (slug) => (onBook ? onBook(slug) : window.location.assign(slug ? `/book-a-service/${encodeURIComponent(slug)}` : '/book-a-service'));

  const notesBox = (
    <>
      <div className="bf-tray-h"><h2>Notifications</h2>{unread.length > 0 && <button type="button" className="bf-linkbtn" onClick={() => markRead(unread.map((n) => n.id))}>Mark all read</button>}</div>
      {!notes.length && <span className="bf-fine">Nothing yet. When you book, every answer shows here.</span>}
      {notes.map((n) => (
        <button key={n.id} type="button" className={`bf-noteitem ${n.is_read ? '' : 'unread'}`} onClick={() => openNote(n)}>
          <i aria-hidden="true" />
          <span><span>{n.message || n.title}</span><small>{shortStamp(n.created_at)}</small></span>
        </button>
      ))}
      <span className="bf-fine" style={{ marginTop: 'auto' }}>Each of these is also emailed to you.</span>
    </>
  );

  const showList = !narrow || !phoneDetail || !picked;
  const showDetail = !narrow || (phoneDetail && picked);

  return (
    <div className="bk-dash bf" ref={frameRef}>
      <div className="bf-head">
        <div className="bf-head-t">
          <h1>My bookings</h1>
          <span>{isOffice ? 'Services you asked for yourself. The church’s bookings are in Church Bookings.' : 'Every service you asked for, and where it is now.'}</span>
        </div>
        {(!wide || narrow) && (
          <button type="button" className="bf-round bf-bell" aria-label={`Notifications${unread.length ? `, ${unread.length} new` : ''}`} aria-expanded={showNotes} onClick={() => setShowNotes((v) => !v)}>
            <Icon.bell />{unread.length > 0 && <span className="dot" />}
          </button>
        )}
        <button type="button" className="bf-pillbtn gold" onClick={() => book()}>+ Book a service</button>
      </div>

      {banner && <p className={`bf-note-box ${banner.ok ? 'green' : 'red'}`} role="status">{banner.text} <button type="button" className="bf-linkbtn" onClick={() => setBanner(null)}>Close</button></p>}
      {error && <p className="bf-note-box red" role="alert">{error}</p>}

      <div className="bf-body">
        {showList && (
          <section className="bf-card bf-mblist" aria-label="Your requests">
            <div className="bf-tabs" role="tablist" aria-label="Show">
              {TABS.map(([k, label]) => (
                <button key={k} type="button" role="tab" aria-selected={shownTab === k} onClick={() => { setTab(k); setOpenId(null); setPhoneDetail(false); }}>
                  {label}{groups[k].length ? <span className={`n ${k === 'upcoming' ? '' : 'grey'}`}>{groups[k].length}</span> : null}
                </button>
              ))}
            </div>
            <div className="bf-scroll" role="tabpanel">
              {loading && !bookings.length && <div className="bf-skel" style={{ margin: 14, minHeight: 200 }} />}
              {!loading && !list.length && (
                <div className="bf-empty" style={{ padding: 24 }}>
                  <b>{shownTab === 'upcoming' ? 'No bookings yet' : shownTab === 'done' ? 'Nothing done yet' : 'Nothing cancelled'}</b>
                  {shownTab === 'upcoming' && <span>Weddings, dedications, house blessings, counseling, ISOM and more. Pick a service and a time; the first pastor free then takes it.</span>}
                  {shownTab === 'upcoming' && <button type="button" className="bf-btn gold small" onClick={() => book()}>Book a service</button>}
                </div>
              )}
              {list.map((b) => {
                const at = phParts(b.startAt);
                return (
                  <button key={b.id} type="button" className="bf-row" aria-current={picked?.id === b.id ? 'true' : undefined} onClick={() => { setOpenId(b.id); setPhoneDetail(true); }}>
                    <span className="bf-row-date" aria-hidden="true"><small>{DOW3[at.dow ?? new Date(`${at.ymd}T00:00:00Z`).getUTCDay()]}</small><b>{Number(at.ymd.slice(8))}</b><small>{dayLabel(at.ymd, { year: false, weekday: false }).split(' ')[0].toUpperCase()}</small></span>
                    <span className="bf-row-t">
                      <b>{b.serviceName}{needsMe(b) && <em className="bf-needs">NEEDS YOU</em>}</b>
                      <span>{timeLabel(at.hm)} · {b.pastorName || (b.open ? (b.needsReassign ? 'The church office is assigning' : 'Waiting for a pastor') : 'No pastor')}</span>
                      <StatusChip b={b} small />
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}
        {showDetail && (
          <section className="bf-card bf-detailcard" aria-label="The picked booking">
            <div className="bf-scroll">
              {picked
                ? <Detail key={picked.id} b={picked} actorId={actorId} onChanged={changed} showToast={showToast} onMessage={onMessage} onGive={onGive}
                  onBook={book} canMessage={canMessage} onBack={narrow ? () => setPhoneDetail(false) : null} />
                : !loading && <div className="bf-empty" style={{ padding: 24, height: '100%' }}><b>Pick a booking</b><span>Where it is, and what to do next, shows here.</span></div>}
            </div>
          </section>
        )}
        {wide && !narrow && <aside className="bf-box bf-notes" aria-label="Notifications">{notesBox}</aside>}
      </div>

      {showNotes && (!wide || narrow) && (
        <Sheet label="Notifications" onClose={() => setShowNotes(false)}>
          {notesBox}
          <button type="button" className="bf-btn" onClick={() => setShowNotes(false)}>Close</button>
        </Sheet>
      )}
    </div>
  );
}
