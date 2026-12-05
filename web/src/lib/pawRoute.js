// The website's My Ministry routes (/api/paw/*): who is asking, and the answer.
// SERVER ONLY.
//
// The caller is named by the id the page sends (actorId), read fresh from the
// database: the account must exist, be active and belong to My Ministry
// (a position in Praise and Worship or Media, a plotter, a pastor or an
// admin). As with lib/actor.js, the id is still the browser's word until the
// signed session cookie lands; what each account may do is decided on the
// server from the account itself, never from what the page says it is.

import { NextResponse } from 'next/server';
import { actorIdOf } from '@/lib/actor';
import { actorById, inMyMinistry } from '@/lib/pawServer';

export async function pawActor(request, body) {
  const actor = await actorById(actorIdOf(request, body));
  if (!actor) return { response: NextResponse.json({ success: false, message: 'Please sign in again.' }, { status: 401 }) };
  if (!inMyMinistry(actor)) return { response: NextResponse.json({ success: false, message: 'My Ministry is for the Praise and Worship and Media teams.' }, { status: 403 }) };
  return { actor };
}

export const answer = (r) => NextResponse.json({ success: r.ok, message: r.message, data: r.data ?? null }, { status: r.status });

export function failed(where, error) {
  console.error(`${where}:`, error);
  return NextResponse.json({ success: false, message: 'Something went wrong. Please try again.' }, { status: 500 });
}

export async function readBody(request) {
  try { return await request.json(); } catch { return {}; }
}
