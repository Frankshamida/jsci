import { normalizeUid } from '@/lib/rfid';

/* ============================================================
   Every event-card request a desk makes, in one place.

   "Whose card is this at this event?" was written out nine times across the
   Admin dashboard, the Committee desk and the counters - the same fetch, the
   same URL, each with its own idea of what to send. They all come through
   here now, and each says who is asking (the card routes refuse anybody who
   is not staff for the event - lib/eventDeskGate.js).

   A card read twice at once - the same tap reaching two listeners, or a
   reader that bounced - shares one request instead of making two. Nothing is
   cached after the answer arrives: the next tap always asks again.
   ============================================================ */

const enc = encodeURIComponent;
const asker = (actorId) => (actorId ? { 'x-actor-id': String(actorId) } : {});

async function getJson(url, actorId) {
  const res = await fetch(url, { headers: asker(actorId) });
  return res.json();
}

async function sendJson(method, url, body, actorId) {
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json', ...asker(actorId) },
    body: body ? JSON.stringify({ ...body, actorId: actorId || null }) : undefined,
  });
  return res.json();
}

const lookups = new Map();

/* Who holds this card at this event, what they have collected and which days
   they came. Changes nothing. Resolves to the route's JSON:
   { success, result: 'matched' | 'not_verified' | 'unknown' | ..., uid,
     registration, claims, days, returned, message } */
export function lookupEventCard(eventId, uid, actorId) {
  const key = `${eventId}|${normalizeUid(uid)}|${actorId || ''}`;
  const running = lookups.get(key);
  if (running) return running;
  const ask = getJson(`/api/rfid/event-checkin?eventId=${enc(eventId)}&uid=${enc(uid)}`, actorId)
    .finally(() => lookups.delete(key));
  lookups.set(key, ask);
  return ask;
}

// Which card is whose at the event: [{ registration_id, uid, assigned_at }].
export const eventCardLinks = (eventId, actorId) => getJson(`/api/rfid/event-checkin?eventId=${enc(eventId)}&links=1`, actorId);

// The door list: every verified registration, each with its card.
export const eventDoorList = (eventId, actorId) => getJson(`/api/rfid/event-checkin?eventId=${enc(eventId)}`, actorId);

// Every event with its card counts and its days.
export const eventCardOverview = (actorId) => getJson('/api/rfid/event-checkin?overview=1', actorId);

/* A tap at the door. dayNumber left out is today's day of the event. */
export const checkInEventCard = ({ uid, eventId, dayNumber, source, actorId }) => sendJson(
  'POST', '/api/rfid/event-checkin', { uid, eventId, dayNumber: dayNumber || undefined, source: source || 'manual' }, actorId,
);

/* Give a card to somebody on the list (a replacement moves the link). */
export const giveEventCard = ({ uid, registrationId, eventId, actorId }) => sendJson(
  'PUT', '/api/rfid/event-checkin', { uid, registrationId, eventId }, actorId,
);

/* Take a card back. Logged as a return, like the Return RFID tab:
   { success, message, returns: [returnRow] }. */
export const takeBackEventCard = ({ registrationId, actorId }) => sendJson(
  'DELETE', `/api/rfid/event-checkin?registrationId=${enc(registrationId)}&actorId=${enc(actorId || '')}`, null, actorId,
);

/* Is this the card that unlocks corrections? { success, ok, message } */
export const checkMasterCard = ({ uid, eventId, actorId }) => sendJson(
  'POST', '/api/rfid/master-card', { uid, eventId }, actorId,
);
