import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { liveStreamsNow } from '@/lib/liveStreams';
import { birthdayVerse, celebratesOn, firstNameOf, manilaDay } from '@/lib/hub';
import { eventCards, isMissing, labelOf, viewerOf } from '@/lib/hubServer';

export const dynamic = 'force-dynamic';

// ============================================================
// /api/community/today?userId=  - the hub's Today column, in one answer
//   { celebrants, week, coming, live, me, migrated, reports }
//   celebrants  today's birthdays (Manila), each with their verse, wishes
//               count, public wishes, Love/Fire/Praise and whether the viewer
//               reacted or wished
//   week        the next seven days' birthdays
//   coming      the next three published events, with seats left
//   live        services live right now (no video link)
//   me          the viewer's posts and the reactions they have received
//   migrated    community_hub_redesign.sql has been run
//   reports     open reports, for the admins only (a count)
// ============================================================

const reply = (body, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const addDays = (day, n) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const shortDay = (day) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const viewer = await viewerOf(searchParams.get('userId'));
    if (!viewer) return reply({ success: false, message: 'Please sign in again.' }, 401);
    const today = manilaDay();
    const year = Number(today.slice(0, 4));

    // ---- Is the redesign's database part there? ----
    const probe = await supabase.from('community_posts').select('post_type').limit(1);
    const migrated = !probe.error || !isMissing(probe.error);

    // ---- Birthdays ----
    const { data: people } = await supabase
      .from('users')
      .select('id, firstname, lastname, birthdate, ministry, sub_role, role, profile_picture, is_active')
      .not('birthdate', 'is', null)
      .or('is_active.is.null,is_active.eq.true');
    const all = (people || []).map((u) => ({ ...u, name: [u.firstname, u.lastname].filter(Boolean).join(' ') }));
    const todays = all.filter((u) => celebratesOn(u.birthdate, today));
    const week = [];
    for (let n = 1; n <= 7; n += 1) {
      const day = addDays(today, n);
      all.filter((u) => celebratesOn(u.birthdate, day)).forEach((u) => week.push({ id: u.id, name: u.name, day, label: shortDay(day), picture: u.profile_picture || null }));
    }

    let celebrants = todays.map((u) => ({
      id: u.id,
      name: u.name,
      first: firstNameOf(u.firstname || u.name),
      ministry: labelOf(u),
      picture: u.profile_picture || null,
      verse: birthdayVerse(u.name, today),
      wishCount: 0,
      wishes: [],
      iWished: false,
      reactionCounts: { heart: 0, fire: 0, praise: 0, total: 0 },
      myReaction: null,
      isMe: u.id === viewer.id,
    }));
    const ids = celebrants.map((c) => c.id);
    if (ids.length) {
      const since = `${today}T00:00:00+08:00`;
      let { data: greets, error } = await supabase
        .from('birthday_greetings')
        .select('id, celebrant_user_id, sender_user_id, sender_name, sender_picture, message, emoji, created_at, is_public')
        .in('celebrant_user_id', ids)
        .gte('created_at', since)
        .order('created_at', { ascending: false });
      if (error && isMissing(error)) {
        ({ data: greets } = await supabase
          .from('birthday_greetings')
          .select('id, celebrant_user_id, sender_user_id, sender_name, sender_picture, emoji, created_at')
          .in('celebrant_user_id', ids)
          .gte('created_at', since));
      }
      const { data: rx } = await supabase.from('birthday_reactions').select('celebrant_id, user_id, reaction_type').in('celebrant_id', ids).eq('year', year);
      celebrants = celebrants.map((c) => {
        const mine = (greets || []).filter((g) => g.celebrant_user_id === c.id);
        const counts = { heart: 0, fire: 0, praise: 0, total: 0 };
        let myReaction = null;
        (rx || []).filter((r) => r.celebrant_id === c.id).forEach((r) => {
          if (counts[r.reaction_type] !== undefined) { counts[r.reaction_type] += 1; counts.total += 1; }
          if (r.user_id === viewer.id) myReaction = r.reaction_type;
        });
        return {
          ...c,
          wishCount: mine.length,
          // The public ones, newest first; private birthday messages stay private.
          wishes: mine.filter((g) => g.is_public).slice(0, 40).map(({ id, sender_user_id, sender_name, sender_picture, message, emoji, created_at }) => ({ id, sender_user_id, sender_name, sender_picture, message, emoji, created_at })),
          // Who sent wishes, for the little row of faces (no words).
          senders: [...new Map(mine.map((g) => [g.sender_user_id, { id: g.sender_user_id, name: g.sender_name, picture: g.sender_picture }])).values()].slice(0, 6),
          iWished: mine.some((g) => g.sender_user_id === viewer.id),
          reactionCounts: counts,
          myReaction,
        };
      });
    }

    // ---- Coming up ----
    let coming = [];
    try {
      const { data: evs } = await supabase
        .from('events')
        .select('id')
        .eq('is_active', true)
        .eq('is_published', true)
        .gte('event_date', new Date().toISOString())
        .order('event_date', { ascending: true })
        .limit(3);
      const cards = await eventCards((evs || []).map((e) => e.id));
      coming = (evs || []).map((e) => cards[e.id]).filter(Boolean);
    } catch { /* the column still shows */ }

    // ---- Live now ----
    let live = [];
    try { live = (await liveStreamsNow()).map((s) => ({ id: s.id, title: s.title || s.caption || 'Live service', commentCount: s.commentCount, reactionCount: s.reactionCount })); } catch { /* none */ }

    // ---- The viewer's own figures ----
    const me = { posts: 0, reactions: 0, name: viewer.name, label: labelOf(viewer), picture: viewer.profile_picture || null };
    try {
      const { data: mine } = await supabase.from('community_posts').select('id').eq('author_id', viewer.id).eq('is_active', true);
      me.posts = (mine || []).length;
      if (me.posts) {
        const { count } = await supabase.from('post_likes').select('*', { count: 'exact', head: true }).in('post_id', mine.map((p) => p.id));
        me.reactions = count || 0;
      }
    } catch { /* zeros */ }

    // ---- For the admins: how many reports are waiting ----
    let reports = null;
    if (viewer.isAdmin) {
      const { count, error } = await supabase.from('community_post_reports').select('*', { count: 'exact', head: true }).eq('status', 'open');
      reports = error ? null : count || 0;
    }

    return reply({ success: true, today, celebrants, week, coming, live, me, migrated, reports, viewer: { isAdmin: viewer.isAdmin, isStaff: viewer.isStaff } });
  } catch (e) {
    console.error('[community/today]', e?.message);
    return reply({ success: false, message: 'Internal server error' }, 500);
  }
}
