import { NextResponse } from 'next/server';
import { requireMinistryUser } from '@/lib/ministryAuth';
import { requestSub, acceptSub, thankSub, cancelSub } from '@/lib/pawServer';
import { appActor, appAnswer, appFailed } from '@/lib/pawApp';

// Always read fresh from the database, never from Next's fetch cache.
export const fetchCache = 'force-no-store';

// The same rules as the website (lib/pawServer.js): only people who hold that
// part, are free that day and are not on the lineup can take a sub, and the
// first one wins.
async function who(request) {
  const auth = await requireMinistryUser(request);
  if (auth.response) return auth;
  const actor = await appActor(auth.user);
  if (!actor) return { response: NextResponse.json({ success: false, message: 'Account not found.' }, { status: 400 }) };
  return { actor };
}

// POST - Ask for a substitute for one of your parts: { scheduleId, roleType, reason }.
export async function POST(request) {
  const w = await who(request);
  if (w.response) return w.response;
  try {
    const { scheduleId, roleType, reason } = await request.json();
    return appAnswer(await requestSub(w.actor, { scheduleId, roleType, reason }));
  } catch (error) {
    return appFailed('POST /api/ministry/substitutes', error);
  }
}

// PUT - { id, action: 'accept' } or { id, action: 'thank-you', message }.
export async function PUT(request) {
  const w = await who(request);
  if (w.response) return w.response;
  try {
    const { id, action, message } = await request.json();
    if (action === 'accept') return appAnswer(await acceptSub(w.actor, id));
    if (action === 'thank-you') return appAnswer(await thankSub(w.actor, id, message));
    return NextResponse.json({ success: false, message: 'Unknown action.' }, { status: 400 });
  } catch (error) {
    return appFailed('PUT /api/ministry/substitutes', error);
  }
}

// DELETE - Cancel your own request before anybody takes it: ?id=
export async function DELETE(request) {
  const w = await who(request);
  if (w.response) return w.response;
  try {
    return appAnswer(await cancelSub(w.actor, new URL(request.url).searchParams.get('id')));
  } catch (error) {
    return appFailed('DELETE /api/ministry/substitutes', error);
  }
}
