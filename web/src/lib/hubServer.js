// ============================================================
// The Community Hub's server side: who is asking, the parts that only work
// once community_hub_redesign.sql has been run, and the events written into
// the feed as posts. SERVER ONLY (service-role client).
// ============================================================

import { supabase } from '@/lib/supabase';
import { getUserRoles } from '@/lib/permissions';
import { ministriesOf } from '@/lib/userRoles';
import { cached } from '@/lib/serverCache';
import { SLOT_HOLDING_STATUSES } from '@/lib/eventSlots';
import { publicEventSlug, placeName } from '@/lib/eventPublic';

/**
 * A column or table the migration adds is not there yet: Postgres says
 * undefined_column / undefined_table, PostgREST says it is not in its schema
 * cache. The caller then does it the old way.
 */
export function isMissing(error) {
  if (!error) return false;
  const code = String(error.code || '');
  return ['42703', '42P01', 'PGRST204', 'PGRST205', 'PGRST200'].includes(code)
    || /does not exist|could not find the .* (column|table)|schema cache/i.test(String(error.message || ''));
}

/** The account asking (the id is the browser's word, as everywhere here). */
export async function viewerOf(userId) {
  if (!userId) return null;
  const { data: user } = await supabase
    .from('users')
    .select('id, firstname, lastname, role, additional_roles, is_active, ministry, sub_role, profile_picture')
    .eq('id', String(userId))
    .maybeSingle();
  if (!user || user.is_active === false) return null;
  const roles = getUserRoles(user);
  return {
    ...user,
    name: [user.firstname, user.lastname].filter(Boolean).join(' '),
    roles,
    isAdmin: roles.includes('Super Admin') || roles.includes('Admin'),
    isStaff: roles.some((r) => ['Super Admin', 'Admin', 'Pastor'].includes(r)),
  };
}

/** What shows under a name in the feed: their ministry, else their role. */
export const labelOf = (user) => (user ? (ministriesOf(user.ministry, user.sub_role)[0] || user.role || '') : '');

// ---- Events written into the feed ----
// "Registration is open", by the events system itself: one post per upcoming
// published event, made the first time the hub is opened after it is
// published. At most once every five minutes per server.
export function ensureEventPosts() {
  return cached('hub:event-posts', 5 * 60 * 1000, async () => {
    const { data: events, error } = await supabase
      .from('events')
      .select('id, title')
      .eq('is_active', true)
      .eq('is_published', true)
      .gte('event_date', new Date().toISOString())
      .order('event_date', { ascending: true })
      .limit(8);
    if (error || !events?.length) return 0;
    const { data: have, error: haveErr } = await supabase
      .from('community_posts')
      .select('event_id')
      .in('event_id', events.map((e) => e.id));
    if (haveErr) return 0; // not migrated yet
    const done = new Set((have || []).map((h) => h.event_id));
    const missing = events.filter((e) => !done.has(e.id));
    for (const e of missing) {
      // The unique index on event_id turns a race into a harmless error.
      await supabase.from('community_posts').insert({
        author_id: null,
        author_name: 'Events',
        content: `Registration is open for ${e.title}.`,
        post_type: 'event',
        event_id: e.id,
      });
    }
    return missing.length;
  });
}

/** The event card for each Events post: { [eventId]: {...} }. */
export async function eventCards(eventIds) {
  const ids = [...new Set((eventIds || []).filter(Boolean))];
  if (!ids.length) return {};
  const { data: events } = await supabase.from('events').select('*').in('id', ids);
  if (!events?.length) return {};
  const { data: regs } = await supabase
    .from('event_registrations')
    .select('event_id')
    .in('event_id', ids)
    .in('status', SLOT_HOLDING_STATUSES)
    .is('deleted_at', null);
  const held = {};
  (regs || []).forEach((r) => { held[r.event_id] = (held[r.event_id] || 0) + 1; });
  const now = Date.now();
  const out = {};
  events.forEach((e) => {
    const registered = held[e.id] || 0;
    const slotsLeft = e.max_participants ? Math.max(0, e.max_participants - registered) : null;
    const past = e.event_date && new Date(e.event_date).getTime() < now;
    const deadlinePassed = e.registration_deadline && new Date(e.registration_deadline).getTime() < now;
    out[e.id] = {
      id: e.id,
      title: e.title,
      date: e.event_date,
      place: placeName(e) || e.location || '',
      image: e.image_url || null,
      slug: publicEventSlug(e),
      registered,
      max: e.max_participants || null,
      slotsLeft,
      open: !past && !deadlinePassed && !(slotsLeft === 0) && e.is_published !== false,
    };
  });
  return out;
}
