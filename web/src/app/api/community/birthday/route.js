import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { checkWords } from '@/lib/chat';
import { celebratesOn, manilaDay } from '@/lib/hub';
import { isMissing, viewerOf } from '@/lib/hubServer';

export const dynamic = 'force-dynamic';

// ============================================================
// /api/community/birthday - the hub's "Celebrating today" card
//   GET  ?celebrantId=&userId=     today's wishes for one celebrant: all of
//                                  them for the celebrant, the public ones
//                                  for everyone else
//   POST { action: 'react', celebrantId, userId, reactionType }
//        Love / Fire / Praise, toggled like a post's
//   POST { action: 'wish', celebrantId, userId, message, emoji }
//        a wish, saved with the Birthday Greetings (birthday_greetings), so
//        it reaches the celebrant's inbox and stays there after today
// ============================================================

const reply = (body, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const TYPES = ['heart', 'fire', 'praise'];
const startOfManilaDay = (day) => `${day}T00:00:00+08:00`;

async function celebrantToday(celebrantId) {
  const { data: c } = await supabase
    .from('users')
    .select('id, firstname, lastname, birthdate, is_active')
    .eq('id', String(celebrantId || ''))
    .maybeSingle();
  if (!c || c.is_active === false || !celebratesOn(c.birthdate, manilaDay())) return null;
  return { ...c, name: [c.firstname, c.lastname].filter(Boolean).join(' ') };
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const viewer = await viewerOf(searchParams.get('userId'));
    if (!viewer) return reply({ success: false, message: 'Please sign in again.' }, 401);
    const celebrantId = searchParams.get('celebrantId');
    const own = celebrantId === viewer.id;
    let q = supabase
      .from('birthday_greetings')
      .select('id, sender_user_id, sender_name, sender_picture, message, emoji, created_at, is_read')
      .eq('celebrant_user_id', celebrantId)
      .gte('created_at', startOfManilaDay(manilaDay()))
      .order('created_at', { ascending: false })
      .limit(200);
    if (!own) q = q.eq('is_public', true);
    let { data, error } = await q;
    if (error && isMissing(error)) data = own ? (await supabase.from('birthday_greetings').select('id, sender_user_id, sender_name, sender_picture, message, emoji, created_at, is_read').eq('celebrant_user_id', celebrantId).gte('created_at', startOfManilaDay(manilaDay())).order('created_at', { ascending: false }).limit(200)).data : [];
    else if (error) return reply({ success: false, message: 'Could not load the wishes.' }, 500);
    return reply({ success: true, data: data || [] });
  } catch (e) {
    console.error('[community/birthday GET]', e?.message);
    return reply({ success: false, message: 'Internal server error' }, 500);
  }
}

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const viewer = await viewerOf(body.userId);
    if (!viewer) return reply({ success: false, message: 'Please sign in again.' }, 401);
    const celebrant = await celebrantToday(body.celebrantId);
    if (!celebrant) return reply({ success: false, message: 'It is not their birthday today.' }, 400);

    if (body.action === 'react') {
      const type = body.reactionType;
      if (!TYPES.includes(type)) return reply({ success: false, message: 'Unknown reaction' }, 400);
      const year = Number(manilaDay().slice(0, 4));
      const key = { celebrant_id: celebrant.id, user_id: viewer.id, year };
      const { data: mine, error } = await supabase.from('birthday_reactions').select('reaction_type').match(key).maybeSingle();
      if (error) return reply({ success: false, message: isMissing(error) ? 'Birthday reactions need a database update first.' : 'Could not save that.' }, isMissing(error) ? 409 : 500);
      if (mine?.reaction_type === type) await supabase.from('birthday_reactions').delete().match(key);
      else await supabase.from('birthday_reactions').upsert({ ...key, reaction_type: type }, { onConflict: 'celebrant_id,user_id,year' });
      return reply({ success: true, myReaction: mine?.reaction_type === type ? null : type });
    }

    if (body.action === 'wish') {
      if (celebrant.id === viewer.id) return reply({ success: false, message: 'This is your own birthday card.' }, 400);
      const message = String(body.message || '').trim().slice(0, 500);
      if (!message) return reply({ success: false, message: 'Write a wish first.' }, 400);
      if (checkWords(message)) return reply({ success: false, message: 'Please keep birthday wishes kind.' }, 400);
      const emoji = String(body.emoji || '🎂').slice(0, 8);
      const row = {
        celebrant_user_id: celebrant.id,
        celebrant_name: celebrant.name,
        sender_user_id: viewer.id,
        sender_name: viewer.name,
        sender_picture: viewer.profile_picture || null,
        message,
        emoji,
      };
      let { data, error } = await supabase.from('birthday_greetings').insert({ ...row, is_public: true }).select().single();
      if (error && isMissing(error)) ({ data, error } = await supabase.from('birthday_greetings').insert(row).select().single());
      if (error) return reply({ success: false, message: 'Could not send the wish.' }, 500);
      return reply({ success: true, data });
    }

    return reply({ success: false, message: 'Unknown action' }, 400);
  } catch (e) {
    console.error('[community/birthday POST]', e?.message);
    return reply({ success: false, message: 'Internal server error' }, 500);
  }
}
