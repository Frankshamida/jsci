// "Add to my calendar" on the Event Pass page: the event as a Google Calendar
// link, or as an .ics file for Apple Calendar, Outlook and the rest.
//
// The pass's date (lib/eventPassServer dateOf) is wall-clock in Manila, which
// has no daylight saving: UTC is always eight hours behind it.

const pad = (n) => String(n).padStart(2, '0');

function parts(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/);
  if (!m) return null;
  return { y: +m[1], mo: +m[2], d: +m[3], h: m[4] != null ? +m[4] : null, mi: m[5] != null ? +m[5] : null };
}

const stampDay = (p) => `${p.y}${pad(p.mo)}${pad(p.d)}`;
const stampLocal = (p) => `${stampDay(p)}T${pad(p.h)}${pad(p.mi)}00`;
const asDate = (p) => new Date(Date.UTC(p.y, p.mo - 1, p.d, p.h || 0, p.mi || 0));
const fromDate = (t) => ({ y: t.getUTCFullYear(), mo: t.getUTCMonth() + 1, d: t.getUTCDate(), h: t.getUTCHours(), mi: t.getUTCMinutes() });
const stampUtc = (p) => {
  const t = new Date(asDate(p).getTime() - 8 * 3600 * 1000);
  return `${t.getUTCFullYear()}${pad(t.getUTCMonth() + 1)}${pad(t.getUTCDate())}T${pad(t.getUTCHours())}${pad(t.getUTCMinutes())}00Z`;
};

// Start and end, both with a time or both a whole day. A timed event with no
// later end lasts two hours; a whole-day event ends the day after its last day.
function span(date) {
  const a = parts(date?.iso);
  if (!a) return null;
  const b = parts(date?.endIso);
  if (date.allDay || a.h == null) {
    const last = b || a;
    const after = fromDate(new Date(asDate(last).getTime() + 86400000));
    return { allDay: true, start: a, end: after };
  }
  let end = b && b.h != null ? b : null;
  if (b && b.h == null) end = { ...b, h: a.h, mi: a.mi };
  if (!end || asDate(end) <= asDate(a)) end = fromDate(new Date(asDate(a).getTime() + 2 * 3600 * 1000));
  return { allDay: false, start: a, end };
}

/** A Google Calendar "add event" link, or '' when the event has no date. */
export function googleCalendarUrl({ title, date, where, passUrl }) {
  const s = span(date);
  if (!s) return '';
  const dates = s.allDay ? `${stampDay(s.start)}/${stampDay(s.end)}` : `${stampLocal(s.start)}/${stampLocal(s.end)}`;
  const q = new URLSearchParams({
    action: 'TEMPLATE',
    text: title || 'Event',
    dates,
    ctz: 'Asia/Manila',
    details: passUrl ? `Show your event pass at the door: ${passUrl}` : '',
    location: where || '',
  });
  return `https://calendar.google.com/calendar/render?${q.toString()}`;
}

const icsText = (v) => String(v || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

// Lines longer than 75 octets are folded, as the format asks.
function fold(line) {
  const out = [];
  let rest = line;
  while (new TextEncoder().encode(rest).length > 74) {
    let cut = 74;
    while (new TextEncoder().encode(rest.slice(0, cut)).length > 74) cut -= 1;
    out.push(rest.slice(0, cut));
    rest = ` ${rest.slice(cut)}`;
  }
  out.push(rest);
  return out.join('\r\n');
}

/** The event as the text of an .ics file, or '' when it has no date. */
export function icsFile({ uid, title, date, where, passUrl }) {
  const s = span(date);
  if (!s) return '';
  const now = new Date();
  const stamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SanctuaryHub//Event Pass//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${icsText(uid || stamp)}@sanctuaryhub`,
    `DTSTAMP:${stamp}`,
    s.allDay ? `DTSTART;VALUE=DATE:${stampDay(s.start)}` : `DTSTART:${stampUtc(s.start)}`,
    s.allDay ? `DTEND;VALUE=DATE:${stampDay(s.end)}` : `DTEND:${stampUtc(s.end)}`,
    `SUMMARY:${icsText(title || 'Event')}`,
    where ? `LOCATION:${icsText(where)}` : '',
    passUrl ? `DESCRIPTION:${icsText(`Show your event pass at the door: ${passUrl}`)}` : '',
    passUrl ? `URL:${passUrl}` : '',
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean);
  return `${lines.map(fold).join('\r\n')}\r\n`;
}
