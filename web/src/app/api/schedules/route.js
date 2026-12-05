import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { saveLineup, saveSongs, deleteLineup } from '@/lib/pawServer';
import { pawActor, answer, failed, readBody } from '@/lib/pawRoute';

// Always read fresh from the database, never from Next's fetch cache.
export const fetchCache = 'force-no-store';

// GET all schedules
export async function GET() {
  try {
    const { data: schedules, error } = await supabase
      .from('schedules')
      .select('*')
      .order('schedule_date', { ascending: false });

    if (error) {
      return NextResponse.json({ success: false, message: 'Error fetching schedules' }, { status: 500 });
    }

    // Transform to match the old format expected by the frontend
    const formatted = (schedules || []).map((s) => ({
      scheduleId: s.schedule_id,
      songLeader: s.song_leader,
      backupSingers: s.backup_singers || [],
      musicians: s.musicians || {},
      dancers: s.dancers || [],
      scheduleDate: s.schedule_date,
      practiceDate: s.practice_date,
      practiceTime: s.practice_time || null,
      callTime: s.call_time || null,
      slowSongs: s.slow_songs || [],
      fastSongs: s.fast_songs || [],
      submittedBy: s.submitted_by,
      status: s.status,
      // Substitute tracking — clean, no reason
      hasSubstitute: !!s.original_song_leader,
      originalSongLeader: s.original_song_leader || null,
    }));

    return NextResponse.json({ success: true, data: formatted });
  } catch (error) {
    console.error('Get schedules error:', error);
    return NextResponse.json({ success: false, message: 'Server error: ' + error.message }, { status: 500 });
  }
}

// POST create a new schedule/lineup

// ------------------------------------------------------------------ writes
// Since the My Ministry pages (components/paw), writes here go through the
// shared rules in lib/pawServer - the same ones /api/paw/* and the Ministry
// app use - so an excuse, a sub or a lineup tells the same people and checks
// the same things wherever it is made. The caller names their account
// (actorId, as with lib/actor.js); what it may do is decided on the server.

// POST / PUT { actorId, scheduleId?, scheduleDate, practiceDate, practiceTime, callTime,
//              songLeader, backupSingers, musicians, dancers, media?, slowSongs?, fastSongs? }
// People are saved by the Schedule Plotter (or an admin); songs by that
// Sunday's Song Leader (or a plotter / admin), each worship-checked again.
async function save(request, where) {
  const body = await readBody(request);
  const gate = await pawActor(request, body);
  if (gate.response) return gate.response;
  const { actor } = gate;
  try {
    const people = ['songLeader', 'backupSingers', 'musicians', 'dancers', 'media'].some((k) => body[k] !== undefined);
    const songs = Array.isArray(body.slowSongs) || Array.isArray(body.fastSongs);
    let scheduleId = body.scheduleId;
    let saved = null;
    if (people || !scheduleId) {
      saved = await saveLineup(actor, { ...body, date: body.scheduleDate || body.date });
      if (!saved.ok) return answer(saved);
      scheduleId = saved.data.scheduleId;
    }
    if (songs && [...(body.slowSongs || []), ...(body.fastSongs || [])].length) {
      const s = await saveSongs(actor, { scheduleId, slowSongs: body.slowSongs || [], fastSongs: body.fastSongs || [] });
      if (!s.ok || !saved) return answer(s);
    }
    return answer(saved);
  } catch (error) {
    return failed(where, error);
  }
}
export const POST = (request) => save(request, 'POST /api/schedules');
export const PUT = (request) => save(request, 'PUT /api/schedules');

// DELETE ?scheduleId=&actorId=   plotters and admins
export async function DELETE(request) {
  const gate = await pawActor(request);
  if (gate.response) return gate.response;
  try {
    return answer(await deleteLineup(gate.actor, new URL(request.url).searchParams.get('scheduleId')));
  } catch (error) {
    return failed('DELETE /api/schedules', error);
  }
}
