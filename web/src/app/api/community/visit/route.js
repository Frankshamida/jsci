import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { isMissing } from '@/lib/hubServer';

export const dynamic = 'force-dynamic';

// ============================================================
// /api/community/visit - the last visit to the hub, kept on the server
//   POST { userId } -> { success, previous, stored }
// Answers with the visit before this one (what "new" is measured from) and
// records this one. `stored: false` until community_hub_redesign.sql is run;
// the hub then remembers the visit in the browser instead.
// ============================================================

const reply = (body, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

export async function POST(request) {
  try {
    const { userId } = await request.json().catch(() => ({}));
    if (!userId) return reply({ success: false, message: 'Please sign in again.' }, 401);
    const { data: user, error } = await supabase.from('users').select('id, hub_last_seen_at, is_active').eq('id', String(userId)).maybeSingle();
    if (error && isMissing(error)) return reply({ success: true, previous: null, stored: false });
    if (error || !user || user.is_active === false) return reply({ success: false, message: 'Please sign in again.' }, 401);
    await supabase.from('users').update({ hub_last_seen_at: new Date().toISOString() }).eq('id', user.id);
    return reply({ success: true, previous: user.hub_last_seen_at || null, stored: true });
  } catch (e) {
    console.error('[community/visit]', e?.message);
    return reply({ success: false, message: 'Internal server error' }, 500);
  }
}
