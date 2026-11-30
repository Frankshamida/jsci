'use client';

// The pieces of Create / Edit Event that sit around the page's own fields
// (app/dashboard/page.js keeps the fields and their logic):
//
//   EventStepRail      the steps down the left: done, current, "2 to fix", Joy's count
//   EventStepBanner    what to fix on this step, each line jumping to its field
//   EventPreviewCard   the event as the homepage will show it, as it is typed
//   EventJoyNotes      Joy's notes from the church's own past events
//   EventJoyDraft      "Draft it with Joy": one line in, every step filled
//   JoySuggest         the ✦ Suggest pill on a field and its choices
//   JoyMark            "✦ Joy · Keep · Undo" under a field Joy filled
//   EventReview        step 6: Joy's check of everything, and a summary
//   makeEventPoster    a simple poster from the name, date and venue (a File)

import { useEffect, useRef, useState } from 'react';
import { EVENT_STEP_META, EVENT_FIELD_LABELS, eventStepOf, shortDay, wallDate } from '@/lib/eventChecks';
import { fmtTime, kindByKey } from '@/lib/eventJoy';
import './eventEditor.css';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function EventStepRail({ step, onStep, checks, tried = [], visited = [], joyCounts = {}, title, onBack, saving }) {
  // On a phone the steps are a strip that scrolls sideways: keep the current
  // one in view.
  const listRef = useRef(null);
  useEffect(() => {
    const list = listRef.current;
    const cur = list && list.querySelector('.evx-st.cur');
    if (cur && list.scrollWidth > list.clientWidth) list.scrollLeft = Math.max(0, cur.parentElement.offsetLeft - 16);
  }, [step]);
  const ready = [0, 1, 2, 3, 4].filter((i) => !Object.values(checks).some((v) => v.e && v.step === i)).length;
  return (
    <aside className="evx-rail">
      <button type="button" className="evx-back" onClick={onBack} disabled={saving}><i className="fas fa-arrow-left"></i> Back to Events</button>
      <h2>{title}</h2>
      <ol className="evx-steps" ref={listRef}>
        {EVENT_STEP_META.map((s, i) => {
          const errs = Object.values(checks).filter((v) => v.e && v.step === i).length;
          const shown = tried.includes(i) ? errs : 0;
          const state = shown ? 'bad' : (i !== step && i < 5 && visited.includes(i) && !errs ? 'done' : '');
          return (
            <li key={s.title}>
              <button type="button" className={`evx-st ${state} ${i === step ? 'cur' : ''}`} onClick={() => onStep(i)} aria-current={i === step ? 'step' : undefined}>
                <span className="evx-n">{state === 'done' ? <i className="fas fa-check"></i> : state === 'bad' ? '!' : i + 1}</span>
                <span className="evx-tx"><b>{s.title}</b><small>{shown ? `${shown} to fix` : s.sub}</small></span>
                {joyCounts[i] > 0 && <span className="evx-pill joy" title={`Joy filled ${joyCounts[i]} here`}><i className="fas fa-wand-magic-sparkles"></i>{joyCounts[i]}</span>}
              </button>
            </li>
          );
        })}
      </ol>
      <div className="evx-ready">
        <b>{ready} of 5 steps ready</b>
        <div className="evx-meter"><i style={{ width: `${ready * 20}%` }}></i></div>
        <span>{ready === 5 ? 'Ready to publish.' : 'Nothing is lost when you move between steps.'}</span>
      </div>
    </aside>
  );
}

export function EventStepBanner({ items, onGoto }) {
  if (!items.length) return null;
  return (
    <div className="evx-banner" role="alert">
      <i className="fas fa-triangle-exclamation"></i>
      <div>
        <b>{items.length} thing{items.length === 1 ? '' : 's'} to fix on this step</b>
        <ul>{items.map(([k, v]) => <li key={k}><button type="button" onClick={() => onGoto(k)}>{EVENT_FIELD_LABELS[k] || k}: {v.e}</button></li>)}</ul>
      </div>
    </div>
  );
}

// The fee as a person reads it on the card.
export function formFeeText(form) {
  if (!form.hasFee) return 'Free';
  const tiers = (form.priceTiers || []).filter((t) => String(t.label || '').trim() && Number(t.fee) >= 0 && String(t.fee ?? '').trim() !== '');
  if (tiers.length) {
    const fees = tiers.map((t) => Number(t.fee)); const lo = Math.min(...fees); const hi = Math.max(...fees);
    return hi <= 0 ? 'Free' : lo === hi ? `₱${hi}` : `₱${lo}–₱${hi}`;
  }
  const fee = Number(form.registrationFee) || 0;
  const eb = Number(form.earlyBirdPrice) || 0;
  if (eb > 0 && eb < fee) return `₱${eb} early bird`;
  return fee > 0 ? `₱${fee}` : 'Free';
}
export function formWhenText(form) {
  const s = form.sessions || []; const a = wallDate(s[0]?.startDate ? `${s[0].startDate}` : form.eventDate, s[0]?.startTime);
  const z = s[s.length - 1]; const b = wallDate(z?.endDate || form.endDate, z?.endTime);
  if (!a) return 'Date to be set';
  const sameDay = !b || a.toDateString() === b.toDateString();
  return `${shortDay(a)}${sameDay ? '' : ` – ${shortDay(b)}`} · ${fmtTime(`${String(a.getHours()).padStart(2, '0')}:${String(a.getMinutes()).padStart(2, '0')}`)}`;
}

export function EventPreviewCard({ form, imageUrl }) {
  const s = form.sessions || [];
  const a = wallDate(s[0]?.startDate || form.eventDate, s[0]?.startTime);
  const d = String(form.description || '').trim();
  const where = [form.location, form.loc_city].filter(Boolean).join(', ');
  return (
    <div>
      <h3 className="evx-side-h">How it looks on the homepage</h3>
      <article className="evx-pv">
        <div className="evx-pv-pic">
          {imageUrl ? <img src={imageUrl} alt="" /> : <div className="evx-pv-ph"><i className="fas fa-image"></i><span>Your picture</span></div>}
          {a && <span className="evx-pv-date">{MON[a.getMonth()]}<b>{a.getDate()}</b></span>}
          {!form.isPublished && <span className="evx-pill evx-pv-hidden">Hidden</span>}
        </div>
        <div className="evx-pv-body">
          <h4>{String(form.title || '').trim() || <i>Event name</i>}</h4>
          <p><i className="fas fa-calendar-day"></i> {formWhenText(form)}</p>
          <p><i className="fas fa-location-dot"></i> {where || 'Venue'}</p>
          <p className="evx-pv-desc">{d ? `${d.slice(0, 120)}${d.length > 120 ? '…' : ''}` : <i>Your description shows here.</i>}</p>
          <div className="evx-pv-foot"><b>{formFeeText(form)}</b><span className="evx-pv-btn">{form.registrationRequired ? 'Register' : 'See details'}</span></div>
          {form.registrationRequired && form.maxParticipants && (
            <small>{form.maxParticipants} seats{form.registrationDeadline ? ` · register by ${shortDay(wallDate(form.registrationDeadline))}` : ''}</small>
          )}
        </div>
      </article>
    </div>
  );
}

export function EventJoyNotes({ notes }) {
  return (
    <div className="evx-notes">
      <h4><i className="fas fa-wand-magic-sparkles"></i> Joy’s notes</h4>
      <ul>{notes.map((n) => <li key={n}>{n}</li>)}</ul>
      <small>From your church’s own events.</small>
    </div>
  );
}

const EXAMPLES = [
  { short: 'Youth camp', text: 'Youth camp Dec 28–30 at Camp Bethel, Talisay, Cebu, ages 13–19, ₱500, 150 slots' },
  { short: 'Outreach', text: 'Christmas outreach Dec 19 9am at Pasil, Cebu City, free' },
  { short: 'Couples night', text: 'Couples night Feb 14 6pm at the church, ₱800, 40 seats' },
];
export function EventJoyDraft({ onDraft, onUndo, result }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const go = async (t) => {
    const line = String(t ?? text).trim();
    if (line.length < 8) { setErr('Tell Joy a little more: what it is, when and where.'); return; }
    setErr(''); setBusy(true);
    try { await onDraft(line); } catch (e) { setErr(e.message || 'Joy could not draft that just now.'); } finally { setBusy(false); }
  };
  return (
    <div className={`evx-joybox ${busy ? 'busy' : ''}`}>
      <div className="evx-jb-h">
        <span className="evx-orb"><i className="fas fa-wand-magic-sparkles"></i></span>
        <div><b>Draft it with Joy</b><span>Describe the event in one line. Joy fills every step from it and from your past events; you check and keep what is right.</span></div>
      </div>
      <div className="evx-jb-in">
        <textarea rows={2} value={text} onChange={(e) => { setText(e.target.value); if (err) setErr(''); }} disabled={busy}
          placeholder="e.g. Youth camp Dec 28–30 at Camp Bethel, Talisay, Cebu, ages 13–19, ₱500, 150 slots" aria-label="Describe your event" />
        <button type="button" className="evx-btn evx-btn-p" onClick={() => go()} disabled={busy}>
          <i className={`fas ${busy ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'}`}></i> {busy ? 'Drafting…' : 'Draft it'}
        </button>
      </div>
      {err && <p className="evx-msg e"><i className="fas fa-triangle-exclamation"></i> {err}</p>}
      <div className="evx-jb-ex">Try:{EXAMPLES.map((x) => <button key={x.short} type="button" disabled={busy} onClick={() => { setText(x.text); go(x.text); }}>{x.short}</button>)}</div>
      {result && (
        <p className="evx-jb-done">
          <i className="fas fa-check"></i> Joy filled {result.count} field{result.count === 1 ? '' : 's'} across the steps{result.ai ? '' : ' (from your words; the AI was not used)'}. Fields with a dashed gold edge are hers until you keep or change them.
          {result.notes.length > 0 && ` ${result.notes.join(' ')}`}
          {' '}<button type="button" className="evx-link" onClick={onUndo}>Undo all</button>
        </p>
      )}
    </div>
  );
}

export function JoySuggestBtn({ k, open, onToggle }) {
  return (
    <button type="button" className="evx-pill joy evx-sg" aria-expanded={open === k} onClick={() => onToggle(open === k ? null : k)}>
      <i className="fas fa-wand-magic-sparkles"></i>Suggest
    </button>
  );
}
export function JoySuggestRow({ k, open, options, onPick, busyKey }) {
  if (open !== k) return null;
  return (
    <div className="evx-sugg" role="group" aria-label="Joy’s suggestions">
      {options.map((o, i) => (
        <button key={`${o.label}-${i}`} type="button" disabled={(!o.patch && !o.sessions && !o.ai && !o.poster && !o.merch) || busyKey === k} onClick={() => onPick(k, o)}>
          <b>{o.label}</b>{o.sub && <small>{o.sub}</small>}
        </button>
      ))}
      {busyKey === k && <span className="evx-sugg-busy"><i className="fas fa-spinner fa-spin"></i> Joy is writing…</span>}
    </div>
  );
}
export function JoyMark({ k, active, onKeep, onUndo }) {
  if (!active) return null;
  return (
    <div className="evx-joymark" title="Joy filled this. Keep it, or undo to go back.">
      <span><i className="fas fa-wand-magic-sparkles"></i> Joy</span>
      <button type="button" onClick={() => onKeep(k)}>Keep</button>
      <button type="button" onClick={() => onUndo(k)}>Undo</button>
    </div>
  );
}

export function EventReview({ form, checks, merch = [], payCount = 0, joyCount = 0, onKeepAll, onGoto, onFix, onStep }) {
  const errs = Object.entries(checks).filter(([, v]) => v.e);
  const warns = Object.entries(checks).filter(([, v]) => v.w);
  const tips = [];
  if (form.registrationRequired && !String(form.contactNumber || '').trim()) tips.push({ m: 'Add a contact number so people can ask questions.', go: 'contactNumber' });
  if (!form.isPublished) tips.push({ m: 'It will be saved hidden. Switch on Published in Basics when it is ready.', step: 0 });
  if (joyCount) tips.push({ m: `${joyCount} field${joyCount === 1 ? ' is' : 's are'} still marked as Joy’s.`, keep: true });
  const extra = warns.length + tips.length;
  const s = form.sessions || [];
  const when = s.length ? s.map((x, i) => {
    const a = wallDate(x.startDate, x.startTime); const b = wallDate(x.endDate, x.endTime);
    return <li key={i}>{s.length > 1 && <b>{x.title || `Session ${i + 1}`}: </b>}{a ? shortDay(a) : 'No date'}, {fmtTime(x.startTime) || '–'} to {x.endDate && x.endDate !== x.startDate && b ? `${shortDay(b)}, ` : ''}{fmtTime(x.endTime) || '–'}</li>;
  }) : <li>{formWhenText(form)}</li>;
  const sec = (i, title, body) => (
    <section className="evx-sum-s">
      <div className="evx-sum-h"><h3>{title}</h3><button type="button" className="evx-link" onClick={() => onStep(i)}>Edit</button></div>
      {body}
    </section>
  );
  return (
    <div className="evt-step-panel evx-review">
      <div className={`evx-check ${errs.length ? 'bad' : 'ok'}`}>
        <div className="evx-check-h">
          <i className={`fas ${errs.length ? 'fa-triangle-exclamation' : 'fa-circle-check'}`}></i>
          <div>
            <b>{errs.length ? `Joy found ${errs.length} thing${errs.length === 1 ? '' : 's'} to fix before publishing` : 'Joy checked everything. It is ready.'}</b>
            <span>{extra ? `Plus ${extra} suggestion${extra === 1 ? '' : 's'}.` : 'No suggestions.'}</span>
          </div>
        </div>
        {errs.length + extra > 0 && (
          <ul className="evx-check-list">
            {errs.map(([k, v]) => (
              <li key={k} className="e"><i className="fas fa-circle-exclamation"></i><button type="button" onClick={() => onGoto(k)}>{EVENT_STEP_META[eventStepOf(k)].title}, {EVENT_FIELD_LABELS[k] || k}: {v.e}</button></li>
            ))}
            {warns.map(([k, v]) => (
              <li key={k} className="w"><i className="fas fa-triangle-exclamation"></i><span>{EVENT_FIELD_LABELS[k] || k}: {v.w}</span>
                {v.fix ? <button type="button" className="evx-fix" onClick={() => onFix(k)}>{v.fix.label}</button> : <button type="button" className="evx-link" onClick={() => onGoto(k)}>Look</button>}
              </li>
            ))}
            {tips.map((t) => (
              <li key={t.m}><i className="fas fa-wand-magic-sparkles"></i><span>{t.m}</span>
                {t.keep ? <button type="button" className="evx-fix" onClick={onKeepAll}>Keep them all</button>
                  : t.go ? <button type="button" className="evx-link" onClick={() => onGoto(t.go)}>Add it</button>
                    : <button type="button" className="evx-link" onClick={() => onStep(t.step)}>Go there</button>}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="evx-sum">
        {sec(0, 'Basics', <><p><b>{String(form.title || '').trim() || <i>No name yet</i>}</b></p><p className="evx-muted">{form.isPublished ? 'Published on the homepage' : 'Hidden from the homepage'} · {form.audience === 'specific' ? `For ${(form.allowedRoles || []).join(', ') || 'no roles yet'}` : 'All roles can join'}</p></>)}
        {sec(1, 'When & where', <><ul className="evx-plain">{when}</ul><p className="evx-muted">{[form.location, form.loc_city, form.loc_province].filter(Boolean).join(', ') || 'No venue yet'}</p></>)}
        {sec(2, 'Registration', form.registrationRequired
          ? <><p>{form.maxParticipants || '–'} seats · opens {form.registrationStartDate ? shortDay(wallDate(form.registrationStartDate)) : '–'}, closes {form.registrationDeadline ? shortDay(wallDate(form.registrationDeadline)) : '–'}</p><p className="evx-muted">{form.contactNumber ? `Questions: ${form.contactName || 'Contact'} · ${form.contactNumber}` : 'No contact number'}</p></>
          : <p>No registration. Anyone can come.</p>)}
        {sec(3, 'Pricing', form.hasFee
          ? <><p>{formFeeText(form)}{Number(form.earlyBirdPrice) > 0 ? ` · regular ₱${Number(form.registrationFee) || 0}` : ''}</p><p className="evx-muted">{payCount ? `${payCount} payment channel${payCount === 1 ? '' : 's'}` : 'No payment channel'}{form.allowOnsitePayment ? ' · pay at the venue' : ''}{(form.addons || []).length ? ` · ${(form.addons || []).length} add-on${(form.addons || []).length === 1 ? '' : 's'}` : ''}</p></>
          : <p>Free{form.allowOnsitePayment ? ' · pay at the venue' : ''}</p>)}
        {sec(4, 'Merchandise', merch.length ? <ul className="evx-plain">{merch.map((m) => <li key={m.id}>{m.name || 'Item without a name'}</li>)}</ul> : <p className="evx-muted">None</p>)}
      </div>
    </div>
  );
}

// A simple poster: gradient in the colour of the kind of event, the name large,
// the date and the venue. 1080 x 1380 like an uploaded one.
export async function makeEventPoster(form, kindKey, churchName = '') {
  const K = kindByKey(kindKey); const h = K.hue;
  const c = document.createElement('canvas'); c.width = 1080; c.height = 1380;
  const x = c.getContext('2d');
  try { await document.fonts.load('800 100px Outfit'); } catch { /* the fallback face is fine */ }
  const g = x.createLinearGradient(0, 0, 1080, 1380); g.addColorStop(0, `hsl(${h},58%,36%)`); g.addColorStop(1, `hsl(${h + 35},66%,15%)`);
  x.fillStyle = g; x.fillRect(0, 0, 1080, 1380);
  x.fillStyle = `hsla(${h + 20},90%,72%,.28)`; x.beginPath(); x.arc(920, 220, 400, 0, 7); x.fill();
  x.fillStyle = `hsla(${h - 25},85%,62%,.2)`; x.beginPath(); x.arc(80, 1320, 480, 0, 7); x.fill();
  x.strokeStyle = 'rgba(255,255,255,.06)'; x.lineWidth = 4;
  for (let i = 0; i < 16; i++) { x.beginPath(); x.moveTo(-160 + i * 88, 1380); x.lineTo(480 + i * 88, 0); x.stroke(); }
  x.fillStyle = 'rgba(255,255,255,.88)'; x.font = '600 38px Outfit, sans-serif'; x.textAlign = 'right';
  x.fillText(String(churchName || '').slice(0, 44), 1000, 120); x.textAlign = 'left';
  x.fillStyle = '#fff'; x.font = '800 108px Outfit, sans-serif';
  const lines = []; let cur = '';
  String(form.title || 'Our event').split(/\s+/).forEach((w) => { const t = cur ? `${cur} ${w}` : w; if (x.measureText(t).width > 920 && cur) { lines.push(cur); cur = w; } else cur = t; });
  lines.push(cur);
  const L4 = lines.slice(0, 4); const top = 1080 - (L4.length - 1) * 116;
  L4.forEach((l, i) => x.fillText(l, 80, top + i * 116));
  x.font = '500 46px Outfit, sans-serif'; x.fillStyle = 'rgba(255,255,255,.92)';
  x.fillText(formWhenText(form), 80, 1200);
  x.fillText([form.location, form.loc_city].filter(Boolean).join(', ').slice(0, 42) || 'Venue to be announced', 80, 1270);
  const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.88));
  if (!blob) throw new Error('Joy could not make the poster on this browser.');
  return new File([blob], 'joy-poster.jpg', { type: 'image/jpeg' });
}
