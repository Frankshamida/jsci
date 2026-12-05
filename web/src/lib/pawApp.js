// The Ministry app's routes answer with the shared My Ministry rules
// (lib/pawServer.js). SERVER ONLY.
import { NextResponse } from 'next/server';
import { actorById } from '@/lib/pawServer';

// The app reads a 403 as "your session ended" and signs out, so a refusal
// that is not about the session goes back as 400.
export const appAnswer = (r) => NextResponse.json(
  { success: r.ok, message: r.message, data: r.data ?? null },
  { status: r.status === 403 ? 400 : r.status },
);

/** The signed-in Ministry Member (from requireMinistryUser) as My Ministry sees them. */
export async function appActor(user) {
  return actorById(user?.id);
}

export function appFailed(where, error) {
  console.error(`${where}:`, error);
  return NextResponse.json({ success: false, message: 'Something went wrong. Please try again.' }, { status: 500 });
}
