import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { fileExcuse, takeBackExcuse, decideExcuse } from '@/lib/pawServer';
import { pawActor, answer, failed, readBody } from '@/lib/pawRoute';

// Always read fresh from the database, never from Next's fetch cache.
export const fetchCache = 'force-no-store';

// GET - Fetch excuses
// ?userId=xxx -> own excuses (song leader)
// ?all=true -> all excuses (admin)
// ?status=Pending -> filter by status
// ?date=2026-03-08 -> excuses for a specific date
// ?roleType=Song Leader -> filter by role type
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get('userId');
    const all = searchParams.get('all');
    const status = searchParams.get('status');
    const date = searchParams.get('date');
    const roleType = searchParams.get('roleType');

    let query = supabase.from('lineup_excuses').select('*').order('created_at', { ascending: false });

    if (userId && userId !== 'undefined' && !all) {
      query = query.eq('user_id', userId);
    } else if (!all && (!userId || userId === 'undefined')) {
      return NextResponse.json({ success: true, data: [] });
    }
    if (status) {
      query = query.eq('status', status);
    }
    if (date) {
      query = query.eq('excuse_date', date);
    }
    if (roleType) {
      query = query.eq('role_type', roleType);
    }

    const { data, error } = await query;
    if (error) throw error;

    return NextResponse.json({ success: true, data: data || [] });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

// POST - Create a new excuse

// ------------------------------------------------------------------ writes
// Since the My Ministry pages (components/paw), writes here go through the
// shared rules in lib/pawServer - the same ones /api/paw/* and the Ministry
// app use - so an excuse, a sub or a lineup tells the same people and checks
// the same things wherever it is made. The caller names their account
// (actorId, as with lib/actor.js); what it may do is decided on the server.

// POST { actorId, excuseDate, reason, roleType? }   file your own excuse
export async function POST(request) {
  const body = await readBody(request);
  const gate = await pawActor(request, body);
  if (gate.response) return gate.response;
  try {
    return answer(await fileExcuse(gate.actor, { date: body.excuseDate || body.date, reason: body.reason, roleType: body.roleType }));
  } catch (error) {
    return failed('POST /api/lineup/excuses', error);
  }
}

// PUT { actorId, id, status: 'Approved'|'Rejected', adminNote? }   plotters and admins
export async function PUT(request) {
  const body = await readBody(request);
  const gate = await pawActor(request, body);
  if (gate.response) return gate.response;
  const status = body.status || (body.decision === 'approve' ? 'Approved' : body.decision === 'reject' ? 'Rejected' : '');
  if (status !== 'Approved' && status !== 'Rejected') return answer({ ok: false, status: 400, message: 'Approve or not?' });
  try {
    return answer(await decideExcuse(gate.actor, body.id, status === 'Approved', body.adminNote || body.note));
  } catch (error) {
    return failed('PUT /api/lineup/excuses', error);
  }
}

// DELETE ?id=&actorId=   take back your own, while it waits
export async function DELETE(request) {
  const gate = await pawActor(request);
  if (gate.response) return gate.response;
  try {
    return answer(await takeBackExcuse(gate.actor, new URL(request.url).searchParams.get('id')));
  } catch (error) {
    return failed('DELETE /api/lineup/excuses', error);
  }
}
