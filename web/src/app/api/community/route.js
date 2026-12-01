import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { uploadBufferToCloudinary, deleteFromCloudinary, buildCloudinaryImageUrl, cloudinaryDefaults } from '@/lib/cloudinary';
import { requireRole } from '@/lib/actor';
import { POST_TYPES } from '@/lib/hub';
import { ensureEventPosts, eventCards, isMissing, labelOf, viewerOf } from '@/lib/hubServer';

export const dynamic = 'force-dynamic';

// ---- The redesigned hub's fields (community_hub_redesign.sql) ----
// A post type, the verse a Verse post shares, and "post without my name" on
// a prayer request. Read from JSON or a form alike. -> { fields } | { error }
function hubFields(get, viewer) {
  const type = String(get('postType') || 'post');
  const known = POST_TYPES.find((t) => t.key === type);
  if (!known) return { error: 'Unknown post type.' };
  if (known.staffOnly && !viewer?.isStaff) return { error: 'Only the pastors and admins can post announcements.' };
  const fields = { post_type: type };
  if (type === 'verse') {
    const ref = String(get('verseRef') || '').trim().slice(0, 80);
    const text = String(get('verseText') || '').trim().slice(0, 1200);
    if (!ref || !text) return { error: 'Look up a verse first.' };
    fields.verse_ref = ref;
    fields.verse_text = text;
  }
  const anon = String(get('isAnonymous') || '') === 'true' || get('isAnonymous') === true;
  if (anon && type === 'prayer') fields.is_anonymous = true;
  const flag = String(get('flagReason') || '');
  // phone | harsh | care (words about wanting to die: the admins should know)
  return { fields, flag: ['phone', 'harsh', 'care'].includes(flag) ? flag : null };
}

// Insert a post with the hub's fields; on a database without them yet, the
// old way: a verse is kept in the text, and a nameless prayer is refused
// rather than posted with the name on it.
async function insertPost(base, extra) {
  let { data, error } = await supabase.from('community_posts').insert({ ...base, ...extra }).select().single();
  if (error && isMissing(error) && Object.keys(extra).length) {
    if (extra.is_anonymous) return { error: 'Prayer requests without a name need a database update first. Please ask an admin.', status: 409 };
    const content = extra.verse_text ? [base.content, `“${extra.verse_text}” (${extra.verse_ref})`].filter(Boolean).join('\n\n') : base.content;
    ({ data, error } = await supabase.from('community_posts').insert({ ...base, content }).select().single());
  }
  if (error) { console.error('[community POST] insert error:', error.message); return { error: 'Failed to create post', status: 500 }; }
  return { post: data };
}

// Posted past Joy's kindness check: the admins get it to look at.
async function reportFlag(postId, authorId, reason) {
  if (!reason) return;
  try {
    await supabase.from('community_post_reports').insert({ post_id: postId, reporter_id: authorId, source: 'joy', reason });
  } catch { /* not migrated yet: nothing to report into */ }
}

// Safe error message
function safeMsg(e) {
  try {
    if (!e) return 'Unknown error';
    if (typeof e === 'string') return e;
    if (e instanceof Error) return e.message || 'Unknown error';
    return String(e);
  } catch { return 'Unknown error'; }
}

function safeJSON(data, status = 200, headers = {}) {
  try { return NextResponse.json(data, { status, headers }); }
  catch { return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', ...headers } }); }
}

// User-specific fields (liked/myReaction) make this response user-dependent.
// Disable shared caching so each user gets fresh personalization.
const FEED_CACHE_HEADERS = {
  'Cache-Control': 'no-store',
};

const imageTransform = { ...cloudinaryDefaults.image, width: 1400 };

function withDeliveryUrl(img) {
  if (!img) return img;
  return {
    ...img,
    delivery_url: buildCloudinaryImageUrl(img.google_drive_file_id, imageTransform),
  };
}

// GET - Fetch community posts (optimized - single query with counts)
export async function GET(request) {
  try {
    let limit = 50, userId = null, postId = null, hub = false;
    try {
      const { searchParams } = new URL(request.url);
      limit = Math.min(Math.max(parseInt(searchParams.get('limit')) || 50, 1), 200);
      userId = searchParams.get('userId');
      postId = searchParams.get('postId');
      hub = searchParams.get('hub') === '1';
    } catch { /* use defaults */ }

    // The hub's own feed: new events are written in as posts first.
    if (hub && !postId) { try { await ensureEventPosts(); } catch { /* the feed still loads */ } }
    const viewer = userId ? await viewerOf(userId).catch(() => null) : null;

    const postQuery = supabase.from('community_posts')
      .select('*, post_likes(count), post_comments(count)')
      .eq('is_active', true)
      .order('is_pinned', { ascending: false })
      .order('created_at', { ascending: false });

    let postsResp;
    if (postId) {
      postsResp = await postQuery.eq('id', postId).limit(1);
    } else {
      postsResp = await postQuery.limit(limit);
    }

    const { data: posts, error } = postsResp;

    if (error) {
      console.error('[community GET] query error:', error.message);
      return safeJSON({ success: false, message: 'Failed to load posts' }, 500);
    }

    const safePosts = posts || [];
    const postIds = safePosts.map(p => p.id);

    // Get user's reaction types in one query (latest wins if duplicates exist)
    let userReactionsMap = {};
    if (userId) {
      try {
        const { data: likes } = await supabase.from('post_likes')
          .select('post_id, reaction_type, created_at')
          .eq('user_id', userId)
          .order('created_at', { ascending: true }); // later rows overwrite earlier => latest wins
        if (likes) likes.forEach(l => { userReactionsMap[l.post_id] = l.reaction_type || 'heart'; });
      } catch { /* non-fatal */ }
    }

    // Get reaction counts grouped by type for all posts.
    // Dedupe per (post, user): each user counts once (their latest reaction),
    // so stray duplicate rows can never inflate the badges.
    let postReactionCounts = {};
    if (postIds.length > 0) {
      try {
        const { data: allLikes } = await supabase.from('post_likes')
          .select('post_id, user_id, reaction_type, created_at')
          .in('post_id', postIds)
          .order('created_at', { ascending: true });
        if (allLikes) {
          // Keep only the latest reaction per (post_id, user_id)
          const latestByUser = {}; // key: `${post_id}|${user_id}` -> reaction_type
          allLikes.forEach(l => {
            const key = `${l.post_id}|${l.user_id}`;
            latestByUser[key] = l.reaction_type || 'heart';
          });
          Object.entries(latestByUser).forEach(([key, rType]) => {
            const postId = key.split('|')[0];
            if (!postReactionCounts[postId]) postReactionCounts[postId] = { heart: 0, fire: 0, praise: 0, total: 0 };
            if (postReactionCounts[postId][rType] !== undefined) postReactionCounts[postId][rType]++;
            postReactionCounts[postId].total++;
          });
        }
      } catch { /* non-fatal */ }
    }

    // Get author profile pictures (and what shows under the name) in one query
    const authorIds = [...new Set(safePosts.map(p => p.author_id).filter(Boolean))];
    let authorPicMap = {};
    let authorLabelMap = {};
    if (authorIds.length > 0) {
      try {
        const { data: profiles } = await supabase.from('users')
          .select('id, profile_picture, role, ministry, sub_role')
          .in('id', authorIds);
        if (profiles) profiles.forEach(p => { authorPicMap[p.id] = p.profile_picture; authorLabelMap[p.id] = labelOf(p); });
      } catch { /* non-fatal */ }
    }

    // "I'm praying" on prayer requests (post_prayers, once migrated)
    let prayCount = {};
    let iPray = new Set();
    const prayerIds = safePosts.filter(p => p.post_type === 'prayer').map(p => p.id);
    if (prayerIds.length > 0) {
      try {
        const { data: prays, error: prayErr } = await supabase.from('post_prayers').select('post_id, user_id').in('post_id', prayerIds);
        if (!prayErr) (prays || []).forEach(r => { prayCount[r.post_id] = (prayCount[r.post_id] || 0) + 1; if (r.user_id === userId) iPray.add(r.post_id); });
      } catch { /* non-fatal */ }
    }

    // The event card on each Events post
    let events = {};
    try { events = await eventCards(safePosts.map(p => p.event_id)); } catch { /* non-fatal */ }

    // Get images for all posts in one query
    let postImagesMap = {};
    if (postIds.length > 0) {
      try {
        const { data: images } = await supabase.from('community_post_images')
          .select('*')
          .in('post_id', postIds)
          .order('display_order', { ascending: true });
        if (images) {
          images.forEach(img => {
            if (!postImagesMap[img.post_id]) postImagesMap[img.post_id] = [];
            postImagesMap[img.post_id].push(withDeliveryUrl(img));
          });
        }
      } catch { /* non-fatal */ }
    }

    const enriched = safePosts.map(post => {
      const mine = !!userId && post.author_id === userId;
      const out = {
        ...post,
        post_type: post.post_type || 'post',
        mine,
        likeCount: postReactionCounts[post.id]?.total || 0,
        reactionCounts: postReactionCounts[post.id] || { heart: 0, fire: 0, praise: 0, total: 0 },
        commentCount: post.post_comments?.[0]?.count || 0,
        liked: !!userReactionsMap[post.id],
        myReaction: userReactionsMap[post.id] || null,
        author_picture: authorPicMap[post.author_id] || null,
        author_label: authorLabelMap[post.author_id] || '',
        images: postImagesMap[post.id] || [],
        prayingCount: prayCount[post.id] || 0,
        iPray: iPray.has(post.id),
        event: post.event_id ? events[post.event_id] || null : null,
        post_likes: undefined,
        post_comments: undefined,
      };
      // A prayer request posted without a name: only the admins (and the
      // writer) see who it is. Everyone else gets no name, picture or id.
      if (post.is_anonymous && !mine && !viewer?.isAdmin) {
        Object.assign(out, { author_id: null, author_name: 'A church member', author_picture: null, author_label: '' });
      }
      return out;
    });

    return safeJSON({ success: true, data: enriched }, 200, FEED_CACHE_HEADERS);
  } catch (error) {
    console.error('[community GET] CRITICAL:', safeMsg(error));
    return safeJSON({ success: false, message: 'Internal server error' }, 500);
  }
}

// POST - Create post (supports multipart with images or JSON)
export async function POST(request) {
  try {
    let contentType = '';
    try { contentType = request.headers.get('content-type') || ''; } catch { contentType = ''; }

    if (contentType.includes('multipart/form-data')) {
      let formData;
      try { formData = await request.formData(); } catch (e) {
        return safeJSON({ success: false, message: 'Failed to parse form data' }, 400);
      }

      // The name is the account's own, not whatever the browser sent.
      const viewer = await viewerOf(formData.get('authorId'));
      if (!viewer) return safeJSON({ success: false, message: 'Please sign in again.' }, 401);
      const hf = hubFields((k) => formData.get(k), viewer);
      if (hf.error) return safeJSON({ success: false, message: hf.error }, 400);
      const content = formData.get('content') || '';
      const files = formData.getAll('images');

      if (!content && !hf.fields.verse_text && (!files || files.length === 0)) {
        return safeJSON({ success: false, message: 'Content or images required' }, 400);
      }

      // Create the post first
      let post;
      try {
        const { post_type: type, ...rest } = hf.fields;
        const extra = type === 'post' ? rest : hf.fields;
        const made = await insertPost({ author_id: viewer.id, author_name: viewer.name, content: content || '' }, extra);
        if (made.error) return safeJSON({ success: false, message: made.error }, made.status);
        post = made.post;
        await reportFlag(post.id, viewer.id, hf.flag);
      } catch (e) { return safeJSON({ success: false, message: 'Failed to create post' }, 500); }

      // Upload images to Cloudinary and save references
      const uploadedImages = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (!file || !file.size) continue;
        try {
          const arrayBuffer = await file.arrayBuffer();
          const fileName = `community_${post.id}_${Date.now()}_${i}_${(file.name || 'photo').replace(/[^a-zA-Z0-9._-]/g, '_')}`;
          const mimeType = file.type || 'image/jpeg';
          const cloudinary = await uploadBufferToCloudinary(arrayBuffer, {
            fileName,
            mimeType,
            folder: 'JSCI-System/community',
            resourceType: 'image',
          });

          const { data: imgData, error: imgError } = await supabase.from('community_post_images').insert({
            post_id: post.id,
            google_drive_file_id: cloudinary.publicId,
            file_name: file.name || 'photo',
            mime_type: mimeType,
            file_size_bytes: file.size,
            display_order: i,
          }).select().single();

          if (!imgError && imgData) uploadedImages.push(withDeliveryUrl(imgData));
        } catch (uploadErr) {
          console.error('[community POST] Image upload error:', safeMsg(uploadErr));
        }
      }

      return safeJSON({ success: true, data: { ...post, images: uploadedImages }, message: 'Post created' });
    }

    // JSON body (text-only post)
    let body;
    try { body = await request.json(); } catch {
      return safeJSON({ success: false, message: 'Invalid JSON body' }, 400);
    }

    const { authorId, content } = body || {};
    const viewer = await viewerOf(authorId);
    if (!viewer) return safeJSON({ success: false, message: 'Please sign in again.' }, 401);
    const hf = hubFields((k) => body?.[k], viewer);
    if (hf.error) return safeJSON({ success: false, message: hf.error }, 400);
    if (!content && !hf.fields.verse_text) {
      return safeJSON({ success: false, message: 'Content required' }, 400);
    }

    try {
      const { post_type: type, ...rest } = hf.fields;
      const extra = type === 'post' ? rest : hf.fields;
      const made = await insertPost({ author_id: viewer.id, author_name: viewer.name, content: content || '' }, extra);
      if (made.error) return safeJSON({ success: false, message: made.error }, made.status);
      await reportFlag(made.post.id, viewer.id, hf.flag);
      return safeJSON({ success: true, data: { ...made.post, images: [] }, message: 'Post created' });
    } catch (e) { return safeJSON({ success: false, message: 'Failed to create post' }, 500); }
  } catch (error) {
    console.error('[community POST] CRITICAL:', safeMsg(error));
    return safeJSON({ success: false, message: 'Internal server error' }, 500);
  }
}

// Is `userId` this post's author? null when they are, else the response to send.
async function authorCheck(id, userId) {
  if (!userId) return safeJSON({ success: false, message: 'Please sign in again.' }, 401);
  const { data: post } = await supabase.from('community_posts').select('author_id').eq('id', id).maybeSingle();
  if (!post) return safeJSON({ success: false, message: 'Post not found' }, 404);
  if (post.author_id !== String(userId)) return safeJSON({ success: false, message: 'You can only change your own posts' }, 403);
  return null;
}

// PUT - Update post / Pin post / Add or remove images
export async function PUT(request) {
  try {
    let contentType = '';
    try { contentType = request.headers.get('content-type') || ''; } catch { contentType = ''; }

    if (contentType.includes('multipart/form-data')) {
      let formData;
      try { formData = await request.formData(); } catch {
        return safeJSON({ success: false, message: 'Failed to parse form data' }, 400);
      }

      const id = formData.get('id');
      const content = formData.get('content');
      let removeImageIds = [];
      try { removeImageIds = JSON.parse(formData.get('removeImageIds') || '[]'); } catch { removeImageIds = []; }
      const files = formData.getAll('newImages');

      if (!id) return safeJSON({ success: false, message: 'ID required' }, 400);
      const owner = await authorCheck(id, formData.get('userId'));
      if (owner) return owner;
      // Only this post's own photos can be removed.
      if (removeImageIds.length) {
        const { data: own } = await supabase.from('community_post_images').select('id').eq('post_id', id).in('id', removeImageIds);
        removeImageIds = (own || []).map((r) => r.id);
      }

      // Update post content
      if (content !== null && content !== undefined) {
        try {
          const { error } = await supabase.from('community_posts').update({ content }).eq('id', id);
          if (error) console.error('[community PUT] update content error:', error.message);
        } catch (e) { console.error('[community PUT] update content crash:', safeMsg(e)); }
      }

      // Remove images
      for (const imgId of removeImageIds) {
        try {
          const { data: img } = await supabase.from('community_post_images')
            .select('google_drive_file_id').eq('id', imgId).single();
          if (img?.google_drive_file_id) {
            try { await deleteFromCloudinary(img.google_drive_file_id, 'image'); } catch (e) { console.warn('[community PUT] Cloudinary delete warning:', safeMsg(e)); }
          }
          await supabase.from('community_post_images').delete().eq('id', imgId);
        } catch (e) { console.warn('[community PUT] image remove error:', safeMsg(e)); }
      }

      // Upload new images
      let nextOrder = 0;
      try {
        const { data: existingImages } = await supabase.from('community_post_images')
          .select('display_order').eq('post_id', id).order('display_order', { ascending: false }).limit(1);
        nextOrder = (existingImages?.[0]?.display_order ?? -1) + 1;
      } catch { /* use 0 */ }

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (!file || !file.size) continue;
        try {
          const arrayBuffer = await file.arrayBuffer();
          const fileName = `community_${id}_${Date.now()}_${i}_${(file.name || 'photo').replace(/[^a-zA-Z0-9._-]/g, '_')}`;
          const mimeType = file.type || 'image/jpeg';
          const cloudinary = await uploadBufferToCloudinary(arrayBuffer, {
            fileName,
            mimeType,
            folder: 'JSCI-System/community',
            resourceType: 'image',
          });
          await supabase.from('community_post_images').insert({
            post_id: id,
            google_drive_file_id: cloudinary.publicId,
            file_name: file.name || 'photo', mime_type: mimeType,
            file_size_bytes: file.size, display_order: nextOrder++,
          });
        } catch (e) { console.error('[community PUT] image upload error:', safeMsg(e)); }
      }

      try {
        const { data: updatedPost } = await supabase.from('community_posts').select('*').eq('id', id).single();
        return safeJSON({ success: true, data: updatedPost });
      } catch { return safeJSON({ success: true, data: { id } }); }
    }

    // JSON body (text update, pin, etc.)
    let body;
    try { body = await request.json(); } catch {
      return safeJSON({ success: false, message: 'Invalid JSON body' }, 400);
    }

    const { id, ...updates } = body || {};
    if (!id) return safeJSON({ success: false, message: 'ID required' }, 400);

    // Pinning is for the pastors (and the Super Admin); the words and taking a
    // post down are for its author.
    if (updates.isPinned !== undefined) {
      const who = await requireRole(updates.userId, ['Pastor']);
      if (who.error) return safeJSON({ success: false, message: who.error }, who.status);
    }
    if (updates.content !== undefined || updates.isActive !== undefined) {
      const owner = await authorCheck(id, updates.userId);
      if (owner) return owner;
    }

    const updateData = {};
    if (updates.content !== undefined) updateData.content = updates.content;
    if (updates.isPinned !== undefined) updateData.is_pinned = updates.isPinned;
    if (updates.isActive !== undefined) updateData.is_active = updates.isActive;

    try {
      const { data, error } = await supabase.from('community_posts').update(updateData).eq('id', id).select().single();
      if (error) { console.error('[community PUT] update error:', error.message); return safeJSON({ success: false, message: 'Failed to update post' }, 500); }
      return safeJSON({ success: true, data });
    } catch (e) { return safeJSON({ success: false, message: 'Failed to update post' }, 500); }
  } catch (error) {
    console.error('[community PUT] CRITICAL:', safeMsg(error));
    return safeJSON({ success: false, message: 'Internal server error' }, 500);
  }
}

// DELETE - only the post author can delete their own post
export async function DELETE(request) {
  try {
    let id, userId;
    try {
      const { searchParams } = new URL(request.url);
      id = searchParams.get('id');
      userId = searchParams.get('userId');
    } catch { return safeJSON({ success: false, message: 'Invalid request URL' }, 400); }

    if (!id || !userId) return safeJSON({ success: false, message: 'Post ID and User ID required' }, 400);

    // Verify ownership
    let post;
    try {
      const { data } = await supabase.from('community_posts').select('author_id').eq('id', id).single();
      post = data;
    } catch { return safeJSON({ success: false, message: 'Post not found' }, 404); }

    if (!post) return safeJSON({ success: false, message: 'Post not found' }, 404);
    if (post.author_id !== userId) return safeJSON({ success: false, message: 'You can only delete your own posts' }, 403);

    // Delete images from Cloudinary (best-effort)
    try {
      const { data: images } = await supabase.from('community_post_images')
        .select('google_drive_file_id').eq('post_id', id);
      if (images) {
        for (const img of images) {
          if (img?.google_drive_file_id) {
            try { await deleteFromCloudinary(img.google_drive_file_id, 'image'); } catch (e) { console.warn('[community DELETE] Cloudinary cleanup:', safeMsg(e)); }
          }
        }
      }
    } catch { /* non-fatal */ }

    // Soft-delete post
    try {
      const { error } = await supabase.from('community_posts').update({ is_active: false }).eq('id', id);
      if (error) { console.error('[community DELETE] soft-delete error:', error.message); return safeJSON({ success: false, message: 'Failed to delete post' }, 500); }
    } catch (e) { return safeJSON({ success: false, message: 'Failed to delete post' }, 500); }

    return safeJSON({ success: true, message: 'Post deleted' });
  } catch (error) {
    console.error('[community DELETE] CRITICAL:', safeMsg(error));
    return safeJSON({ success: false, message: 'Internal server error' }, 500);
  }
}
