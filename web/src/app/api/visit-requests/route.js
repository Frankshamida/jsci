import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { getUserRoles, splitSubRole, ROLES } from '@/lib/permissions';
import {
  VISIT_LIMITS, VISIT_STATUSES, VISITS_MIGRATION_NOTE, HEAD_USHER, canHandleVisits, contactProblem, checkName, checkQuestion, upcomingGatherings, gatheringDay,
} from '@/lib/visitRequests';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

// ============================================================
// /api/visit-requests - "Plan Your First Visit" (components/home/PlanVisitInvite)
// and Dashboard > First-time Visitors (components/visitors/VisitRequests)
//   POST   anyone: { kind: 'seat' | 'question', name, contact,
//            serviceDate, serviceDow, people, kids }   (a seat)
//            or { kind: 'question', name, contact, question }
//          The office and the Head Usher get a notification.
//   GET    ?actorId=..            the requests, newest first (staff)
//   PATCH  { actorId, id, status?, note? }            (staff)
// A sender is limited to a few requests an hour (by a hash of their address).
// ============================================================

const TABLE = 'visit_requests';
const PER_HOUR = 5;
const COLUMNS = 'id, kind, name, contact, service_name, service_date, service_time, people, with_kids, question, status, staff_note, handled_by_name, handled_at, created_at, updated_at';

const bad = (message, status = 400, extra = {}) => NextResponse.json({ success: false, message, ...extra }, { status });
const tableMissing = (error) => !!error && (error.code === '42P01' || error.code === 'PGRST205'
  || (/visit_requests/.test(String(error.message || '')) && /does not exist|schema cache|not find/i.test(String(error.message || ''))));
const oops = (where, error) => {
  if (tableMissing(error)) return bad(VISITS_MIGRATION_NOTE, 503, { code: 'NEEDS_MIGRATION' });
  console.error(`visit-requests ${where}:`, error?.message || error);
  return bad('Something went wrong on our side. Please try again in a moment.', 500);
};
// One line of plain text, and a paragraph of it.
const line = (v, max) => String(v ?? '').replace(/<[^>]*>/g, '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
const para = (v, max) => String(v ?? '').replace(/<[^>]*>/g, '').replace(/[<>]/g, '').replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
const shape = (r) => ({
  id: r.id,
  kind: r.kind,
  name: r.name,
  contact: r.contact,
  serviceName: r.service_name,
  serviceDate: r.service_date,
  serviceTime: r.service_time,
  people: r.people,
  kids: !!r.with_kids,
  question: r.question || '',
  status: r.status,
  note: r.staff_note || '',
  handledBy: r.handled_by_name || null,
  handledAt: r.handled_at,
  createdAt: r.created_at,
});

function ipHash(request) {
  const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || request.headers.get('x-real-ip') || 'unknown';
  return crypto.createHash('sha256').update(`sh-visit:${ip}`).digest('hex').slice(0, 32);
}

async function staff(actorId) {
  if (!actorId) return { error: 'Please sign in first.', status: 401 };
  const { data: user, error } = await supabaseAdmin.from('users')
    .select('id, firstname, lastname, role, additional_roles, ministry, sub_role, is_active')
    .eq('id', String(actorId)).maybeSingle();
  if (error || !user || user.is_active === false) return { error: 'Please sign in again.', status: 401 };
  if (!canHandleVisits(user)) return { error: 'Only the church office and the Head Usher can see visit requests.', status: 403 };
  return { user, name: [user.firstname, user.lastname].filter(Boolean).join(' ') };
}

// The office (Admins, Super Admins) and the Head Usher hear about a new request.
async function notifyStaff(row) {
  try {
    const { data } = await supabaseAdmin.from('users')
      .select('id, role, additional_roles, ministry, sub_role, is_active').eq('is_active', true);
    const to = (data || []).filter((u) => {
      const roles = getUserRoles(u);
      return roles.includes(ROLES.ADMIN) || roles.includes(ROLES.SUPER_ADMIN) || splitSubRole(u.sub_role).includes(HEAD_USHER);
    });
    if (!to.length) return;
    const title = row.kind === 'seat' ? '🙋 A first-time visitor is coming' : '💬 A question from a visitor';
    const message = row.kind === 'seat'
      ? `${row.name} saved ${row.people > 1 ? `${row.people} seats` : 'a seat'} for ${row.service_name}, ${gatheringDay(row.service_date)} at ${row.service_time}${row.with_kids ? ' (with children)' : ''}.`
      : `${row.name} asked: "${String(row.question || '').slice(0, 120)}${String(row.question || '').length > 120 ? '…' : ''}"`;
    await supabaseAdmin.from('notifications').insert(to.map((u) => ({ user_id: u.id, title, message, type: 'info', link: 'visit-requests' })));
  } catch (e) {
    console.error('visit-requests notify:', e?.message || e);
  }
}

// ---------------------------------------------------------------- POST (a visitor)
export async function POST(request) {
  const body = await request.json().catch(() => null);
  if (!body) return bad('That request could not be read. Please try again.');
  // A field people never see: only a bot fills it in.
  if (String(body.company || '').trim()) return NextResponse.json({ success: true });

  const kind = body.kind === 'question' ? 'question' : 'seat';
  const name = line(body.name, VISIT_LIMITS.name);
  const contact = line(body.contact, VISIT_LIMITS.contact);
  const nProblem = checkName(name);
  if (nProblem) return bad(nProblem.msg, 400, { field: 'name' });
  const cProblem = contactProblem(contact);
  if (cProblem) return bad(cProblem, 400, { field: 'contact' });

  const row = { kind, name, contact, status: 'new', ip_hash: ipHash(request) };
  if (kind === 'seat') {
    // Only a gathering that is still ahead, and that really meets that day.
    const g = upcomingGatherings(Date.now(), 21).find((x) => x.ymd === String(body.serviceDate || '') && x.dow === Number(body.serviceDow));
    if (!g) return bad('That gathering has already started or passed. Please pick another.', 400, { field: 'slot' });
    const people = Math.round(Number(body.people) || 1);
    if (people < 1 || people > VISIT_LIMITS.people) return bad(`Up to ${VISIT_LIMITS.people} people at a time, please.`, 400, { field: 'people' });
    Object.assign(row, { service_name: g.name, service_date: g.ymd, service_time: g.time, people, with_kids: !!body.kids });
  } else {
    const question = para(body.question, VISIT_LIMITS.question);
    const qProblem = checkQuestion(question);
    if (qProblem) return bad(qProblem.msg, 400, { field: 'question' });
    row.question = question;
  }

  try {
    const since = new Date(Date.now() - 3600e3).toISOString();
    const { count, error: cErr } = await supabaseAdmin.from(TABLE).select('id', { count: 'exact', head: true })
      .eq('ip_hash', row.ip_hash).gte('created_at', since);
    if (cErr) throw cErr;
    if ((count || 0) >= PER_HOUR) {
      return bad('You have sent several requests already. Please try again in a little while, or message us on Messenger.', 429);
    }
    const { data, error } = await supabaseAdmin.from(TABLE).insert(row).select(COLUMNS).single();
    if (error) throw error;
    await notifyStaff({ ...row, ...data });
    return NextResponse.json({ success: true, data: { id: data.id } });
  } catch (error) {
    return oops('POST', error);
  }
}

// ---------------------------------------------------------------- GET (staff)
export async function GET(request) {
  const who = await staff(new URL(request.url).searchParams.get('actorId'));
  if (who.error) return bad(who.error, who.status);
  try {
    const { data, error } = await supabaseAdmin.from(TABLE).select(COLUMNS).order('created_at', { ascending: false }).limit(400);
    if (error) throw error;
    return NextResponse.json({ success: true, data: (data || []).map(shape) }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return oops('GET', error);
  }
}

// ---------------------------------------------------------------- PATCH (staff)
export async function PATCH(request) {
  const body = await request.json().catch(() => ({}));
  const who = await staff(body.actorId);
  if (who.error) return bad(who.error, who.status);
  const fields = { updated_at: new Date().toISOString() };
  if (body.status !== undefined) {
    if (!VISIT_STATUSES.some((s) => s.key === body.status)) return bad('Unknown status.');
    Object.assign(fields, { status: body.status, handled_by: who.user.id, handled_by_name: who.name, handled_at: new Date().toISOString() });
  }
  if (body.note !== undefined) fields.staff_note = para(body.note, 500) || null;
  try {
    const { data, error } = await supabaseAdmin.from(TABLE).update(fields).eq('id', String(body.id || '')).select(COLUMNS).maybeSingle();
    if (error) throw error;
    if (!data) return bad('That request was removed. Refresh the page.', 404);
    return NextResponse.json({ success: true, data: shape(data) });
  } catch (error) {
    return oops('PATCH', error);
  }
}
