import { NextResponse } from 'next/server';
import { cached } from '@/lib/serverCache';
import {
  findEventActor, canWorkEvent, isEventManager, isCommitteeMember, committeeEventIds,
} from '@/lib/eventCommittee';

// Who may work an event's card desk: the door, the counters, giving and taking
// back cards. SERVER ONLY.
//
// The same people who can open an event's Attendance tab today: Admins and
// Super Admins (every event), Pastors (they manage events too - see
// 'events-management' in lib/permissions.js), and Event Committee members on
// the events they are assigned to (lib/eventCommittee.js).
//
// The caller is still named by the id the browser sends - there is no signed
// session yet (security plan, phase 2). This stops anybody who is not signed
// in as one of these, which the card routes did not do at all.

const DESK_ROLES = ['Pastor'];

// Asked on every tap, so the account is kept for a minute rather than read
// from the database each time a card is tapped.
export function deskActor(actorId) {
  if (!actorId) return Promise.resolve(null);
  return cached(`desk-actor:${actorId}`, 60_000, () => findEventActor(String(actorId)));
}

export function mayRunDesk(actor, eventId) {
  if (!actor || actor.is_active === false) return false;
  return canWorkEvent(actor, eventId) || DESK_ROLES.includes(actor.role);
}

// Which events this account may see on the card desk. null means all of them.
export function deskEventScope(actor) {
  if (isEventManager(actor) || DESK_ROLES.includes(actor?.role)) return null;
  return isCommitteeMember(actor) ? committeeEventIds(actor) : [];
}

function deniedMessage(actor) {
  if (!actor) return 'Could not tell who is signed in. Please sign out and sign in again.';
  if (isCommitteeMember(actor)) return 'You are not assigned to this event. Ask an Admin to add it to your committee assignments.';
  return `Only Admins, Pastors and assigned Event Committee members can use the event card desk. Your account is signed in as "${actor.role || 'no role'}".`;
}

// { actor } when allowed, { denied: Response } when not.
export async function gateDesk(actorId, eventId) {
  const actor = await deskActor(actorId);
  if (mayRunDesk(actor, eventId)) return { actor };
  return {
    actor,
    denied: NextResponse.json(
      { success: false, code: 'NOT_STAFF', message: deniedMessage(actor) },
      { status: actor ? 403 : 401 },
    ),
  };
}
