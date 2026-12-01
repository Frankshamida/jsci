import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { isMissing, viewerOf } from '@/lib/hubServer';

export const dynamic = 'force-dynamic';

// ============================================================
// /api/community/pray - "I'm praying" on a prayer request
//   POST { postId, userId } -> toggles; { success, praying, count }
// ============================================================

const reply = (body, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

export async function POST(request) {
  try {
    const { postId, userId } = await request.json().catch(() => ({}));
    if (!postId) return reply({ success: false, message: 'Post ID required' }, 400);
    const viewer = await viewerOf(userId);
    if (!viewer) return reply({ success: false, message: 'Please sign in again.' }, 401);

    const { data: post, error: postErr } = await supabase.from('community_posts').select('id, post_type, is_active').eq('id', postId).maybeSingle();
    if (postErr && isMissing(postErr)) return reply({ success: false, message: 'This needs a database update first.' }, 409);
    if (!post || post.is_active === false) return reply({ success: false, message: 'Post not found' }, 404);
    if (post.post_type !== 'prayer') return reply({ success: false, message: 'Only prayer requests can be prayed for here.' }, 400);

    const { data: mine, error } = await supabase.from('post_prayers').select('post_id').eq('post_id', postId).eq('user_id', viewer.id).maybeSingle();
    if (error) return reply({ success: false, message: isMissing(error) ? 'This needs a database update first.' : 'Could not save that.' }, isMissing(error) ? 409 : 500);
    if (mine) await supabase.from('post_prayers').delete().eq('post_id', postId).eq('user_id', viewer.id);
    else await supabase.from('post_prayers').insert({ post_id: postId, user_id: viewer.id });

    const { count } = await supabase.from('post_prayers').select('*', { count: 'exact', head: true }).eq('post_id', postId);
    return reply({ success: true, praying: !mine, count: count || 0 });
  } catch (e) {
    console.error('[community/pray]', e?.message);
    return reply({ success: false, message: 'Internal server error' }, 500);
  }
}
