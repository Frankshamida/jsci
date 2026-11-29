// Chat, server side: who someone is, which groups they belong to, and telling
// people (the bell). SERVER ONLY.

import { supabaseAdmin } from '@/lib/supabase';
import { getUserRoles } from '@/lib/permissions';
import { ministriesOf } from '@/lib/userRoles';
import { PASTORS_GROUP, groupLook } from '@/lib/chat';

// Larger than the presence heartbeat (POLL_MS.presence) so nobody flickers offline.
export const ONLINE_WINDOW_MS = 5 * 60 * 1000;
export const isOnline = (u, now = Date.now()) => Boolean(u?.chat_is_online && u?.chat_last_seen && now - Date.parse(u.chat_last_seen) <= ONLINE_WINDOW_MS);

export const NEEDS_MIGRATION = 'The chat tables are not set up yet. Run supabase/migrations/chat_redesign.sql in the Supabase SQL editor.';
export const isMissingTable = (error) => /does not exist|schema cache|relation .* not found|could not find the table/i.test(error?.message || '');
export const isMissingColumn = (error) => /column .* does not exist|could not find the .* column/i.test(error?.message || '');

const USER_FIELDS = 'id, firstname, lastname, role, additional_roles, ministry, sub_role, profile_picture, status, is_active, chat_is_online, chat_last_seen';

export const fullName = (u) => [u?.firstname, u?.lastname].filter(Boolean).join(' ') || 'A member';
export const hasRole = (u, role) => getUserRoles(u).includes(role);
export const isSuperAdmin = (u) => hasRole(u, 'Super Admin');
export const isAdminish = (u) => hasRole(u, 'Super Admin') || hasRole(u, 'Admin');
export const isPastor = (u) => hasRole(u, 'Pastor');

/** The signed-in account (active), or { error, status }. */
export async function chatActor(actorId) {
  if (!actorId) return { error: 'Please sign in first.', status: 401 };
  const { data: user, error } = await supabaseAdmin.from('users').select(USER_FIELDS).eq('id', String(actorId)).maybeSingle();
  if (error || !user || user.is_active === false) return { error: 'Please sign in again.', status: 401 };
  return { user };
}

/** Every verified, active account, for working out group members. */
export async function allMembers() {
  const { data, error } = await supabaseAdmin.from('users').select(USER_FIELDS).eq('status', 'Verified').order('firstname', { ascending: true });
  if (error) throw error;
  return (data || []).filter((u) => u.is_active !== false);
}

/** The ministries (active), by name. */
export async function ministryNames() {
  const { data, error } = await supabaseAdmin.from('ministries').select('name, is_active').order('name', { ascending: true });
  if (error) return [];
  return (data || []).filter((m) => m.is_active !== false && m.name).map((m) => m.name);
}

const servesIn = (u, name) => ministriesOf(u.ministry, u.sub_role).some((m) => String(m).toLowerCase() === String(name).toLowerCase());

/** The groups an account can open: their ministries (all of them for Admins), and Pastors for pastors. */
export function groupsFor(user, names) {
  const all = isAdminish(user);
  const keys = names.filter((n) => all || servesIn(user, n));
  if (all || isPastor(user)) keys.push(PASTORS_GROUP);
  return keys;
}
export function membersOf(key, users) {
  if (key === PASTORS_GROUP) return users.filter(isPastor);
  return users.filter((u) => servesIn(u, key));
}
/** May this account read and post in the group? */
export const canUseGroup = (user, key, names) => groupsFor(user, names).includes(key);

// The people who lead a group: its lead positions (Music Director, Media Head,
// Head Usher, Song Leaders...), pastors in the Pastors group, and Admins.
const LEADS = ['Music Director', 'Media Head', 'Head Usher', 'Head Dancer', 'Ministry Head', 'Song Leaders'];
export function leadsGroup(user, key) {
  if (isAdminish(user)) return true;
  if (key === PASTORS_GROUP) return isPastor(user);
  return servesIn(user, key) && LEADS.some((p) => String(user.sub_role || '').includes(p));
}
export function positionOf(u) {
  const first = String(u.sub_role || '').split(/[,;|]/).map((s) => s.trim()).filter(Boolean)[0];
  if (first) return first === 'Song Leaders' ? 'Song Leader' : first;
  return getUserRoles(u)[0] || 'Member';
}
export const groupName = (key) => groupLook(key).label;

/** Put something in people's bell. Never throws. */
export async function notify(userIds, title, message, link = 'messages') {
  const ids = [...new Set(userIds.filter(Boolean))];
  if (!ids.length) return;
  try {
    await supabaseAdmin.from('notifications').insert(ids.map((id) => ({ user_id: id, title, message, type: 'info', link })));
  } catch (e) {
    console.error('chat notify:', e?.message || e);
  }
}
