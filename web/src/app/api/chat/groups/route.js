// Ministry group chats. One group per ministry (everyone who serves in it) and
// one for the pastors. Admins and Super Admins can open every group.
//
//   GET  ?actorId=                 the groups this account can open, with the last message and unread count
//   GET  ?actorId=&group=KEY       a group: its messages, members, and marks it read
//   POST { actorId, group, content | kind+meta, replyTo }   send (polls: kind 'poll', meta { q, opts })
//   PATCH { actorId, id, action }  react | vote | pin | unpin | edit | unsend

import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { checkWords, CHAT_LIMITS, REACTIONS, groupLook } from '@/lib/chat';
import {
  chatActor, allMembers, ministryNames, groupsFor, membersOf, canUseGroup, leadsGroup, positionOf,
  isOnline, fullName, isMissingTable, NEEDS_MIGRATION,
} from '@/lib/chatServer';

const PAGE = 100;
const bad = (message, status = 400, extra = {}) => NextResponse.json({ success: false, message, ...extra }, { status });
const needsMigration = () => bad(NEEDS_MIGRATION, 503, { code: 'NEEDS_MIGRATION' });

function previewOf(m, names) {
  const who = names[m.sender_id] ? `${names[m.sender_id]}: ` : '';
  if (m.is_unsent) return `${who}Message unsent`;
  if (m.kind === 'poll') return `${who}Poll: ${m.meta?.q || ''}`;
  if (m.kind === 'hub') return `${who}Shared a Community Hub post`;
  if (m.kind === 'verse') return `${who}Shared ${m.meta?.ref || 'a verse'}`;
  return `${who}${m.content}`;
}
// A poll is sent to everyone with the totals, and which option this person picked.
function shapeMessage(m, actorId) {
  const out = { ...m, reactions: m.reactions || {} };
  if (m.kind === 'poll' && m.meta) {
    const votes = m.meta.votes || {};
    const counts = (m.meta.opts || []).map((_, i) => Object.values(votes).filter((v) => v === i).length);
    out.meta = { q: m.meta.q, opts: m.meta.opts, counts, mine: votes[actorId] ?? null };
  }
  return out;
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const me = await chatActor(searchParams.get('actorId'));
  if (me.error) return bad(me.error, me.status);
  const key = searchParams.get('group');
  try {
    const [names, users] = await Promise.all([ministryNames(), allMembers()]);
    const keys = groupsFor(me.user, names);
    const now = Date.now();

    if (!key) {
      if (!keys.length) return NextResponse.json({ success: true, data: [] });
      const [{ data: rows, error }, { data: reads, error: rErr }] = await Promise.all([
        supabaseAdmin.from('chat_group_messages').select('id, group_key, sender_id, content, kind, meta, is_unsent, created_at').in('group_key', keys).order('created_at', { ascending: false }).limit(600),
        supabaseAdmin.from('chat_group_reads').select('group_key, last_read_at').eq('user_id', me.user.id),
      ]);
      if (error || rErr) { if (isMissingTable(error || rErr)) return needsMigration(); throw error || rErr; }
      const readAt = Object.fromEntries((reads || []).map((r) => [r.group_key, Date.parse(r.last_read_at)]));
      const firstNames = Object.fromEntries(users.map((u) => [u.id, u.id === me.user.id ? 'You' : u.firstname]));
      const data = keys.map((k) => {
        const members = membersOf(k, users);
        const mine = (rows || []).filter((r) => r.group_key === k);
        const last = mine[0];
        return {
          key: k,
          name: groupLook(k).label,
          members: members.length,
          online: members.filter((u) => isOnline(u, now)).length,
          last_message: last ? previewOf(last, firstNames) : '',
          last_message_at: last?.created_at || null,
          unread_count: mine.filter((r) => r.sender_id !== me.user.id && Date.parse(r.created_at) > (readAt[k] || 0)).length,
        };
      });
      data.sort((a, b) => (b.last_message_at || '').localeCompare(a.last_message_at || '') || a.name.localeCompare(b.name));
      return NextResponse.json({ success: true, data });
    }

    if (!keys.includes(key)) return bad('You are not in this group.', 403);
    const { data: rows, error } = await supabaseAdmin.from('chat_group_messages').select('*').eq('group_key', key).order('created_at', { ascending: false }).limit(PAGE);
    if (error) { if (isMissingTable(error)) return needsMigration(); throw error; }
    // Read now.
    await supabaseAdmin.from('chat_group_reads').upsert({ user_id: me.user.id, group_key: key, last_read_at: new Date().toISOString() });
    const members = membersOf(key, users).map((u) => ({
      id: u.id, firstname: u.firstname, lastname: u.lastname, profile_picture: u.profile_picture,
      position: positionOf(u), is_lead: leadsGroup(u, key), is_online: isOnline(u, now),
    }));
    // Senders who are not members any more still get a name on their messages.
    const known = new Set(members.map((m) => m.id));
    const others = users.filter((u) => !known.has(u.id) && (rows || []).some((r) => r.sender_id === u.id))
      .map((u) => ({ id: u.id, firstname: u.firstname, lastname: u.lastname, profile_picture: u.profile_picture, position: positionOf(u), is_lead: false, is_online: false, former: true }));
    return NextResponse.json({
      success: true,
      data: {
        key, name: groupLook(key).label,
        can_lead: leadsGroup(me.user, key),
        members: [...members, ...others],
        messages: (rows || []).slice().reverse().map((m) => shapeMessage(m, me.user.id)),
      },
    });
  } catch (e) {
    return bad(e.message || 'The group could not be loaded.', 500);
  }
}

export async function POST(request) {
  const body = await request.json().catch(() => null);
  const me = await chatActor(body?.actorId);
  if (me.error) return bad(me.error, me.status);
  const key = String(body?.group || '');
  const names = await ministryNames();
  if (!canUseGroup(me.user, key, names)) return bad('You are not in this group.', 403);

  const kind = ['hub', 'verse', 'poll'].includes(body?.kind) ? body.kind : 'text';
  const s = (v, n) => String(v ?? '').trim().slice(0, n);
  let content = '';
  let meta = null;
  if (kind === 'text') {
    content = s(body?.content, CHAT_LIMITS.text);
    if (!content) return bad('Write a message first.');
    if (checkWords(content) === 'abusive') return bad('That message has words that could hurt someone. Please say it another way.', 422, { code: 'UNKIND' });
  } else if (kind === 'poll') {
    const q = s(body?.meta?.q, CHAT_LIMITS.pollQuestion);
    const opts = (Array.isArray(body?.meta?.opts) ? body.meta.opts : []).map((o) => s(o, CHAT_LIMITS.pollOption)).filter(Boolean).slice(0, CHAT_LIMITS.pollOptions);
    if (!q || opts.length < 2) return bad('A poll needs a question and at least two choices.');
    if ([q, ...opts].some((t) => checkWords(t) === 'abusive')) return bad('That poll has words that could hurt someone.', 422, { code: 'UNKIND' });
    meta = { q, opts, votes: {} };
    content = `Poll: ${q}`;
  } else if (kind === 'hub') {
    const m = body?.meta || {};
    meta = { postId: s(m.postId, 64), authorId: s(m.authorId, 64), author: s(m.author, 120), text: s(m.text, 600), reactions: Number(m.reactions) || 0, comments: Number(m.comments) || 0 };
    content = `Shared a Community Hub post by ${meta.author}`;
  } else {
    meta = { ref: s(body?.meta?.ref, 80), text: s(body?.meta?.text, 800) };
    if (!meta.ref) return bad('Pick a verse.');
    content = `${meta.ref}: ${meta.text}`;
  }

  const { data, error } = await supabaseAdmin.from('chat_group_messages')
    .insert({ group_key: key, sender_id: me.user.id, content, kind, meta, reply_to: body?.replyTo || null })
    .select('*').single();
  if (error) { if (isMissingTable(error)) return needsMigration(); return bad(error.message, 500); }
  await supabaseAdmin.from('chat_group_reads').upsert({ user_id: me.user.id, group_key: key, last_read_at: new Date().toISOString() });
  return NextResponse.json({ success: true, data: shapeMessage(data, me.user.id), from: fullName(me.user) });
}

export async function PATCH(request) {
  const body = await request.json().catch(() => null);
  const me = await chatActor(body?.actorId);
  if (me.error) return bad(me.error, me.status);
  const { data: msg, error } = await supabaseAdmin.from('chat_group_messages').select('*').eq('id', String(body?.id || '')).maybeSingle();
  if (error) { if (isMissingTable(error)) return needsMigration(); return bad(error.message, 500); }
  if (!msg) return bad('That message is gone.', 404);
  const names = await ministryNames();
  if (!canUseGroup(me.user, msg.group_key, names)) return bad('You are not in this group.', 403);

  const uid = me.user.id;
  let patch = null;
  switch (body?.action) {
    case 'react': {
      if (!REACTIONS.includes(body?.emoji)) return bad('Pick a reaction.');
      const reactions = { ...(msg.reactions || {}) };
      const who = new Set(reactions[body.emoji] || []);
      if (who.has(uid)) who.delete(uid); else who.add(uid);
      reactions[body.emoji] = [...who];
      if (!reactions[body.emoji].length) delete reactions[body.emoji];
      patch = { reactions };
      break;
    }
    case 'vote': {
      if (msg.kind !== 'poll') return bad('That is not a poll.');
      const i = Number(body?.option);
      const votes = { ...(msg.meta?.votes || {}) };
      if (votes[uid] === i) delete votes[uid];
      else if (Number.isInteger(i) && i >= 0 && i < (msg.meta?.opts || []).length) votes[uid] = i;
      else return bad('Pick a choice.');
      patch = { meta: { ...msg.meta, votes } };
      break;
    }
    case 'pin':
    case 'unpin':
      if (!leadsGroup(me.user, msg.group_key)) return bad('Only the group’s leaders can pin messages.', 403);
      if (body.action === 'pin') await supabaseAdmin.from('chat_group_messages').update({ is_pinned: false }).eq('group_key', msg.group_key).eq('is_pinned', true);
      patch = { is_pinned: body.action === 'pin' };
      break;
    case 'edit': {
      if (msg.sender_id !== uid) return bad('You can only edit your own messages.', 403);
      const text = String(body?.content || '').trim().slice(0, CHAT_LIMITS.text);
      if (!text || msg.kind !== 'text') return bad('Nothing to save.');
      if (checkWords(text) === 'abusive') return bad('That message has words that could hurt someone. Please say it another way.', 422, { code: 'UNKIND' });
      patch = { content: text, is_edited: true };
      break;
    }
    case 'unsend':
      if (msg.sender_id !== uid) return bad('You can only unsend your own messages.', 403);
      patch = { is_unsent: true, content: '', meta: null, reactions: {}, is_pinned: false };
      break;
    default:
      return bad('Unknown action.');
  }
  const { data, error: uErr } = await supabaseAdmin.from('chat_group_messages').update(patch).eq('id', msg.id).select('*').single();
  if (uErr) return bad(uErr.message, 500);
  return NextResponse.json({ success: true, data: shapeMessage(data, uid) });
}
