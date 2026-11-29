import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { checkWords, CHAT_LIMITS, REACTIONS } from '@/lib/chat';
import { chatActor, isSuperAdmin, isPastor, isOnline, positionOf, isMissingColumn, fullName } from '@/lib/chatServer';
import { ministriesOf } from '@/lib/userRoles';

// Caps on how much history a single request may pull. The conversation list only
// needs recent activity to derive previews/unread counts, and a chat thread renders
// the tail — unbounded selects here were the main source of Supabase egress.
const CONVERSATION_SCAN_LIMIT = 300;
const THREAD_MESSAGE_LIMIT = 100;
const UNKIND = { success: false, code: 'UNKIND', message: 'That message has words that could hurt someone. Please say it another way.' };
const TZ = 'Asia/Manila';
const monthDay = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, month: '2-digit', day: '2-digit' }).format(d);

// The preview line for a message in the list.
function previewOf(row) {
  if (row.is_unsent) return 'Message unsent';
  if (row.kind === 'hub') return 'Shared a Community Hub post';
  if (row.kind === 'verse') return `Shared ${row.meta?.ref || 'a verse'}`;
  return row.content;
}

// A shared card, cleaned: only the fields the chat shows.
function cleanCard(kind, meta) {
  const s = (v, n) => String(v ?? '').slice(0, n);
  if (kind === 'hub') return { postId: s(meta?.postId, 64), authorId: s(meta?.authorId, 64), author: s(meta?.author, 120), text: s(meta?.text, 600), reactions: Number(meta?.reactions) || 0, comments: Number(meta?.comments) || 0 };
  if (kind === 'verse') return { ref: s(meta?.ref, 80), text: s(meta?.text, 800) };
  return null;
}
const cardText = (kind, meta) => (kind === 'hub' ? `Shared a Community Hub post by ${meta.author}` : kind === 'verse' ? `${meta.ref}: ${meta.text}` : '');

// GET - Fetch messages for a user
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get('userId');
    const mode = searchParams.get('mode') || '';
    const type = searchParams.get('type') || 'inbox'; // inbox, sent, broadcast

    if (!userId) return NextResponse.json({ success: false, message: 'User ID required' }, { status: 400 });

    if (mode === 'users') {
      const me = await chatActor(userId);
      if (me.error) return NextResponse.json({ success: false, message: me.error }, { status: me.status });
      const viewerIsSA = isSuperAdmin(me.user);

      let { data: users, error: usersError } = await supabase
        .from('users')
        .select('id, firstname, lastname, role, additional_roles, ministry, sub_role, birthdate, profile_picture, chat_is_online, chat_last_seen, status, is_active')
        .neq('id', userId)
        .eq('status', 'Verified')
        .order('firstname', { ascending: true });
      if (usersError) {
        return NextResponse.json({ success: false, message: 'Chat presence columns are missing. Run the SQL migration first.', details: usersError.message }, { status: 500 });
      }

      let { data: messageRows, error: messageRowsError } = await supabase
        .from('messages')
        .select('sender_id, receiver_id, content, created_at, is_read, is_unsent, kind, meta')
        .or(`sender_id.eq.${userId},receiver_id.eq.${userId}`)
        .eq('is_broadcast', false)
        .order('created_at', { ascending: false })
        .limit(CONVERSATION_SCAN_LIMIT);
      if (messageRowsError && isMissingColumn(messageRowsError)) {
        const fallback = await supabase
          .from('messages')
          .select('sender_id, receiver_id, content, created_at, is_read')
          .or(`sender_id.eq.${userId},receiver_id.eq.${userId}`)
          .eq('is_broadcast', false)
          .order('created_at', { ascending: false })
          .limit(CONVERSATION_SCAN_LIMIT);
        messageRows = fallback.data;
        messageRowsError = fallback.error;
      }
      if (messageRowsError) throw messageRowsError;

      const convMap = new Map();
      for (const row of (messageRows || [])) {
        const peerId = row.sender_id === userId ? row.receiver_id : row.sender_id;
        if (!peerId) continue;
        if (!convMap.has(peerId)) convMap.set(peerId, { unread_count: 0, last_message: previewOf(row), last_mine: row.sender_id === userId, last_message_at: row.created_at, they_wrote: false });
        const entry = convMap.get(peerId);
        if (row.receiver_id === userId && !row.is_read) entry.unread_count += 1;
        if (row.sender_id === peerId) entry.they_wrote = true;
      }

      const now = Date.now();
      const today = monthDay(new Date());
      const hydrated = (users || [])
        .filter((u) => u.is_active !== false)
        // Super Admins are not in anyone's list (members use Report to Super
        // Admin instead) - unless a Super Admin wrote to them first.
        .filter((u) => viewerIsSA || !isSuperAdmin(u) || convMap.get(u.id)?.they_wrote)
        .map((u) => {
          const meta = convMap.get(u.id) || {};
          const { birthdate, additional_roles: _ar, is_active: _ia, ...rest } = u;
          return {
            ...rest,
            is_online: isOnline(u, now),
            is_super_admin: isSuperAdmin(u),
            is_pastor: isPastor(u),
            ministries: ministriesOf(u.ministry, u.sub_role),
            position: positionOf(u),
            birthday_today: Boolean(birthdate) && String(birthdate).slice(5, 10) === today,
            unread_count: meta.unread_count || 0,
            last_message: meta.last_message || '',
            last_mine: Boolean(meta.last_mine),
            last_message_at: meta.last_message_at || null,
          };
        });

      hydrated.sort((a, b) => {
        if (a.last_message_at && b.last_message_at) return new Date(b.last_message_at) - new Date(a.last_message_at);
        if (a.last_message_at) return -1;
        if (b.last_message_at) return 1;
        if (a.is_online !== b.is_online) return a.is_online ? -1 : 1;
        return `${a.firstname} ${a.lastname}`.localeCompare(`${b.firstname} ${b.lastname}`);
      });

      return NextResponse.json({ success: true, data: hydrated });
    }

    if (mode === 'thread') {
      const withUserId = searchParams.get('withUserId');
      if (!withUserId) return NextResponse.json({ success: false, message: 'withUserId required' }, { status: 400 });

      // Fetch the most recent slice (newest-first + limit), then flip back to
      // chronological order for rendering. Selecting descending is what makes the
      // limit meaningful — ascending + limit would return the oldest messages.
      const { data, error } = await supabase
        .from('messages')
        .select('*')
        .or(`and(sender_id.eq.${userId},receiver_id.eq.${withUserId}),and(sender_id.eq.${withUserId},receiver_id.eq.${userId})`)
        .eq('is_broadcast', false)
        .order('created_at', { ascending: false })
        .limit(THREAD_MESSAGE_LIMIT);

      if (error) throw error;

      const thread = (data || []).slice().reverse();

      // This endpoint is polled, so only spend a write when something is actually
      // unread. Previously every poll issued an UPDATE even on an idle conversation.
      const hasUnread = thread.some((m) => m.sender_id === withUserId && m.receiver_id === userId && !m.is_read);
      if (hasUnread) {
        await supabase
          .from('messages')
          .update({ is_read: true })
          .eq('sender_id', withUserId)
          .eq('receiver_id', userId)
          .eq('is_read', false);
      }

      return NextResponse.json({ success: true, data: thread });
    }

    let query;
    if (type === 'sent') {
      query = supabase.from('messages').select('*, users!messages_receiver_id_fkey(firstname, lastname)')
        .eq('sender_id', userId).eq('is_broadcast', false).order('created_at', { ascending: false });
    } else if (type === 'broadcast') {
      query = supabase.from('messages').select('*, users!messages_sender_id_fkey(firstname, lastname, profile_picture)')
        .eq('is_broadcast', true).order('created_at', { ascending: false }).limit(60);
    } else {
      query = supabase.from('messages').select('*, users!messages_sender_id_fkey(firstname, lastname, profile_picture)')
        .or(`receiver_id.eq.${userId},and(is_broadcast.eq.true)`)
        .order('created_at', { ascending: false });
    }

    const { data, error } = await query;
    if (error) throw error;

    return NextResponse.json({ success: true, data });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

// POST - Send message
export async function POST(request) {
  try {
    const { senderId, receiverId, subject, content, isBroadcast, broadcastTarget, kind: rawKind, meta: rawMeta, replyTo } = await request.json();
    const kind = ['hub', 'verse'].includes(rawKind) ? rawKind : 'text';
    const meta = cleanCard(kind, rawMeta);
    const text = kind === 'text' ? String(content || '').trim().slice(0, CHAT_LIMITS.text) : cardText(kind, meta);
    if (!senderId || !text) {
      return NextResponse.json({ success: false, message: 'Sender and content required' }, { status: 400 });
    }
    const me = await chatActor(senderId);
    if (me.error) return NextResponse.json({ success: false, message: me.error }, { status: me.status });
    // The same check Joy runs while typing: unkind words are not sent.
    if (kind === 'text' && checkWords(text) === 'abusive') return NextResponse.json(UNKIND, { status: 422 });

    if (isBroadcast) {
      if (checkWords(subject) === 'abusive') return NextResponse.json(UNKIND, { status: 422 });
      const { data, error } = await supabase.from('messages').insert({
        sender_id: senderId, receiver_id: senderId, subject: String(subject || '').slice(0, 200), content: text,
        is_broadcast: true, broadcast_target: broadcastTarget || 'all',
      }).select().single();
      if (error) throw error;
      return NextResponse.json({ success: true, data, message: 'Broadcast sent' });
    }

    if (!receiverId) {
      return NextResponse.json({ success: false, message: 'Receiver required for direct messages' }, { status: 400 });
    }

    // A Super Admin is reached through Report to Super Admin; a member can
    // only reply in a chat the Super Admin started.
    if (!isSuperAdmin(me.user)) {
      const { data: to } = await supabase.from('users').select('id, role, additional_roles').eq('id', receiverId).maybeSingle();
      if (to && isSuperAdmin(to)) {
        const { count } = await supabase.from('messages').select('id', { count: 'exact', head: true }).eq('sender_id', receiverId).eq('receiver_id', senderId);
        if (!count) return NextResponse.json({ success: false, message: 'Please use Report to Super Admin to reach the Super Admin.' }, { status: 403 });
      }
    }

    const row = { sender_id: senderId, receiver_id: receiverId, subject: subject || null, content: text, is_broadcast: false };
    let { data, error } = await supabase.from('messages').insert({ ...row, kind, meta, reply_to: replyTo || null }).select().single();
    // Before chat_redesign.sql: plain text only.
    if (error && isMissingColumn(error)) ({ data, error } = await supabase.from('messages').insert(row).select().single());
    if (error) throw error;
    return NextResponse.json({ success: true, data, message: 'Message sent', from: fullName(me.user) });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

// PUT - Mark as read, edit a message, or react to one
export async function PUT(request) {
  try {
    const { id, userId, withUserId, messageId, content, senderId, reactMessageId, emoji } = await request.json();

    // React (or take the reaction back). Only the two people in the chat.
    if (reactMessageId) {
      if (!userId || !REACTIONS.includes(emoji)) return NextResponse.json({ success: false, message: 'Pick a reaction.' }, { status: 400 });
      const { data: msg, error: fetchErr } = await supabase.from('messages').select('id, sender_id, receiver_id, reactions').eq('id', reactMessageId).maybeSingle();
      if (fetchErr && isMissingColumn(fetchErr)) return NextResponse.json({ success: false, code: 'NEEDS_MIGRATION', message: 'Reactions need the chat update in the database first.' }, { status: 503 });
      if (fetchErr || !msg) return NextResponse.json({ success: false, message: 'Message not found' }, { status: 404 });
      if (msg.sender_id !== userId && msg.receiver_id !== userId) return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
      const reactions = { ...(msg.reactions || {}) };
      const who = new Set(reactions[emoji] || []);
      if (who.has(userId)) who.delete(userId); else who.add(userId);
      reactions[emoji] = [...who];
      if (!reactions[emoji].length) delete reactions[emoji];
      const { error } = await supabase.from('messages').update({ reactions }).eq('id', reactMessageId);
      if (error) throw error;
      return NextResponse.json({ success: true, data: { reactions } });
    }

    // CASE 1: Edit message
    if (messageId && content && senderId) {
      const text = String(content).trim().slice(0, CHAT_LIMITS.text);
      if (checkWords(text) === 'abusive') return NextResponse.json(UNKIND, { status: 422 });
      const { data: msg, error: fetchErr } = await supabase
        .from('messages')
        .select('id, sender_id')
        .eq('id', messageId)
        .single();

      if (fetchErr || !msg) return NextResponse.json({ success: false, message: 'Message not found' }, { status: 404 });
      if (msg.sender_id !== senderId) return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });

      const { error } = await supabase
        .from('messages')
        .update({ content: text, is_edited: true })
        .eq('id', messageId);

      if (error) throw error;
      return NextResponse.json({ success: true, message: 'Message updated' });
    }

    // CASE 2: Mark as read
    if (!id && !(userId && withUserId)) {
      return NextResponse.json({ success: false, message: 'Message ID or user pair required' }, { status: 400 });
    }

    let query = supabase.from('messages').update({ is_read: true });
    if (id) query = query.eq('id', id);
    else query = query.eq('receiver_id', userId).eq('sender_id', withUserId).eq('is_read', false);

    const { error } = await query;
    if (error) throw error;

    return NextResponse.json({ success: true, message: 'Marked as read' });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

// PATCH - Update chat presence (online/offline + last seen)
export async function PATCH(request) {
  try {
    const { userId, isOnline: online = true } = await request.json();
    if (!userId) return NextResponse.json({ success: false, message: 'User ID required' }, { status: 400 });

    const { error } = await supabase
      .from('users')
      .update({
        chat_is_online: Boolean(online),
        chat_last_seen: new Date().toISOString(),
      })
      .eq('id', userId);

    if (error) throw error;
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

// DELETE - Unsend a message (soft delete)
export async function DELETE(request) {
  try {
    const { searchParams } = new URL(request.url);
    const messageId = searchParams.get('messageId');
    const senderId = searchParams.get('senderId');

    if (!messageId || !senderId) {
      return NextResponse.json({ success: false, message: 'Message ID and Sender ID required' }, { status: 400 });
    }

    // Only the sender can unsend their own message
    const { data: msg, error: fetchErr } = await supabase
      .from('messages')
      .select('id, sender_id')
      .eq('id', messageId)
      .single();

    if (fetchErr || !msg) {
      return NextResponse.json({ success: false, message: 'Message not found' }, { status: 404 });
    }

    if (msg.sender_id !== senderId) {
      return NextResponse.json({ success: false, message: 'You can only unsend your own messages' }, { status: 403 });
    }

    let { error } = await supabase
      .from('messages')
      .update({ is_unsent: true, content: '', meta: null, reactions: {} })
      .eq('id', messageId);
    if (error && isMissingColumn(error)) ({ error } = await supabase.from('messages').update({ is_unsent: true, content: '' }).eq('id', messageId));

    if (error) throw error;
    return NextResponse.json({ success: true, message: 'Message unsent' });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
