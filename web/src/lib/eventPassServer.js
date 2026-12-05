// The Event Pass on the server: finding a registration by its pass (the QR's
// token, or the printed code with a last name), saying where it stands in
// plain words, and the email that carries the pass.
//
// What a pass shows is only what its holder needs: their name, the event, the
// ticket, the payment, their room and the days they checked in. Never the
// email, the phone number or anybody else on the booking.

import { supabaseAdmin } from '@/lib/supabase';
import { siteOrigin } from '@/lib/socialCard';
import { emailReady, sendEmail } from '@/lib/mailer';
import { EC, EF, button, esc, shell } from '@/lib/emailLayout';
import { codePrefix, eventWhen, isPassToken, passCode, passPath, pillOf, sameName } from '@/lib/eventPass';
import { eventReceiptNo, methodMark, receiptMoney, receiptWhen } from '@/lib/receiptKit';
import { eventSlug } from '@/lib/eventSlug';

const MANILA = 'Asia/Manila';
const peso = (n) => `₱${(Number(n) || 0).toLocaleString('en-PH', { maximumFractionDigits: 2 })}`;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// events.event_date and event_days are wall-clock ("2026-12-27T09:00:00"), read
// as written - never through a time zone.
function wall(value) {
  const m = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
  if (!m) return null;
  const date = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return { y: +m[1], mo: +m[2] - 1, d: +m[3], dow: date.getUTCDay(), h: m[4] != null ? +m[4] : null, mi: m[5] != null ? +m[5] : null };
}
const wallShort = (w) => `${MONTHS[w.mo].slice(0, 3)} ${w.d}`;
// created_at, verified_at, attended_at are real instants.
const instant = (iso, opts) => (iso ? new Intl.DateTimeFormat('en-PH', { timeZone: MANILA, ...opts }).format(new Date(iso)) : '');

const PAID = ['registered', 'payment_verified', 'paid_pending_turnover'];

// The banner: one of ok / wait / due / bad, a title and one line.
function standing(reg, event, attended, dayCount) {
  const amount = Number(reg.amount) || 0;
  const paid = Number(reg.amount_paid) || 0;
  const start = wall(event?.event_date);
  const seeYou = start ? `See you on ${DAYS[start.dow]}, ${MONTHS[start.mo]} ${start.d}!` : 'See you there!';
  const last = attended[attended.length - 1];
  if (last) {
    return {
      key: 'checked', tone: 'ok',
      title: dayCount > 1 ? `Checked in, Day ${last.day}` : 'Checked in',
      line: `${instant(last.at, { weekday: 'long', month: 'long', day: 'numeric' })} at ${instant(last.at, { hour: 'numeric', minute: '2-digit' })}. Enjoy the event!`,
    };
  }
  if (PAID.includes(reg.status)) {
    const verified = reg.verified_at ? ` on ${instant(reg.verified_at, { month: 'short', day: 'numeric' })}` : '';
    return {
      key: 'paid', tone: 'ok', title: "You're all set",
      line: amount > 0 ? `Payment verified${verified}. ${seeYou}` : `You're registered. ${seeYou}`,
    };
  }
  if (reg.status === 'payment_submitted') {
    const ref = String(reg.payment_reference || '').replace(/\s+/g, '');
    return {
      key: 'checking', tone: 'wait', title: 'Payment being checked',
      line: `We have your ${reg.payment_method || 'payment'}${ref ? ` (reference ending ${ref.slice(-4)})` : ''}. Checking usually takes about a day.`,
    };
  }
  if (reg.status === 'installment') {
    return {
      key: 'balance', tone: 'due', title: `${peso(Math.max(0, amount - paid))} left to pay`,
      line: `${peso(paid)} of ${peso(amount)} received. Your place is held while you pay the rest.`,
    };
  }
  if (reg.status === 'pending_cash') {
    return { key: 'cash', tone: 'due', title: `Pay ${peso(amount)} at the desk`, line: 'Your place is held. Bring the cash on the day.' };
  }
  if (reg.status === 'pending_payment') {
    return { key: 'unpaid', tone: 'due', title: 'Payment needed', line: `${peso(amount)} is still to be paid. If you already sent it, message the church office.` };
  }
  return { key: 'other', tone: 'wait', title: 'Registration received', line: 'The church office is looking at it.' };
}

async function eventOf(id) {
  const full = await supabaseAdmin.from('events')
    .select('id, title, event_date, end_date, location, loc_city, loc_province, loc_region, latitude, longitude, image_url, contact_number, accommodation_hotel').eq('id', id).maybeSingle();
  if (!full.error) return full.data;
  const base = await supabaseAdmin.from('events').select('id, title, event_date, end_date, location, loc_city, image_url').eq('id', id).maybeSingle();
  if (!base.error) return base.data || null;
  const bare = await supabaseAdmin.from('events').select('id, title, event_date, end_date, location, loc_city').eq('id', id).maybeSingle();
  return bare.data || null;
}

// ---- What the pass page draws: the poster's date block, the countdown, the
// calendar entry and the way there. Wall-clock, like everything above.
const pad2 = (n) => String(n).padStart(2, '0');
const clock = (w) => (w && w.h != null && !(w.h === 0 && w.mi === 0) ? `${((w.h + 11) % 12) + 1}:${pad2(w.mi)} ${w.h < 12 ? 'AM' : 'PM'}` : '');
const wallIso = (w, withTime) => `${w.y}-${pad2(w.mo + 1)}-${pad2(w.d)}${withTime ? `T${pad2(w.h)}:${pad2(w.mi)}` : ''}`;
const dayNo = (w) => Math.round(Date.UTC(w.y, w.mo, w.d) / 86400000);

function dateOf(event) {
  const a = wall(event?.event_date);
  if (!a) return null;
  const b = wall(event?.end_date);
  const time = clock(a);
  const end = b && dayNo(b) >= dayNo(a) ? b : null;
  const multi = !!end && dayNo(end) > dayNo(a);
  const endTime = end ? clock(end) : '';
  const short = (w) => `${DAYS[w.dow].slice(0, 3)}, ${MONTHS[w.mo].slice(0, 3)} ${w.d}`;
  return {
    iso: wallIso(a, !!time),
    endIso: end ? wallIso(end, !!endTime) : '',
    allDay: !time,
    mon: MONTHS[a.mo].slice(0, 3).toUpperCase(),
    day: a.d,
    dow: DAYS[a.dow].slice(0, 3).toUpperCase(),
    short: multi ? `${short(a)} – ${short(end)}, ${end.y}` : `${short(a)}, ${a.y}`,
    long: `${DAYS[a.dow]}, ${MONTHS[a.mo]} ${a.d}, ${a.y}`,
    time,
    multi,
  };
}

// How far off the event is, by the date in Manila today.
function startsIn(event) {
  const a = wall(event?.event_date);
  if (!a) return null;
  const b = wall(event?.end_date);
  const today = wall(new Intl.DateTimeFormat('en-CA', { timeZone: MANILA, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()));
  const days = dayNo(a) - dayNo(today);
  const last = b && dayNo(b) > dayNo(a) ? dayNo(b) - dayNo(today) : days;
  if (days > 0) return { kind: 'soon', days };
  if (days === 0) return { kind: 'today', days: 0 };
  if (last >= 0) return { kind: 'now', days: 0 };
  return { kind: 'ended', days };
}

// Directions in Google Maps: to the event's pin when it has one, else to its address.
function mapOf(event) {
  const lat = Number(event?.latitude);
  const lng = Number(event?.longitude);
  const pin = Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  const where = [event?.location, event?.loc_city].filter(Boolean).join(', ');
  if (!pin && !where) return '';
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(pin ? `${lat},${lng}` : where)}`;
}

// The event's own public link (lib/eventSlug), for Invite a friend.
function slugOf(event) {
  try { return event ? eventSlug(event) : ''; } catch { return ''; }
}

// Only a picture link we can show: http(s), nothing else.
const posterOf = (event) => (/^https?:\/\//i.test(String(event?.image_url || '').trim()) ? String(event.image_url).trim() : '');

// The event's days, each with whether this person was checked in.
async function daysOf(eventId, regId, event) {
  const [days, seen] = await Promise.all([
    supabaseAdmin.from('event_days').select('day_number, starts_at').eq('event_id', eventId).order('day_number')
      .then((r) => r.data || [], () => []),
    supabaseAdmin.from('event_day_attendance').select('day_number, attended_at').eq('registration_id', regId)
      .then((r) => r.data || [], () => []),
  ]);
  const at = new Map(seen.map((s) => [Number(s.day_number), s.attended_at]));
  let list = days.map((d) => ({ day: Number(d.day_number), w: wall(d.starts_at) }));
  if (!list.length) {
    // No day schedule: one day per date from event_date to end_date (at most a week).
    const a = wall(event?.event_date);
    const b = wall(event?.end_date) || a;
    if (a) {
      const from = Date.UTC(a.y, a.mo, a.d);
      const span = Math.min(6, Math.max(0, Math.round((Date.UTC(b.y, b.mo, b.d) - from) / 86400000)));
      list = Array.from({ length: span + 1 }, (_, i) => {
        const t = new Date(from + i * 86400000);
        return { day: i + 1, w: { y: t.getUTCFullYear(), mo: t.getUTCMonth(), d: t.getUTCDate(), dow: t.getUTCDay(), h: null, mi: null } };
      });
    }
  }
  return list.map((d) => ({ day: d.day, label: d.w ? wallShort(d.w) : `Day ${d.day}`, attendedAt: at.get(d.day) || null }));
}

async function roomOf(regId, event) {
  try {
    const { data: guest } = await supabaseAdmin.from('event_room_guests').select('room_id').eq('registration_id', regId).maybeSingle();
    if (!guest?.room_id) return null;
    const { data: room } = await supabaseAdmin.from('event_rooms').select('room_number, room_type').eq('id', guest.room_id).maybeSingle();
    if (!room) return null;
    return { hotel: event?.accommodation_hotel || event?.location || '', room: [room.room_type, room.room_number && `Room ${room.room_number}`].filter(Boolean).join(', ') };
  } catch {
    return null;
  }
}

// The attendee's own receipt, once a paid registration is paid: what Check my
// registration shows under Receipt, with the pass's QR big on it. Its number
// is worked out from the registration (lib/receiptKit), so it never changes.
// Only what the holder needs - never the email or the phone number.
function receiptOf(reg, event) {
  const amount = Number(reg.amount) || 0;
  if (amount <= 0 || !PAID.includes(reg.status)) return null;
  const method = String(reg.payment_method || '').trim();
  const last4 = String(reg.card_last4 || '').replace(/\D/g, '').slice(-4);
  // A pass also opens with its printed code and a last name, so the reference
  // shows only its end, as the banner above already does.
  const ref = String(reg.payment_reference || reg.stripe_payment_intent || '').replace(/\s+/g, '');
  const reference = ref ? `•••• ${ref.slice(-4)}` : '';
  return {
    no: eventReceiptNo(reg.id, reg.created_at),
    amount: receiptMoney(amount),
    purpose: `${event?.title || 'Event'} · ${reg.price_tier ? `${reg.price_tier} ticket` : 'Registration'}`,
    paidAt: receiptWhen(reg.verified_at || reg.created_at),
    method: last4 ? `${method || 'Card'} ending ${last4}` : (method || 'Paid'),
    mark: methodMark({ method_name: method, card_last4: last4 }),
    reference,
  };
}

/** What a pass page or the Check my registration window shows. */
export async function shapePass(reg) {
  const event = await eventOf(reg.event_id);
  const [days, room] = await Promise.all([daysOf(reg.event_id, reg.id, event), roomOf(reg.id, event)]);
  const attended = days.filter((d) => d.attendedAt).map((d) => ({ day: d.day, at: d.attendedAt }));
  const amount = Number(reg.amount) || 0;
  return {
    token: reg.pass_token,
    code: passCode(reg.pass_token),
    path: passPath(reg.pass_token),
    name: reg.attendee_name || [reg.attendee_firstname, reg.attendee_lastname].filter(Boolean).join(' '),
    event: {
      title: event?.title || 'Event',
      when: eventWhen(event?.event_date),
      where: [event?.location, event?.loc_city].filter(Boolean).join(', '),
      contact: event?.contact_number || '',
      // The pass page (components/events/PassPageView): the poster, its date
      // block, the countdown, the calendar entry, directions and the event's link.
      poster: posterOf(event),
      place: event?.location || '',
      city: event?.loc_city || '',
      date: dateOf(event),
      startsIn: startsIn(event),
      map: mapOf(event),
      slug: slugOf(event),
    },
    pay: {
      amount,
      paid: Number(reg.amount_paid) || 0,
      method: String(reg.payment_method || '').trim(),
    },
    ticket: `${reg.price_tier ? `${reg.price_tier} · ` : ''}${amount > 0 ? peso(amount) : 'Free'}`,
    payment: amount > 0
      ? (PAID.includes(reg.status) ? `${peso(amount)} paid${reg.payment_method ? ` · ${reg.payment_method}` : ''}`
        : reg.status === 'installment' ? `${peso(reg.amount_paid)} of ${peso(amount)} paid`
          : reg.status === 'payment_submitted' ? `${peso(amount)} · being checked`
            : `${peso(amount)} to pay`)
      : 'Free',
    registered: instant(reg.created_at, { month: 'short', day: 'numeric', year: 'numeric' }),
    // Whether "Email it to me" has anywhere to send - never the address itself.
    hasEmail: !!reg.attendee_email,
    status: standing(reg, event, attended, days.length),
    days,
    room,
    receipt: receiptOf(reg, event),
  };
}

const REG_FIELDS = '*';
const live = (r) => r && !r.deleted_at && r.status !== 'cancelled';

/** By the QR's token. null when there is no such pass or it was cancelled. */
export async function passByToken(token) {
  if (!isPassToken(token)) return null;
  const { data, error } = await supabaseAdmin.from('event_registrations').select(REG_FIELDS).eq('pass_token', token).maybeSingle();
  if (error || !live(data)) return null;
  return shapePass(data);
}

/** By the printed code and the attendee's last name - both must match. */
export async function passByCode(code, lastName) {
  const prefix = codePrefix(code);
  if (!prefix || !String(lastName || '').trim()) return null;
  // Every token starting with these eight characters sorts between the prefix
  // and the prefix followed by the last letter, so the unique index serves it.
  const { data, error } = await supabaseAdmin.from('event_registrations').select(REG_FIELDS)
    .gte('pass_token', prefix).lte('pass_token', `${prefix}ZZZZZZZZ`).limit(5);
  if (error) return null;
  const surname = (r) => r.attendee_lastname || String(r.attendee_name || '').trim().split(/\s+/).pop();
  const hit = (data || []).find((r) => live(r) && String(r.pass_token).startsWith(prefix) && sameName(surname(r), lastName));
  return hit ? shapePass(hit) : null;
}

// ---------------------------------------------------------------------------
// The email: the Email Redesign Kit's layout (the gift email's header, colours
// and gold button), carrying the pass. Sent through the same EmailJS template
// as the gift email ({{{html}}} - lib/mailer.js), so no new template is needed.

const pill = (bg, fg, text) => `<span style="display:inline-block;background:${bg};color:${fg};font-size:12px;font-weight:700;line-height:1;padding:6px 10px;border-radius:999px;font-family:${EF};">${text}</span>`;

function passBlock(p, origin, verified) {
  const det = [['Name', p.name], ['When', p.event.when], ['Where', p.event.where], ['Ticket', p.ticket]].filter(([, v]) => v);
  return `<tr><td style="padding:22px 28px 0;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${EC.tint};border:2px dashed ${EC.tintLine};border-radius:14px;">
<tr>
<td width="168" align="center" valign="middle" style="padding:18px 6px 14px 18px;">
<img src="${origin}/api/events/pass/qr/${p.token}" width="150" height="150" alt="Event pass QR code" style="display:block;border:0;outline:none;background:#ffffff;border-radius:8px;">
</td>
<td valign="middle" style="padding:18px 18px 14px 10px;font-family:${EF};">
<div style="color:${EC.gold};font-size:12px;font-weight:700;letter-spacing:.08em;line-height:1.4;">EVENT PASS</div>
${det.map(([k, v]) => `<div style="margin-top:7px;"><div style="color:${EC.muted};font-size:12px;line-height:1.3;">${k}</div><div style="color:${EC.ink};font-size:15px;font-weight:700;line-height:1.35;">${esc(v)}</div></div>`).join('\n')}
</td>
</tr>
<tr><td colspan="2" style="padding:0 18px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid ${EC.tintLine};"><tr>
<td style="padding-top:12px;font-family:Consolas,'SF Mono',Menlo,'Courier New',monospace;color:${EC.ink};font-size:17px;font-weight:700;letter-spacing:2px;">${p.code}</td>
<td align="right" style="padding-top:12px;">${(() => {
    const pl = verified ? { tone: 'ok', text: 'Paid' } : pillOf(p.status, p.payment === 'Free');
    return pl.tone === 'ok' ? pill(EC.okbg, EC.ok, pl.text) : pill(EC.warnbg, EC.warn, pl.text);
  })()}</td>
</tr></table>
</td></tr>
</table>
</td></tr>`;
}

/** The registration email for one booking (one pass, or one per person in a group). */
export function registrationEmail(passes, kind = 'received', origin = siteOrigin()) {
  const verified = kind === 'verified';
  const first = String(passes[0].name || '').split(/\s+/)[0] || 'friend';
  const event = passes[0].event;
  const group = passes.length > 1;
  const subject = verified ? `Payment verified: see you at ${event.title}` : `You're registered: ${event.title}`;
  const label = verified
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td width="26" height="26" align="center" style="width:26px;height:26px;background:${EC.okbg};border-radius:13px;color:${EC.ok};font-size:14px;font-weight:700;line-height:26px;">&#10003;</td><td style="padding-left:9px;color:${EC.ok};font-size:14px;font-weight:600;font-family:${EF};">Payment verified</td></tr></table>`
    : `<span style="display:inline-block;background:${EC.tint};color:${EC.gold};font-size:13px;font-weight:600;line-height:1;padding:7px 12px;border-radius:999px;">Registration received</span>`;
  const lead = verified
    ? `Your payment for <strong style="color:${EC.ink};">${esc(event.title)}</strong> is verified. ${group ? 'Everyone\'s event pass is' : 'Your event pass is'} below, ready for the registration desk.`
    : `Thank you for registering for <strong style="color:${EC.ink};">${esc(event.title)}</strong>. ${group ? `There is one pass for each of the ${passes.length} people below.` : 'Your event pass is below.'} Show the QR at the registration desk.`;
  const body = `
<tr><td style="padding:30px 28px 0;font-family:${EF};">
${label}
<h1 style="margin:16px 0 8px;color:${EC.ink};font-size:28px;line-height:1.2;font-weight:700;">${verified ? `You're all set, ${esc(first)}!` : `You're registered, ${esc(first)}!`}</h1>
<p style="margin:0;color:${EC.body};font-size:16px;line-height:1.6;">${lead}</p>
</td></tr>
${passes.map((p) => passBlock(p, origin, verified)).join('\n')}
<tr><td align="center" style="padding:24px 28px 4px;">
${button(`${origin}${passes[0].path}`, 'Check my registration')}
</td></tr>
<tr><td align="center" style="padding:8px 36px 0;color:${EC.muted};font-size:13px;line-height:1.5;font-family:${EF};">Opens your registration as it is today: payment, room and check-in. No account needed.</td></tr>
<tr><td style="padding:22px 28px 28px;font-family:${EF};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${EC.grey};border-radius:12px;">
<tr><td style="padding:14px 16px;color:${EC.body};font-size:14px;line-height:1.7;font-family:${EF};"><strong style="color:${EC.ink};">On the day</strong><br>1. Bring this email, or the pass you saved on your phone.<br>2. Show the QR at the registration desk.<br>3. Lost it? Tap <strong style="color:${EC.ink};">Check my registration</strong> on our Events page and type ${passes[0].code} with your last name.</td></tr>
</table>
</td></tr>`;
  const html = shell(origin, verified ? `Your payment is verified. Your event pass for ${event.title} is inside.` : `Your event pass for ${event.title} is inside. Show the QR at the registration desk.`, body,
    `You are getting this because you registered for ${esc(event.title)} with this email address. Anyone with this QR can open this registration, so keep it like a ticket.`);
  const text = `${verified ? `You're all set, ${first}!` : `You're registered, ${first}!`}\n${event.title}\n${event.when}\n\n`
    + passes.map((p) => `${p.name}: ${p.code}\n${origin}${p.path}`).join('\n\n')
    + '\n\nShow the QR at the registration desk. Lost it? Use Check my registration on our Events page with the code and your last name.';
  return { subject, html, text };
}

const OFF = () => ['off', '0', 'false', 'no'].includes(String(process.env.EVENT_PASS_EMAILS || '').trim().toLowerCase());
const masked = (email) => String(email).replace(/^(.)(.*)(@.*)$/, (_, a, b, c) => `${a}${'•'.repeat(Math.min(6, Math.max(2, b.length)))}${c}`);

/**
 * Email the passes of one booking: `regs` are its rows (with pass_token and
 * attendee_email). { sent, to?, reason? }, never throws, gives up after `waitMs`
 * so a slow mail service never holds up a registration or the desk.
 */
export async function emailPasses(regs, kind = 'received', waitMs = 3500) {
  try {
    const rows = (regs || []).filter((r) => r && r.pass_token && !r.deleted_at && r.status !== 'cancelled');
    const to = rows.find((r) => r.attendee_email)?.attendee_email;
    if (!rows.length || !to) return { sent: false, reason: 'There is no email address on this registration.' };
    if (OFF() || !emailReady()) return { sent: false, reason: 'Email is not set up yet.' };
    const passes = await Promise.all(rows.slice(0, 20).map(shapePass));
    const { subject, html, text } = registrationEmail(passes, kind);
    const result = await Promise.race([
      sendEmail({ to, subject, html, text }),
      new Promise((resolve) => { setTimeout(() => resolve({ sent: false, reason: 'The mail service was slow; try again in a moment.' }), waitMs); }),
    ]);
    return result.sent ? { sent: true, to: masked(to) } : result;
  } catch {
    return { sent: false, reason: 'The email could not be sent.' };
  }
}

/** The rows of one booking: the registration, and its group when it has one. */
export async function bookingOf(reg) {
  if (!reg?.group_ref) return [reg];
  const { data } = await supabaseAdmin.from('event_registrations').select('*')
    .eq('event_id', reg.event_id).eq('group_ref', reg.group_ref).order('created_at');
  return data && data.length ? data : [reg];
}
