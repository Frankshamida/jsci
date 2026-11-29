// The Care inbox. When a member writes about wanting to die, Joy cares for
// them in the chat and tells the pastors here (and says so to the member).
// Only accounts with the Pastor role can read it.
//
//   POST  { actorId, text, place, choice }    a member's hard moment: one open alert a day, updated after that
//   GET   ?actorId=                            the Care inbox (pastors)
//   PATCH { actorId, id, action: 'take' | 'done' | 'reopen' | 'note', note }

import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { checkWords, CHAT_LIMITS } from '@/lib/chat';
import { chatActor, isPastor, fullName, notify, isMissingTable, NEEDS_MIGRATION, allMembers } from '@/lib/chatServer';
import { ministriesOf } from '@/lib/userRoles';

const bad = (message, status = 400, extra = {}) => NextResponse.json({ success: false, message, ...extra }, { status });
const needsMigration = () => bad(NEEDS_MIGRATION, 503, { code: 'NEEDS_MIGRATION' });
const CHOICES = ['Prayed with Joy', 'Opened a chat with a pastor', 'Sent the message anyway', 'Changed the message'];

export async function POST(request) {
  const body = await request.json().catch(() => null);
  const me = await chatActor(body?.actorId);
  if (me.error) return bad(me.error, me.status);
  const s = (v, n) => String(v ?? '').trim().slice(0, n);
  const text = s(body?.text, CHAT_LIMITS.text);
  const place = s(body?.place, 160);
  const choice = CHOICES.includes(body?.choice) ? body.choice : null;
  // Only a message Joy would flag starts an alert; a choice can follow it.
  if (!choice && checkWords(text) !== 'harmful') return bad('Nothing to tell the pastors.');

  const since = new Date(Date.now() - 864e5).toISOString();
  const { data: open, error } = await supabaseAdmin.from('care_alerts').select('*').eq('user_id', me.user.id).neq('status', 'done').gte('created_at', since).order('created_at', { ascending: false }).limit(1);
  if (error) { if (isMissingTable(error)) return needsMigration(); return bad(error.message, 500); }
  const current = open?.[0];
  if (current) {
    const patch = { updated_at: new Date().toISOString() };
    if (text && checkWords(text) === 'harmful') { patch.text = text; if (place) patch.place = place; }
    if (choice && !current.choices.includes(choice)) patch.choices = [...current.choices, choice];
    await supabaseAdmin.from('care_alerts').update(patch).eq('id', current.id);
    return NextResponse.json({ success: true, data: { id: current.id } });
  }
  if (!text) return bad('Nothing to tell the pastors.');
  const { data, error: iErr } = await supabaseAdmin.from('care_alerts')
    .insert({ user_id: me.user.id, text, place, choices: choice ? [choice] : [] }).select('id').single();
  if (iErr) return bad(iErr.message, 500);
  // The bell says who, not what: the words stay in the Care inbox.
  const pastors = (await allMembers()).filter(isPastor).map((u) => u.id).filter((id) => id !== me.user.id);
  await notify(pastors, 'A member may need care', `Joy noticed ${fullName(me.user)} may be having a hard day. Open Chat > Care inbox.`);
  return NextResponse.json({ success: true, data });
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const me = await chatActor(searchParams.get('actorId'));
  if (me.error) return bad(me.error, me.status);
  if (!isPastor(me.user)) return bad('Only pastors can open the Care inbox.', 403);
  const { data, error } = await supabaseAdmin.from('care_alerts').select('*').order('created_at', { ascending: false }).limit(60);
  if (error) { if (isMissingTable(error)) return needsMigration(); return bad(error.message, 500); }
  const ids = [...new Set((data || []).flatMap((c) => [c.user_id, c.taken_by]).filter(Boolean))];
  const { data: people } = ids.length ? await supabaseAdmin.from('users').select('id, firstname, lastname, profile_picture, ministry, sub_role, phone').in('id', ids) : { data: [] };
  const byId = Object.fromEntries((people || []).map((u) => [u.id, u]));
  const rank = { new: 0, mine: 1, done: 2 };
  const rows = (data || []).map((c) => {
    const u = byId[c.user_id] || {};
    return {
      ...c,
      member: { id: c.user_id, name: fullName(u), picture: u.profile_picture || null, ministry: ministriesOf(u.ministry, u.sub_role)[0] || null, phone: u.phone || null },
      taken_by_name: c.taken_by && byId[c.taken_by] ? fullName(byId[c.taken_by]) : null,
    };
  }).sort((a, b) => rank[a.status] - rank[b.status] || b.created_at.localeCompare(a.created_at));
  return NextResponse.json({ success: true, data: rows });
}

export async function PATCH(request) {
  const body = await request.json().catch(() => null);
  const me = await chatActor(body?.actorId);
  if (me.error) return bad(me.error, me.status);
  if (!isPastor(me.user)) return bad('Only pastors can update the Care inbox.', 403);
  const { data: c, error } = await supabaseAdmin.from('care_alerts').select('*').eq('id', String(body?.id || '')).maybeSingle();
  if (error) { if (isMissingTable(error)) return needsMigration(); return bad(error.message, 500); }
  if (!c) return bad('That care note is gone.', 404);
  const now = new Date().toISOString();
  const patch = { updated_at: now };
  switch (body?.action) {
    case 'take': patch.status = 'mine'; patch.taken_by = me.user.id; break;
    case 'done': patch.status = 'done'; patch.taken_by = c.taken_by || me.user.id; break;
    case 'reopen': patch.status = c.taken_by ? 'mine' : 'new'; break;
    case 'note': {
      const text = String(body?.note || '').trim().slice(0, CHAT_LIMITS.note);
      if (!text) return bad('Write the note first.');
      patch.notes = [...(c.notes || []), { by: me.user.id, byName: fullName(me.user), at: now, text }];
      if (c.status === 'new') { patch.status = 'mine'; patch.taken_by = me.user.id; }
      break;
    }
    default: return bad('Unknown action.');
  }
  const { data, error: uErr } = await supabaseAdmin.from('care_alerts').update(patch).eq('id', c.id).select('*').single();
  if (uErr) return bad(uErr.message, 500);
  return NextResponse.json({ success: true, data });
}
