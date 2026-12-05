import { NextResponse } from 'next/server';
import { requireMinistryUser } from '@/lib/ministryAuth';
import { fileExcuse, takeBackExcuse } from '@/lib/pawServer';
import { appActor, appAnswer, appFailed } from '@/lib/pawApp';

// Always read fresh from the database, never from Next's fetch cache.
export const fetchCache = 'force-no-store';

// The same rules as the website's My Schedule (lib/pawServer.js): one excuse
// per date, from today up to a year ahead, and the Schedule Plotter, Admins
// and Super Admins are told at once.

// POST - File an excuse: { date, reason, roleType }.
export async function POST(request) {
  const auth = await requireMinistryUser(request);
  if (auth.response) return auth.response;
  try {
    const actor = await appActor(auth.user);
    if (!actor) return NextResponse.json({ success: false, message: 'Account not found.' }, { status: 400 });
    const { date, reason, roleType } = await request.json();
    return appAnswer(await fileExcuse(actor, { date, reason, roleType }));
  } catch (error) {
    return appFailed('POST /api/ministry/excuses', error);
  }
}

// DELETE - Take back one of your own excuses while it is still pending: ?id=
export async function DELETE(request) {
  const auth = await requireMinistryUser(request);
  if (auth.response) return auth.response;
  try {
    const actor = await appActor(auth.user);
    if (!actor) return NextResponse.json({ success: false, message: 'Account not found.' }, { status: 400 });
    return appAnswer(await takeBackExcuse(actor, new URL(request.url).searchParams.get('id')));
  } catch (error) {
    return appFailed('DELETE /api/ministry/excuses', error);
  }
}
