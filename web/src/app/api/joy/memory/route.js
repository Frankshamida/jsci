import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { checkWords } from '@/lib/chat';
import { noteProblem } from '@/lib/joyAi';
import { JOY_MIGRATION_NOTE, joyAsker, joyTablesMissing, memoriesOf, readJoySettings } from '@/lib/joyAiServer';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

const MAX_NOTES = 20;
const fail = (message, status = 400) => NextResponse.json({ success: false, message }, { status });

// The short notes a person asked Joy to remember ("remember I prefer
// Tagalog"), only while the Super Admin allows it (Dashboard > Joy AI >
// Memory). Each person sees and forgets only their own. Never kept:
// passwords and codes, long numbers, money, and words about something heavy.
//
//   GET    ?actorId=                 their notes, newest first
//   POST   { actorId, note }         keep one
//   DELETE { actorId, id } | { actorId, all: true }
export async function GET(request) {
  const user = await joyAsker(new URL(request.url).searchParams.get('actorId'));
  if (!user) return fail('Please sign in again.', 401);
  const settings = await readJoySettings();
  try {
    const notes = settings.memNotes ? await memoriesOf(user.id, settings.keepDays) : [];
    return NextResponse.json({ success: true, data: notes, on: settings.memNotes }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    if (joyTablesMissing(error)) return NextResponse.json({ success: true, data: [], on: false, setup: JOY_MIGRATION_NOTE });
    return fail(error.message, 500);
  }
}

export async function POST(request) {
  const body = (await request.json().catch(() => null)) || {};
  const user = await joyAsker(body.actorId);
  if (!user) return fail('Please sign in again.', 401);
  const settings = await readJoySettings();
  if (!settings.memNotes) return fail('Joy doesn’t keep notes right now. The Super Admin can switch that on in Joy AI.', 403);
  const note = String(body.note || '').replace(/\s+/g, ' ').trim();
  const problem = noteProblem(note) || (checkWords(note) ? 'I’d rather not keep that one. If something is heavy on your heart, a Pastor would love to talk with you in Chat.' : null);
  if (problem) return fail(problem, 422);
  try {
    const { data, error } = await supabaseAdmin.from('joy_memories').insert({ user_id: user.id, note }).select('id, note, created_at').single();
    if (error) throw error;
    // The newest twenty.
    const { data: all } = await supabaseAdmin.from('joy_memories').select('id').eq('user_id', user.id).order('created_at', { ascending: false });
    const extra = (all || []).slice(MAX_NOTES).map((r) => r.id);
    if (extra.length) await supabaseAdmin.from('joy_memories').delete().in('id', extra);
    return NextResponse.json({ success: true, data }, { status: 201 });
  } catch (error) {
    if (joyTablesMissing(error)) return fail(JOY_MIGRATION_NOTE, 503);
    return fail(error.message, 500);
  }
}

export async function DELETE(request) {
  const body = (await request.json().catch(() => null)) || {};
  const user = await joyAsker(body.actorId);
  if (!user) return fail('Please sign in again.', 401);
  try {
    let q = supabaseAdmin.from('joy_memories').delete().eq('user_id', user.id);
    if (!body.all) {
      if (!body.id) return fail('Which note?');
      q = q.eq('id', body.id);
    }
    const { error } = await q;
    if (error) throw error;
    return NextResponse.json({ success: true });
  } catch (error) {
    if (joyTablesMissing(error)) return fail(JOY_MIGRATION_NOTE, 503);
    return fail(error.message, 500);
  }
}
