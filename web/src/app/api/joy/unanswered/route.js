import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { requireRole } from '@/lib/actor';
import { JOY_MIGRATION_NOTE, joyTablesMissing } from '@/lib/joyAiServer';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

const KEEP_DAYS = 30;

// Dashboard > Joy AI > Unanswered, for an Admin or the Super Admin: the
// questions Joy said she was not sure about, with no names, kept 30 days
// from the last time someone asked. An answer is written through
// /api/joy-knowledge (POST kind 'answer'), which adds it to Joy's Knowledge.
//
//   GET ?actorId=            the list: open first, then answered and ignored
//   GET ?actorId=&count=1    just how many are open (the sidebar's number)
//   PATCH { actorId, id, action: 'ignore' | 'reopen' }
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const who = await requireRole(searchParams.get('actorId'), ['Admin']);
  if (who.error) return NextResponse.json({ success: false, message: who.error }, { status: who.status });
  try {
    if (searchParams.get('count')) {
      const { count, error } = await supabaseAdmin.from('joy_unanswered').select('id', { count: 'exact', head: true }).eq('status', 'open');
      if (error) throw error;
      return NextResponse.json({ success: true, data: { open: count || 0 } });
    }
    await supabaseAdmin.from('joy_unanswered').delete().lt('last_asked_at', new Date(Date.now() - KEEP_DAYS * 86400000).toISOString());
    const { data, error } = await supabaseAdmin.from('joy_unanswered')
      .select('id, question, asked_count, place, status, answer_doc_id, handled_at, first_asked_at, last_asked_at')
      .order('last_asked_at', { ascending: false }).limit(200);
    if (error) throw error;
    const order = { open: 0, answered: 1, ignored: 2 };
    const list = (data || []).sort((a, b) => order[a.status] - order[b.status] || (b.asked_count - a.asked_count));
    return NextResponse.json({ success: true, data: list });
  } catch (error) {
    if (joyTablesMissing(error)) return NextResponse.json({ success: true, data: searchParams.get('count') ? { open: 0 } : [], setup: JOY_MIGRATION_NOTE });
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function PATCH(request) {
  const body = (await request.json().catch(() => null)) || {};
  const who = await requireRole(body.actorId, ['Admin']);
  if (who.error) return NextResponse.json({ success: false, message: who.error }, { status: who.status });
  if (!body.id || !['ignore', 'reopen'].includes(body.action)) {
    return NextResponse.json({ success: false, message: 'Which question, and what to do with it?' }, { status: 400 });
  }
  try {
    const { data, error } = await supabaseAdmin.from('joy_unanswered').update({
      status: body.action === 'ignore' ? 'ignored' : 'open',
      handled_by: who.user.id,
      handled_at: new Date().toISOString(),
    }).eq('id', body.id).select('id, status').maybeSingle();
    if (error) throw error;
    if (!data) return NextResponse.json({ success: false, message: 'That question is no longer on the list.' }, { status: 404 });
    return NextResponse.json({ success: true, data });
  } catch (error) {
    if (joyTablesMissing(error)) return NextResponse.json({ success: false, message: JOY_MIGRATION_NOTE }, { status: 503 });
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
