// A Guest's request to become a church member: the "Member Request" button on
// their Home (components/guest/GuestOverview). The Super Admin hears about it
// in the bell; the notice opens User Management on that account, where the row
// shows "Member request" while the account is still only a Guest.
//
// SERVER ONLY. Kept in users.member_requested_at
// (supabase/migrations/member_requests.sql). Until that is run, a request is
// read back from the notices it sent, whose link names the account:
//   user-management?request=<user id>&q=<member id>

import { supabaseAdmin } from '@/lib/supabase';
import { ROLES, getUserRoles } from '@/lib/permissions';

export const MEMBER_REQUEST_TITLE = '🙋 New member request';
const LINK_START = 'user-management?request=';
// A Guest can ask again after this long (a reminder), not before.
export const ASK_AGAIN_MS = 24 * 60 * 60 * 1000;

const missingColumn = (e) => Boolean(e) && (e.code === '42703' || e.code === 'PGRST204'
  || /column .* does not exist|could not find the .* column/i.test(e.message || ''));

// Still only a Guest (no member role yet).
export const onlyGuest = (user) => getUserRoles(user).every((r) => r === ROLES.GUEST);

export const requestLink = (user) => {
  const q = user.member_id || user.email || '';
  return `${LINK_START}${user.id}${q ? `&q=${encodeURIComponent(q)}` : ''}`;
};

const idInLink = (link) => {
  try {
    return new URLSearchParams(String(link || '').split('?')[1] || '').get('request');
  } catch {
    return null;
  }
};

// When this account last asked, as an ISO time, or null.
export async function requestedAt(userId) {
  const { data, error } = await supabaseAdmin.from('users').select('member_requested_at').eq('id', String(userId)).maybeSingle();
  if (!error) return data?.member_requested_at || null;
  if (!missingColumn(error)) throw error;
  const { data: notes } = await supabaseAdmin.from('notifications').select('created_at')
    .like('link', `${LINK_START}${userId}%`).order('created_at', { ascending: false }).limit(1);
  return notes?.[0]?.created_at || null;
}

// Every account that has asked: Map(user id -> ISO time of the last request).
export async function allRequests() {
  const { data, error } = await supabaseAdmin.from('users').select('id, member_requested_at').not('member_requested_at', 'is', null);
  if (!error) return new Map((data || []).map((r) => [r.id, r.member_requested_at]));
  if (!missingColumn(error)) throw error;
  const { data: notes } = await supabaseAdmin.from('notifications').select('link, created_at')
    .like('link', `${LINK_START}%`).order('created_at', { ascending: false }).limit(1000);
  const map = new Map();
  for (const n of notes || []) {
    const id = idInLink(n.link);
    if (id && !map.has(id)) map.set(id, n.created_at);
  }
  return map;
}

// Saves the time of the request; false when the column is not there yet.
export async function markRequested(userId, at) {
  const { error } = await supabaseAdmin.from('users').update({ member_requested_at: at }).eq('id', String(userId));
  if (!error) return true;
  if (missingColumn(error)) return false;
  throw error;
}

// The Super Admin hears about it (the Admins, if there is no active Super Admin).
export async function notifyRequest(user) {
  const { data: staff, error } = await supabaseAdmin.from('users').select('id, role, additional_roles, is_active').neq('is_active', false);
  if (error) throw error;
  const holds = (role) => (staff || []).filter((u) => getUserRoles(u).includes(role)).map((u) => u.id);
  let to = holds(ROLES.SUPER_ADMIN);
  if (!to.length) to = holds(ROLES.ADMIN);
  if (!to.length) return 0;
  const name = [user.firstname, user.lastname].filter(Boolean).join(' ') || user.email || 'A Guest';
  const next = user.status === 'Verified'
    ? 'Open User Management to give them a member role.'
    : 'Open User Management to verify the account and give them a member role.';
  const { error: sendError } = await supabaseAdmin.from('notifications').insert(to.map((id) => ({
    user_id: id,
    title: MEMBER_REQUEST_TITLE,
    message: `${name}${user.member_id ? ` (${user.member_id})` : ''} asked to become a church member. ${next}`,
    type: 'info',
    link: requestLink(user),
  })));
  if (sendError) throw sendError;
  return to.length;
}
