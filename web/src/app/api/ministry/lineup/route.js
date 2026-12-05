import { NextResponse } from 'next/server';
import { requireMinistryUser } from '@/lib/ministryAuth';
import { saveSongs } from '@/lib/pawServer';
import { appActor, appAnswer, appFailed } from '@/lib/pawApp';

// Always read fresh from the database, never from Next's fetch cache.
export const fetchCache = 'force-no-store';

// PUT - The Song Leader of a lineup sets its songs: { scheduleId, slowSongs, fastSongs }.
// Only the songs change; the people on the lineup stay as plotted. Every song
// passes the same worship check as the website (lib/songCheck.js): a song that
// is not for worship, or one the check cannot judge, is refused with the reason.
export async function PUT(request) {
  const auth = await requireMinistryUser(request);
  if (auth.response) return auth.response;
  try {
    const actor = await appActor(auth.user);
    if (!actor) return NextResponse.json({ success: false, message: 'Account not found.' }, { status: 400 });
    const { scheduleId, slowSongs, fastSongs } = await request.json();
    return appAnswer(await saveSongs(actor, { scheduleId, slowSongs, fastSongs }));
  } catch (error) {
    return appFailed('PUT /api/ministry/lineup', error);
  }
}
