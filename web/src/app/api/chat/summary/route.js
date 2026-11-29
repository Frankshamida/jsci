// The number on the sidebar's Chat item: unread chats and group messages, plus
// new care notes (pastors) and new reports (Super Admin). Polled about once a
// minute while the dashboard is open.

import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { chatActor, ministryNames, groupsFor, isPastor, isSuperAdmin } from '@/lib/chatServer';

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const me = await chatActor(searchParams.get('actorId'));
  if (me.error) return NextResponse.json({ success: false, message: me.error }, { status: me.status });
  const uid = me.user.id;
  const out = { chats: 0, groups: 0, care: 0, reports: 0 };
  const { count: dm } = await supabaseAdmin.from('messages').select('id', { count: 'exact', head: true }).eq('receiver_id', uid).eq('is_read', false).eq('is_broadcast', false);
  out.chats = dm || 0;
  try {
    const keys = groupsFor(me.user, await ministryNames());
    if (keys.length) {
      const [{ data: reads }, { data: rows }] = await Promise.all([
        supabaseAdmin.from('chat_group_reads').select('group_key, last_read_at').eq('user_id', uid),
        supabaseAdmin.from('chat_group_messages').select('group_key, sender_id, created_at').in('group_key', keys).gte('created_at', new Date(Date.now() - 14 * 864e5).toISOString()).limit(500),
      ]);
      const readAt = Object.fromEntries((reads || []).map((r) => [r.group_key, Date.parse(r.last_read_at)]));
      out.groups = (rows || []).filter((r) => r.sender_id !== uid && Date.parse(r.created_at) > (readAt[r.group_key] || 0)).length;
    }
    if (isPastor(me.user)) {
      const { count } = await supabaseAdmin.from('care_alerts').select('id', { count: 'exact', head: true }).eq('status', 'new');
      out.care = count || 0;
    }
    if (isSuperAdmin(me.user)) {
      const { count } = await supabaseAdmin.from('chat_reports').select('id', { count: 'exact', head: true }).eq('status', 'new');
      out.reports = count || 0;
    }
  } catch { /* the chat tables are not set up yet: direct messages only */ }
  return NextResponse.json({ success: true, data: { ...out, total: out.chats + out.groups + out.care + out.reports } });
}
