import { supabase } from '@/lib/supabase';
import { pawActor, answer, failed, readBody } from '@/lib/pawRoute';

export const dynamic = 'force-dynamic';
// Always read fresh from the database, never from Next's fetch cache.
export const fetchCache = 'force-no-store';

// The My Ministry bell: your own notices about lineups, excuses, subs, songs
// and meetings, newest first.
//   GET ?actorId=                     { items, unread }
//   PUT { actorId, id } | { actorId, ids: [...] } | { actorId, all: true }   mark read (yours only)

const MINISTRY_LINKS = /^\/?(praise-worship|paw-schedule|create-lineup|song-playlist|ministry-meetings|lineup|meetings)\b/i;
const MINISTRY_TYPES = ['lineup', 'substitute', 'praise-worship'];
const isMinistry = (n) => MINISTRY_TYPES.includes(n.type) || MINISTRY_LINKS.test(String(n.link || ''));

export async function GET(request) {
  const gate = await pawActor(request);
  if (gate.response) return gate.response;
  try {
    const { data, error } = await supabase.from('notifications').select('id, title, message, type, link, is_read, created_at')
      .eq('user_id', gate.actor.id).order('created_at', { ascending: false }).limit(80);
    if (error) throw error;
    const items = (data || []).filter(isMinistry).slice(0, 40);
    return answer({ ok: true, status: 200, message: 'Loaded.', data: { items, unread: items.filter((n) => !n.is_read).length } });
  } catch (error) {
    return failed('GET /api/paw/notifications', error);
  }
}

export async function PUT(request) {
  const body = await readBody(request);
  const gate = await pawActor(request, body);
  if (gate.response) return gate.response;
  try {
    let q = supabase.from('notifications').update({ is_read: true }).eq('user_id', gate.actor.id).eq('is_read', false);
    if (Array.isArray(body.ids)) {
      const ids = body.ids.map(String).filter(Boolean).slice(0, 100);
      if (!ids.length) return answer({ ok: true, status: 200, message: 'Nothing to mark.', data: null });
      q = q.in('id', ids);
    } else if (!body.all) {
      if (!body.id) return answer({ ok: false, status: 400, message: 'Which notice?' });
      q = q.eq('id', String(body.id));
    }
    const { error } = await q;
    if (error) throw error;
    return answer({ ok: true, status: 200, message: 'Marked read.', data: null });
  } catch (error) {
    return failed('PUT /api/paw/notifications', error);
  }
}
