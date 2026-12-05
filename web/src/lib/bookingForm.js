// Book a service: the booking form's checks, its saved answers, and what each
// answer from the server means for the person. Shared by the dashboard's form
// (components/bookings/BookAService) and the public one
// (components/bookings/BookService). No React.
//
// Every message says what to do, in plain words, next to where it happened.
// The server (api/bookings) repeats every check; these only answer sooner.
// Design: canvas 1r7LkKdxcGrWivQV52FBe4, "BookInside" and "Error trapping".

import { dayLabel, timeLabel } from '@/lib/bookings';

export const NOTE_MAX = 500;

// ---------------------------------------------------------------- saved answers

// One draft per service, in this browser: the public page and the dashboard
// share it, so answers typed before signing up are there after.
const PREFIX = 'bk-draft:';
export const draftKey = (slug) => `${PREFIX}${slug}`;

/** { draft } | { broken: true } | {} */
export function readDraft(slug) {
  let raw = null;
  try { raw = localStorage.getItem(draftKey(slug)); } catch { return {}; }
  if (!raw) return {};
  try {
    const d = JSON.parse(raw);
    if (!d || typeof d !== 'object') throw new Error('not a draft');
    return { draft: d };
  } catch {
    try { localStorage.removeItem(draftKey(slug)); } catch { /* fine */ }
    return { broken: true };
  }
}
export function writeDraft(slug, d) {
  try { localStorage.setItem(draftKey(slug), JSON.stringify({ ...d, at: Date.now() })); } catch { /* not kept */ }
}
export function clearDraft(slug) {
  try { localStorage.removeItem(draftKey(slug)); } catch { /* fine */ }
}
/** Has the person typed or picked anything worth keeping? */
export const draftHasAnswers = (d) => !!d && !!(
  d.ymd || d.hm || (d.place || '').trim() || (d.phone || '').trim() || (d.note || '').trim()
  || Object.values(d.fields || {}).some((v) => (Array.isArray(v) ? v.length : String(v || '').trim()))
);
/** The newest draft with answers: { slug, draft } or null (the "not sent yet" banner). */
export function latestDraft(known) {
  let best = null;
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith(PREFIX)) continue;
      const slug = k.slice(PREFIX.length);
      if (known && !known(slug)) continue;
      const { draft } = readDraft(slug);
      if (draftHasAnswers(draft) && (!best || (draft.at || 0) > (best.draft.at || 0))) best = { slug, draft };
    }
  } catch { /* storage blocked */ }
  return best;
}
/** "Sat, Jan 16 · 10:00 AM" for a draft. */
export function draftLine(d) {
  if (!d) return '';
  return [
    d.ymd ? dayLabel(d.ymd, { year: false }) : '',
    d.hm ? timeLabel(d.hm) : '',
  ].filter(Boolean).join(' · ');
}

// ---------------------------------------------------------------- checks

const PHONE_OK = (digits) => /^(09\d{9}|639\d{9})$/.test(digits);
const lower = (label) => label.charAt(0).toLowerCase() + label.slice(1);

/** What a service question needs, or '' when it is fine. */
export function fieldProblem(f, value) {
  if (f.kind === 'checks') {
    const list = Array.isArray(value) ? value : [];
    return f.required && !list.length ? `Tick at least one for “${f.label}”.` : '';
  }
  const v = String(value ?? '').trim();
  if (!v) {
    if (!f.required) return '';
    if (f.kind === 'choice') return `Pick an answer for “${f.label}”.`;
    if (f.kind === 'date') return `Pick a date for “${f.label}”.`;
    if (f.kind === 'textarea') return `Please answer “${f.label}”.`;
    return `Enter the ${lower(f.label)}.`;
  }
  if (f.kind === 'number') {
    if (!/^\d+$/.test(v)) return 'Use a whole number, like 120.';
    if (Number(v) > 100000) return 'Use a number up to 100,000.';
  }
  if (f.kind === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(v)) return 'Pick a date from the calendar.';
  if (f.kind === 'choice' && f.options && !f.options.includes(v)) return `Pick an answer for “${f.label}”.`;
  if (v.length > (f.kind === 'textarea' ? 2000 : 400)) return 'That is too long. Please shorten it.';
  return '';
}

/**
 * Everything that needs fixing before Send: { key: message }, in the order the
 * form shows them. Keys: place, when, <field key>, phone, note. Nobody picks a
 * pastor: the first pastor free then to accept takes it.
 */
export function checkBooking(s, a) {
  const E = {};
  if (!s) return E;
  if (a.where === 'venue' && String(a.place || '').trim().length < 5) {
    E.place = String(a.place || '').trim() ? 'Add the full address: street, barangay and city.' : 'Add the venue address, so the pastor knows where to go.';
  }
  if (!a.ymd) E.when = 'Pick a date, then a time.';
  else if (!a.hm) E.when = 'Pick a time.';
  for (const f of s.fields) {
    const p = fieldProblem(f, a.fields?.[f.key]);
    if (p) E[f.key] = p;
  }
  const digits = String(a.phone || '').replace(/\D/g, '');
  if (!digits) E.phone = 'Enter a mobile number the pastor can call.';
  else if (!PHONE_OK(digits)) E.phone = 'Use 11 digits starting with 09, like 0917 555 0142.';
  const n = String(a.note || '').length;
  if (n > NOTE_MAX) E.note = `Up to ${NOTE_MAX} characters. You have ${n.toLocaleString('en-US')}.`;
  return E;
}

/** Where each problem is, for the links in the error summary. */
export const fieldId = (key) => ({
  place: 'bs-place', when: 'bs-when', phone: 'bs-phone', note: 'bs-note',
}[key] || `bs-f-${key}`);

// ---------------------------------------------------------------- the server's answer

/** "11:20 AM", the time a wait of `sec` seconds ends. */
export function afterLabel(sec, now = Date.now()) {
  const d = new Date(now + Math.max(60, Number(sec) || 0) * 1000);
  const ph = new Date(d.getTime() + 8 * 3600e3);
  return timeLabel(`${String(ph.getUTCHours()).padStart(2, '0')}:${String(ph.getUTCMinutes()).padStart(2, '0')}`);
}

/**
 * POST the request and say what happened, never in raw server words.
 * -> { kind: 'sent', booking } | { kind: 'field', field, message } |
 *    { kind: 'time-taken' | 'no-pastor' | 'duplicate' | 'too-many' |
 *      'offline' | 'signed-out' | 'not-allowed' | 'server-error', message?, retryAfter? }
 */
export async function sendBooking(body) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return { kind: 'offline' };
  let res;
  let j = {};
  try {
    res = await fetch('/api/bookings', {
      method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    j = await res.json().catch(() => ({}));
  } catch {
    return { kind: 'offline' };
  }
  if (res.ok && j.success) return { kind: 'sent', booking: j.booking };
  const code = j.code || '';
  if (res.status === 401 || code === 'SIGN_IN') return { kind: 'signed-out' };
  if (res.status === 429) return { kind: 'too-many', retryAfter: Number(j.retryAfter || res.headers.get('Retry-After')) || 3600 };
  if (code === 'DUPLICATE') return { kind: 'duplicate' };
  if (code === 'SLOT_TAKEN' || code === 'PAST') return { kind: 'time-taken', past: code === 'PAST' };
  if (code === 'NO_PASTOR_FREE') return { kind: 'no-pastor' };
  if (res.status === 403) return { kind: 'not-allowed', message: j.message || '' };
  // A question the server did not accept: shown under that box.
  if (res.status === 400 && j.field) {
    const field = j.field === 'where' ? 'place' : j.field;
    return { kind: 'field', field, message: j.message || 'Please check this answer.' };
  }
  return { kind: 'server-error' };
}

// The tones of the result box (Error trapping legend).
export const TONES = { green: 'ok', red: 'must', amber: 'other', blue: 'info', grey: 'later' };
