// A Guest asks to become a church member (the "Member Request" button on their
// Home in the dashboard). See lib/memberRequests.js.
//
//   GET  ?actorId=..      { requestedAt, canAsk }
//   POST { actorId }      sends the request to the Super Admin; asking again
//                         within 24 hours sends nothing new

import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { ASK_AGAIN_MS, markRequested, notifyRequest, onlyGuest, requestedAt } from '@/lib/memberRequests';

export const dynamic = 'force-dynamic';

const bad = (message, status = 400) => NextResponse.json({ success: false, message }, { status });
const canAsk = (at) => !at || Date.now() - new Date(at).getTime() >= ASK_AGAIN_MS;

async function guestOf(actorId) {
  if (!actorId) return { error: bad('Please sign in first.', 401) };
  const { data: user, error } = await supabaseAdmin.from('users')
    .select('id, firstname, lastname, email, member_id, role, additional_roles, status, is_active')
    .eq('id', String(actorId)).maybeSingle();
  if (error) throw error;
  if (!user || user.is_active === false) return { error: bad('Please sign in again.', 401) };
  return { user };
}

export async function GET(request) {
  try {
    const { user, error } = await guestOf(new URL(request.url).searchParams.get('actorId'));
    if (error) return error;
    if (!onlyGuest(user)) return NextResponse.json({ success: true, data: { member: true, requestedAt: null, canAsk: false } });
    const at = await requestedAt(user.id);
    return NextResponse.json({ success: true, data: { member: false, requestedAt: at, canAsk: canAsk(at) } });
  } catch (e) {
    console.error('member-request GET:', e?.message || e);
    return bad('Could not check your request just now.', 500);
  }
}

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const { user, error } = await guestOf(body.actorId);
    if (error) return error;
    if (!onlyGuest(user)) return bad('You are already a church member.', 409);

    const before = await requestedAt(user.id);
    if (!canAsk(before)) {
      return NextResponse.json({
        success: true,
        message: 'Your request is already with the church office.',
        data: { requestedAt: before, canAsk: false, already: true },
      });
    }

    const sent = await notifyRequest(user);
    if (!sent) return bad('There is no one at the church office to send it to yet. Please message the church office.', 503);
    const at = new Date().toISOString();
    await markRequested(user.id, at);
    return NextResponse.json({
      success: true,
      message: 'Request sent. The church office will welcome you as a member soon.',
      data: { requestedAt: at, canAsk: false },
    });
  } catch (e) {
    console.error('member-request POST:', e?.message || e);
    return bad('Your request could not be sent just now. Please try again.', 500);
  }
}
