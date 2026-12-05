import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { requestSub, decideSub, acceptSub, cancelSub, thankSub } from '@/lib/pawServer';
import { pawActor, answer, failed, readBody } from '@/lib/pawRoute';

// Always read fresh from the database, never from Next's fetch cache.
export const fetchCache = 'force-no-store';

// GET - Fetch substitute requests
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const requesterId = searchParams.get('requesterId');
    const substituteId = searchParams.get('substituteId');
    const all = searchParams.get('all');
    const status = searchParams.get('status');
    const openForMe = searchParams.get('openForMe');
    const userId = searchParams.get('userId');

    let query = supabase.from('lineup_substitutes').select('*').order('created_at', { ascending: false });

    if (requesterId && !all) {
      query = query.eq('requester_id', requesterId);
    }
    if (substituteId) {
      query = query.eq('substitute_id', substituteId);
    }
    if (status) {
      query = query.eq('status', status);
    }
    // Filter by role type
    const roleType = searchParams.get('roleType');
    if (roleType) {
      query = query.eq('role_type', roleType);
    }
    // Open subs for others to accept (exclude own requests)
    if (openForMe && userId) {
      query = query.eq('status', 'Open for Sub').neq('requester_id', userId);
    }

    const { data, error } = await query;
    if (error) throw error;

    return NextResponse.json({ success: true, data: data || [] });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

// POST - Create a substitute request

// ------------------------------------------------------------------ writes
// Since the My Ministry pages (components/paw), writes here go through the
// shared rules in lib/pawServer - the same ones /api/paw/* and the Ministry
// app use - so an excuse, a sub or a lineup tells the same people and checks
// the same things wherever it is made. The caller names their account
// (actorId, as with lib/actor.js); what it may do is decided on the server.

// POST { actorId, scheduleId | scheduleDate, roleType?, reason }   ask for a sub for your part
export async function POST(request) {
  const body = await readBody(request);
  const gate = await pawActor(request, body);
  if (gate.response) return gate.response;
  try {
    return answer(await requestSub(gate.actor, { scheduleId: body.scheduleId, date: body.scheduleDate || body.date, roleType: body.roleType, reason: body.reason }));
  } catch (error) {
    return failed('POST /api/lineup/substitutes', error);
  }
}

// PUT { actorId, id, action: 'admin-approve'|'admin-reject'|'accept'|'thank-you', adminNote?, thankYouMessage? }
export async function PUT(request) {
  const body = await readBody(request);
  const gate = await pawActor(request, body);
  if (gate.response) return gate.response;
  const { actor } = gate;
  try {
    if (body.action === 'admin-approve' || body.action === 'approve') return answer(await decideSub(actor, body.id, true, body.adminNote || body.note));
    if (body.action === 'admin-reject' || body.action === 'reject') return answer(await decideSub(actor, body.id, false, body.adminNote || body.note));
    if (body.action === 'accept') return answer(await acceptSub(actor, body.id));
    if (body.action === 'thank-you' || body.action === 'thank') return answer(await thankSub(actor, body.id, body.thankYouMessage || body.message));
    return answer({ ok: false, status: 400, message: 'Unknown action.' });
  } catch (error) {
    return failed('PUT /api/lineup/substitutes', error);
  }
}

// DELETE ?id=&actorId=   cancel your own request
export async function DELETE(request) {
  const gate = await pawActor(request);
  if (gate.response) return gate.response;
  try {
    return answer(await cancelSub(gate.actor, new URL(request.url).searchParams.get('id')));
  } catch (error) {
    return failed('DELETE /api/lineup/substitutes', error);
  }
}
