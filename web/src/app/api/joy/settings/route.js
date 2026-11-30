import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/actor';
import { publicJoySettings } from '@/lib/joyAi';
import { readJoySettings, saveJoySettings } from '@/lib/joyAiServer';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

// Dashboard > Joy AI's settings (lib/joyAi DEFAULT_JOY_SETTINGS).
//
//   GET               what Joy needs to know in a browser: is she on (homepage,
//                     dashboard), does the conversation follow you between
//                     pages, may people ask her to remember things, and the
//                     starters the Super Admin chose. Open: none of it is private.
//   GET ?actorId=     all of it, for an Admin or the Super Admin (the page)
//   PUT { actorId, settings }   the Super Admin only
export async function GET(request) {
  const settings = await readJoySettings();
  const actorId = new URL(request.url).searchParams.get('actorId');
  if (actorId) {
    const who = await requireRole(actorId, ['Admin']);
    if (!who.error) return NextResponse.json({ success: true, data: settings }, { headers: NO_STORE });
  }
  return NextResponse.json({ success: true, data: publicJoySettings(settings) }, { headers: NO_STORE });
}

export async function PUT(request) {
  const body = (await request.json().catch(() => null)) || {};
  const who = await requireRole(body.actorId, []);
  if (who.error) {
    return NextResponse.json({
      success: false,
      message: who.status === 403 ? 'Only the Super Admin can change how Joy behaves.' : who.error,
    }, { status: who.status });
  }
  try {
    const data = await saveJoySettings(body.settings, who.user.id);
    return NextResponse.json({ success: true, data });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message || 'Could not save Joy’s settings.' }, { status: 500 });
  }
}
