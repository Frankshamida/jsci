// Report to Super Admin. Anyone signed in can send one; only Super Admins can
// read them, and the person reported is never told who reported them.
//
//   POST  { actorId, kind, details, attached }     send a report
//   GET   ?actorId=                                 the Reports inbox (Super Admin)
//   PATCH { actorId, id, status: 'new' | 'done' }   resolve, or reopen

import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { CHAT_LIMITS, REPORT_KINDS } from '@/lib/chat';
import { chatActor, isSuperAdmin, fullName, notify, isMissingTable, NEEDS_MIGRATION, allMembers } from '@/lib/chatServer';

const bad = (message, status = 400, extra = {}) => NextResponse.json({ success: false, message, ...extra }, { status });
const needsMigration = () => bad(NEEDS_MIGRATION, 503, { code: 'NEEDS_MIGRATION' });

export async function POST(request) {
  const body = await request.json().catch(() => null);
  const me = await chatActor(body?.actorId);
  if (me.error) return bad(me.error, me.status);
  const kind = REPORT_KINDS.some((k) => k.key === body?.kind) ? body.kind : null;
  if (!kind) return bad('Pick what the report is about.');

  // At most 10 reports an hour from one account.
  const since = new Date(Date.now() - 3600e3).toISOString();
  const { count, error: cErr } = await supabaseAdmin.from('chat_reports').select('id', { count: 'exact', head: true }).eq('reporter_id', me.user.id).gte('created_at', since);
  if (cErr) { if (isMissingTable(cErr)) return needsMigration(); return bad(cErr.message, 500); }
  if ((count || 0) >= 10) return bad('You have sent several reports this hour. The Super Admin will get to them soon.', 429);

  const s = (v, n) => String(v ?? '').trim().slice(0, n);
  const a = body?.attached;
  const attached = a ? { label: s(a.label, 80), name: s(a.name, 120), text: s(a.text, 1000), messageId: s(a.messageId, 64), personId: s(a.personId, 64) } : null;
  const { data, error } = await supabaseAdmin.from('chat_reports')
    .insert({ reporter_id: me.user.id, kind, details: s(body?.details, CHAT_LIMITS.details), attached })
    .select('id').single();
  if (error) { if (isMissingTable(error)) return needsMigration(); return bad(error.message, 500); }

  const supers = (await allMembers()).filter(isSuperAdmin).map((u) => u.id);
  const label = REPORT_KINDS.find((k) => k.key === kind).label;
  await notify(supers, 'New report in Chat', `${fullName(me.user)}: ${label}. Open Chat > Reports inbox.`);
  return NextResponse.json({ success: true, data });
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const me = await chatActor(searchParams.get('actorId'));
  if (me.error) return bad(me.error, me.status);
  if (!isSuperAdmin(me.user)) return bad('Only the Super Admin can read reports.', 403);
  const { data, error } = await supabaseAdmin.from('chat_reports').select('*').order('created_at', { ascending: false }).limit(100);
  if (error) { if (isMissingTable(error)) return needsMigration(); return bad(error.message, 500); }
  const ids = [...new Set((data || []).flatMap((r) => [r.reporter_id, r.resolved_by]).filter(Boolean))];
  const { data: people } = ids.length ? await supabaseAdmin.from('users').select('id, firstname, lastname, profile_picture').in('id', ids) : { data: [] };
  const byId = Object.fromEntries((people || []).map((u) => [u.id, u]));
  return NextResponse.json({
    success: true,
    data: (data || []).map((r) => ({
      ...r,
      reporter: byId[r.reporter_id] ? { id: r.reporter_id, name: fullName(byId[r.reporter_id]), picture: byId[r.reporter_id].profile_picture } : { id: r.reporter_id, name: 'A member' },
      resolved_by_name: r.resolved_by && byId[r.resolved_by] ? fullName(byId[r.resolved_by]) : null,
    })),
  });
}

export async function PATCH(request) {
  const body = await request.json().catch(() => null);
  const me = await chatActor(body?.actorId);
  if (me.error) return bad(me.error, me.status);
  if (!isSuperAdmin(me.user)) return bad('Only the Super Admin can change reports.', 403);
  const done = body?.status === 'done';
  const { data, error } = await supabaseAdmin.from('chat_reports')
    .update({ status: done ? 'done' : 'new', resolved_by: done ? me.user.id : null, resolved_at: done ? new Date().toISOString() : null })
    .eq('id', String(body?.id || '')).select('*').maybeSingle();
  if (error) { if (isMissingTable(error)) return needsMigration(); return bad(error.message, 500); }
  if (!data) return bad('That report is gone.', 404);
  return NextResponse.json({ success: true, data });
}
