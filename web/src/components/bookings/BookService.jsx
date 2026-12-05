'use client';

// /church-services/<slug> - one service and its booking form. 1:1 with
// "UI-Book" in the booking screens design.
//   left    what it is, what is included, what to do first, the suggested price
//   right   Book this service: 1 Where · 2 Date and time ·
//           3 About the service (its own questions) · send
// Nobody picks a pastor: the request goes to every pastor free then, and the
// first to accept takes it. Anyone can read it and fill the form in; sending
// needs an account. A visitor's answers are kept in this browser while they
// sign in, and come back.

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ACCESS_LABELS, PRICE_TYPES, bookingBlocked, categoryOf, dayLabel, includedFor, peso, serviceBySlug, timeLabel, todayYmd,
} from '@/lib/bookings';
import { rememberReturn, useViewer } from '@/lib/viewer';
import { Icon, MonthCalendar, TimeButtons, api, timesFor, useAvailability } from '@/components/bookings/BookingBits';
import { clearDraft, readDraft, writeDraft } from '@/lib/bookingForm';
// Lower case inside a sentence, but a short form keeps its capitals (ISOM).
const shortName = (s) => s.name.split(' / ')[0].replace(/ Service$/, '').split(' ').map((w) => (/^[A-Z]{2,}$/.test(w) ? w : w.toLowerCase())).join(' ');

function PriceTiles({ s }) {
  if (s.price === 'free') return <div className="bk-dark-tiles"><div className="bk-dark-tile"><span>Free</span><b>Nothing to pay</b></div></div>;
  if (s.price === 'love') {
    const p = s.prices[0] || { max: 0 };
    return (
      <div className="bk-dark-tiles">
        <div className="bk-dark-tile"><span>Love offering{p.per ? ` ${p.per}` : ''}</span><b>Free – {peso(p.max)}</b></div>
      </div>
    );
  }
  return (
    <div className="bk-dark-tiles">
      {s.prices.map((p) => <div className="bk-dark-tile" key={p.label || 'one'}><span>{p.label || 'Suggested'}</span><b>{peso(p.min)}–{peso(p.max)}</b></div>)}
    </div>
  );
}

function Field({ f, value, onChange, invalid }) {
  const id = `bk-f-${f.key}`;
  const label = <>{f.label}{f.required && <span className="req" aria-hidden="true"> *</span>}</>;
  if (f.kind === 'checks') {
    const list = Array.isArray(value) ? value : [];
    return (
      <fieldset className="bk-f wide bk-fs" aria-invalid={invalid || undefined}>
        <legend style={{ fontSize: 14, fontWeight: 600, marginBottom: 6 }}>{label}</legend>
        <div className="bk-opts">
          {f.options.map((o) => (
            <label key={o} className={`bk-opt ${list.includes(o) ? 'on' : ''}`}>
              <input type="checkbox" checked={list.includes(o)} onChange={(e) => onChange(e.target.checked ? [...list, o] : list.filter((x) => x !== o))} />{o}
            </label>
          ))}
        </div>
        {f.hint && <small>{f.hint}</small>}
      </fieldset>
    );
  }
  const common = { id, className: 'bk-in', 'aria-invalid': invalid || undefined, required: f.required, value: value || '' };
  let input;
  if (f.kind === 'choice') {
    input = (
      <select {...common} onChange={(e) => onChange(e.target.value)}>
        <option value="">Choose…</option>
        {f.options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    );
  } else if (f.kind === 'textarea') {
    input = <textarea {...common} rows={3} maxLength={2000} placeholder={f.placeholder || ''} onChange={(e) => onChange(e.target.value)} />;
  } else {
    input = (
      <input {...common} type={f.kind === 'number' ? 'number' : f.kind === 'date' ? 'date' : 'text'} min={f.kind === 'number' ? 0 : undefined}
        inputMode={f.kind === 'number' ? 'numeric' : undefined} maxLength={400} placeholder={f.placeholder || ''} onChange={(e) => onChange(e.target.value)} />
    );
  }
  return (
    <label className={`bk-f ${f.kind === 'textarea' ? 'wide' : ''}`} htmlFor={id}>
      {label}{input}{f.hint && <small>{f.hint}</small>}
    </label>
  );
}

export default function BookService({ slug }) {
  const s = useMemo(() => serviceBySlug(slug), [slug]);
  const cat = categoryOf(s?.category);
  const { viewer, ready } = useViewer();
  const blocked = viewer ? bookingBlocked(s, viewer) : null;

  const [where, setWhere] = useState(s?.venues.church ? 'church' : 'venue');
  const [place, setPlace] = useState('');
  const [month, setMonth] = useState(todayYmd().slice(0, 7));
  const [ymd, setYmd] = useState('');
  const [hm, setHm] = useState('');
  const [fields, setFields] = useState({});
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [bad, setBad] = useState('');
  const [sent, setSent] = useState(null);
  const restored = useRef(false);
  const { data, loading, error: loadError } = useAvailability(s?.slug, month);

  // A draft kept in this browser: "Your answers are saved as you go".
  useEffect(() => {
    const { draft: d } = readDraft(slug);
    if (d) {
      if (d.where && s?.venues[d.where]) setWhere(d.where);
      setPlace(d.place || ''); setFields(d.fields || {}); setPhone(d.phone || ''); setNote(d.note || '');
      if (d.ymd && d.ymd >= todayYmd()) { setYmd(d.ymd); setMonth(d.ymd.slice(0, 7)); setHm(d.hm || ''); }
    }
    restored.current = true;
    if (window.location.hash === '#book') setTimeout(() => document.getElementById('book')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 300);
  }, [slug]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!restored.current || sent) return;
    // The service's name goes with the answers: the sign-up page and Book a
    // service in the dashboard say it (lib/returnPlan).
    writeDraft(slug, { where, place, fields, phone, note, ymd, hm, name: s?.name || '' });
  }, [slug, where, place, fields, phone, note, ymd, hm, sent, s]);

  const pastors = data?.pastors || [];
  const times = ymd ? timesFor(data, ymd) : [];
  const slot = times.find((t) => t.hm === hm);
  const freeNow = slot ? slot.free.length : 0;

  if (!s) return null;
  const whenText = ymd && hm ? `${dayLabel(ymd)} · ${timeLabel(hm)}` : '';
  const missing = !ymd || !hm ? 'Pick a date and a time.' : (where === 'venue' && place.trim().length < 5) ? 'Add the address of your venue.' : '';

  const setField = (k, v) => setFields((f) => ({ ...f, [k]: v }));

  const send = async () => {
    setError(''); setBad('');
    // Signed out: to sign in (or up) now. The answers are kept, and the rest
    // is checked in Book a service, where the form opens after.
    if (!viewer) {
      const back = `/church-services/${s.slug}#book`;
      rememberReturn(back);
      window.location.assign(`/login?next=${encodeURIComponent(back)}`);
      return;
    }
    if (missing) { setError(missing); return; }
    setBusy(true);
    const r = await api('/api/bookings', {
      method: 'POST',
      body: { actorId: viewer.id, service: s.slug, venueKind: where, venuePlace: place, ymd, hm, fields, phone, note },
    });
    setBusy(false);
    if (!r.ok) {
      setError(r.message);
      if (r.field) setBad(r.field);
      if (r.field === 'when') { setHm(''); }
      return;
    }
    clearDraft(slug);
    setSent(r.booking);
    document.getElementById('book')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const before = [];
  if (s.slug === 'wedding-ceremony') {
    before.push(
      <div className="bk-before" key="counsel">
        <Icon.info stroke="#926C15" style={{ flexShrink: 0, marginTop: 2 }} />
        <span><b>Pre-marital counseling comes first</b><span>If you have not had it yet, the pastor can book it with you. It is a love offering.</span>
          <a href="/church-services/pre-marital-counseling#book">Book Pre-Marital Counseling too</a></span>
      </div>,
    );
  } else if (s.note || s.accessNote) {
    before.push(
      <div className="bk-before" key="note">
        <Icon.info stroke="#926C15" style={{ flexShrink: 0, marginTop: 2 }} />
        <span><b>{s.note || `Who it is for: ${s.accessNote}`}</b><span>{s.where}.</span></span>
      </div>,
    );
  }
  if (cat?.note) before.push(<div className="bk-line-note" key="cat"><Icon.info stroke="#5b5b6b" style={{ flexShrink: 0, marginTop: 2 }} /><span>{cat.note}</span></div>);
  if (s.docs) {
    before.push(
      <div className="bk-line-note" key="docs"><Icon.file stroke="#5b5b6b" style={{ flexShrink: 0, marginTop: 2 }} />
        <span>{s.slug === 'wedding-ceremony' ? 'Have your marriage license details ready.' : `Have these ready: ${s.docs}.`} You can add them later from My bookings.</span>
      </div>,
    );
  }

  return (
    <div className="bk-wrap" style={{ gap: 20 }}>
      <nav className="bk-crumbs" aria-label="Breadcrumb">
        <a href="/church-services">Services</a><span aria-hidden="true">›</span>
        <a href={`/church-services?group=${s.category}`}>{cat?.name}</a><span aria-hidden="true">›</span>
        <b aria-current="page">{s.name}</b>
      </nav>

      <div className="bk-book">
        <div className="bk-book-info">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="bk-tags" style={{ fontWeight: 600 }}>
              <span className={`bk-chip ${s.price}`} style={{ fontSize: 13 }}>{PRICE_TYPES[s.price].label}</span>
              <span className="bk-chip who" style={{ fontSize: 13 }}>{ACCESS_LABELS[s.access]}</span>
            </div>
            <h1>{s.name}</h1>
            <p className="lead">{s.desc} You pick the date and time; it goes to every pastor free then, and the first to accept confirms it with you.</p>
          </div>

          <section className="bk-box" aria-labelledby="bk-inc">
            <h2 id="bk-inc">What is included</h2>
            {includedFor(s).map((i) => <div className="bk-check-line" key={i}><Icon.check width="18" height="18" stroke="#926C15" /><span>{i}</span></div>)}
          </section>

          {before.length > 0 && (
            <section className="bk-box" aria-labelledby="bk-before">
              <h2 id="bk-before">Before you book</h2>
              {before}
            </section>
          )}

          <section className="bk-dark" aria-labelledby="bk-price">
            <h2 id="bk-price">Suggested price</h2>
            <PriceTiles s={s} />
            <span>
              {s.price === 'free'
                ? 'This service is free. You pay nothing, now or later.'
                : 'This is a guide. After reading your request, your pastor sets the final amount, or tells you it is a love offering, a donation to the church, or free. You pay nothing now.'}
            </span>
          </section>
        </div>

        <section className="bk-panel" id="book" aria-labelledby="book-title">
          {sent ? (
            <>
              <div className="bk-panel-head">
                <h2 id="book-title">Request sent</h2>
                <span>Booking {sent.ref}. Sent to {sent.askedCount === 1 ? '1 pastor' : `${sent.askedCount || 'the'} pastors`} free then{sent.askedNames?.length ? `: ${sent.askedNames.join(', ')}` : ''}. The first to accept is your pastor.</span>
              </div>
              <div className="bk-msg ok" role="status">
                <b>{s.name}</b> · {dayLabel(ymd)} · {timeLabel(hm)} · {where === 'venue' ? place : 'At the church'}
              </div>
              <span className="bk-fine">Nothing to pay yet. You will hear back by bell and email as soon as a pastor accepts.</span>
              <div className="bk-actions">
                <a className="bk-btn gold" href={`/my-bookings?b=${sent.id}`}>Open My bookings</a>
                <a className="bk-btn" href="/church-services">Book another service</a>
              </div>
            </>
          ) : (
            <>
              <div className="bk-panel-head">
                <h2 id="book-title">Book this service</h2>
                <span>About 3 minutes. Your answers are saved as you go.</span>
              </div>

              {loadError && <div className="bk-msg err" role="alert">{loadError}</div>}
              {viewer && blocked && <div className="bk-msg err" role="alert">{blocked}</div>}

              <fieldset className="bk-fs">
                <legend>1 · Where</legend>
                <div className="bk-radios">
                  {s.venues.church && (
                    <label className={`bk-radio ${where === 'church' ? 'on' : ''}`}>
                      <input type="radio" name="bk-where" checked={where === 'church'} onChange={() => setWhere('church')} />
                      <span><b>At the church</b><small>Grace Hall or the main sanctuary</small></span>
                    </label>
                  )}
                  {s.venues.venue && (
                    <label className={`bk-radio ${where === 'venue' ? 'on' : ''}`}>
                      <input type="radio" name="bk-where" checked={where === 'venue'} onChange={() => setWhere('venue')} />
                      <span><b>{s.venues.church ? 'At your venue' : 'At your place'}</b><small>{s.where}. Add the address.</small></span>
                    </label>
                  )}
                </div>
                {where === 'venue' && (
                  <label className="bk-f" htmlFor="bk-place">Address of the venue<span className="bk-sr"> (required)</span>
                    <input id="bk-place" className="bk-in" value={place} maxLength={200} aria-invalid={bad === 'place' || undefined}
                      placeholder="House no., street, barangay, city" onChange={(e) => setPlace(e.target.value)} />
                    {place.trim().length >= 5 && (
                      <small><a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`} target="_blank" rel="noopener noreferrer">Check it on the map</a></small>
                    )}
                  </label>
                )}
              </fieldset>

              <fieldset className="bk-fs" style={{ gap: 12 }}>
                <legend>2 · Date and time</legend>
                <MonthCalendar month={month} setMonth={(m) => { setMonth(m); }} data={data} value={ymd} loading={loading}
                  onPick={(d) => { setYmd(d); setHm(''); }} />
                {ymd && <TimeButtons data={data} ymd={ymd} value={hm} onPick={setHm} />}
                {!pastors.length && !loading && <span className="bk-fine">No pastor is taking bookings yet. Please message the church office.</span>}
                <span className="bk-fine">
                  <b>No need to pick a pastor.</b>{' '}
                  {hm && slot
                    ? `${freeNow === 1 ? '1 pastor is' : `${freeNow} pastors are`} free at ${timeLabel(hm)}. Your request goes to ${freeNow === 1 ? 'them' : 'all of them'}, and the first to accept takes it.`
                    : 'Only times when a pastor is free are open. Your request goes to every pastor free then.'}
                </span>
              </fieldset>

              <fieldset className="bk-fs" style={{ gap: 12 }}>
                <legend>3 · About the {shortName(s)}</legend>
                <div className="bk-fields">
                  {s.fields.map((f) => <Field key={f.key} f={f} value={fields[f.key]} invalid={bad === f.key} onChange={(v) => setField(f.key, v)} />)}
                  <label className="bk-f" htmlFor="bk-phone">Mobile number<span className="req" aria-hidden="true"> *</span>
                    <input id="bk-phone" className="bk-in" type="tel" inputMode="tel" autoComplete="tel" value={phone} maxLength={20} required
                      aria-invalid={bad === 'phone' || undefined} placeholder="0917 123 4567" onChange={(e) => setPhone(e.target.value)} />
                  </label>
                </div>
                <label className="bk-f" htmlFor="bk-note">Anything the pastor should know
                  <textarea id="bk-note" className="bk-in" rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
                </label>
              </fieldset>

              <div className="bk-sum-wrap">
                <div className="bk-sum"><b>Your request:</b>{[s.name, whenText, where === 'venue' ? (place || 'At your venue') : 'At the church'].filter(Boolean).join(' · ')}</div>
                {error && <div className="bk-msg err" role="alert">{error}</div>}
                <button type="button" className="bk-send" onClick={send} disabled={busy || !ready || (viewer && !!blocked)}>
                  {busy ? 'Sending…' : !viewer ? 'Sign in to send your request' : 'Send my request'}
                </button>
                <span className="bk-fine">
                  {!viewer
                    ? <>You need a free account to book. Your answers stay here while you sign in or{' '}
                      <a href={`/signup?next=${encodeURIComponent(`/church-services/${s.slug}#book`)}`}>create one</a>. Then the form opens in your dashboard, ready to send.</>
                    : 'Nothing to pay yet. You will hear back by bell and email when a pastor accepts, and you can follow it in My bookings.'}
                </span>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
