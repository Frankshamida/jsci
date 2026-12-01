import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { requireRole, ADMIN_ROLES } from '@/lib/actor';
import { isMissing, viewerOf } from '@/lib/hubServer';

export const dynamic = 'force-dynamic';

// ============================================================
// /api/community/reports - posts sent to the admins to look at
//   POST  { postId, userId, reason }      a member: "Report to the admins"
//   GET   ?actorId=                       Admin / Super Admin: what is open
//   PATCH { id, actorId, status }         kept | asked | removed
// Joy's kindness check files its own reports when a writer posts anyway
// (api/community POST). Nobody but the admins is told about a report.
// ============================================================

const reply = (body, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const NEEDS_UPDATE = 'Reports need a database update first.';

export async function POST(request) {
  try {
    const { postId, userId, reason } = await request.json().catch(() => ({}));
    if (!postId) return reply({ success: false, message: 'Post ID required' }, 400);
    const viewer = await viewerOf(userId);
    if (!viewer) return reply({ success: false, message: 'Please sign in again.' }, 401);
    const { error } = await supabase.from('community_post_reports').upsert(
      { post_id: postId, reporter_id: viewer.id, source: 'member', reason: String(reason || '').slice(0, 300) || null, status: 'open' },
      { onConflict: 'post_id,reporter_id,source' },
    );
    if (error) return reply({ success: false, message: isMissing(error) ? NEEDS_UPDATE : 'Could not send the report.' }, isMissing(error) ? 409 : 500);
    return reply({ success: true });
  } catch (e) {
    console.error('[community/reports POST]', e?.message);
    return reply({ success: false, message: 'Internal server error' }, 500);
  }
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const who = await requireRole(searchParams.get('actorId'), ADMIN_ROLES);
    if (who.error) return reply({ success: false, message: who.error }, who.status);
    const { data: rows, error } = await supabase
      .from('community_post_reports')
      .select('id, post_id, reporter_id, source, reason, created_at')
      .eq('status', 'open')
      .order('created_at', { ascending: false })
      .limit(30);
    if (error) return reply({ success: true, data: [], migrated: !isMissing(error) });

    const postIds = [...new Set((rows || []).map((r) => r.post_id))];
    const reporterIds = [...new Set((rows || []).map((r) => r.reporter_id).filter(Boolean))];
    const [{ data: posts }, { data: people }] = await Promise.all([
      postIds.length ? supabase.from('community_posts').select('id, author_id, author_name, content, post_type, is_active, created_at').in('id', postIds) : { data: [] },
      reporterIds.length ? supabase.from('users').select('id, firstname, lastname').in('id', reporterIds) : { data: [] },
    ]);
    const postOf = new Map((posts || []).map((p) => [p.id, p]));
    const nameOf = new Map((people || []).map((u) => [u.id, [u.firstname, u.lastname].filter(Boolean).join(' ')]));
    const data = (rows || [])
      .filter((r) => postOf.get(r.post_id)?.is_active !== false)
      .map((r) => ({ ...r, reporter_name: nameOf.get(r.reporter_id) || '', post: postOf.get(r.post_id) || null }));
    return reply({ success: true, data, migrated: true });
  } catch (e) {
    console.error('[community/reports GET]', e?.message);
    return reply({ success: false, message: 'Internal server error' }, 500);
  }
}

export async function PATCH(request) {
  try {
    const { id, actorId, status } = await request.json().catch(() => ({}));
    if (!id || !['kept', 'asked', 'removed'].includes(status)) return reply({ success: false, message: 'Report and status required' }, 400);
    const who = await requireRole(actorId, ADMIN_ROLES);
    if (who.error) return reply({ success: false, message: who.error }, who.status);
    const { data: report, error } = await supabase.from('community_post_reports').select('id, post_id').eq('id', id).maybeSingle();
    if (error || !report) return reply({ success: false, message: 'Report not found' }, 404);
    // Every open report on that post is settled together.
    await supabase.from('community_post_reports')
      .update({ status, resolved_by: who.user.id, resolved_at: new Date().toISOString() })
      .eq('post_id', report.post_id).eq('status', 'open');
    if (status === 'removed') await supabase.from('community_posts').update({ is_active: false }).eq('id', report.post_id);
    return reply({ success: true });
  } catch (e) {
    console.error('[community/reports PATCH]', e?.message);
    return reply({ success: false, message: 'Internal server error' }, 500);
  }
}
