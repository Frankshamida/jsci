import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { ADMIN_ROLES, STAFF_ROLES, actorIdOf, denied, requireRole } from '@/lib/actor';
import { getUserRoles } from '@/lib/permissions';
import { isPeriod } from '@/lib/reportsLogs';
import { attendanceRegister, cachedReportFacts, logDownload, peopleRows } from '@/lib/reportsServer';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

// ============================================================
// Reports (Dashboard > Reports & Logs > Reports).
//
// GET ?type=dashboard&period=month|3m|year|all   the page's numbers (staff)
// GET ?type=people[&contacts=1]                  the member directory (staff;
//                                                emails and phones for Admins)
// GET ?type=register&month=YYYY-MM               a month of attendance marks
// POST { actorId, report, format, detail }       a download, into the audit log
//
// The older types (overview, attendance, personal) are kept as they were for
// the pages that still call them.
// ============================================================

const isAdmin = (user) => getUserRoles(user).some((r) => ADMIN_ROLES.includes(r));
const noStore = { headers: { 'Cache-Control': 'private, no-store' } };

async function staffReport(type, searchParams, request) {
  const gate = await requireRole(actorIdOf(request), STAFF_ROLES);
  if (gate.error) return denied(gate);
  if (type === 'dashboard') {
    const period = isPeriod(searchParams.get('period')) ? searchParams.get('period') : 'month';
    const data = await cachedReportFacts(period, { withGiving: isAdmin(gate.user), fresh: searchParams.get('fresh') === '1' });
    return NextResponse.json({ success: true, data }, noStore);
  }
  if (type === 'people') {
    // Emails and phone numbers go to those who manage accounts.
    const contacts = searchParams.get('contacts') === '1' && isAdmin(gate.user);
    return NextResponse.json({ success: true, data: { rows: await peopleRows({ contacts }), contacts } }, noStore);
  }
  return NextResponse.json({ success: true, data: await attendanceRegister(searchParams.get('month')) }, noStore);
}

// GET - Generate reports/analytics
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const type = searchParams.get('type') || 'overview';
    if (['dashboard', 'people', 'register'].includes(type)) return await staffReport(type, searchParams, request);

    if (type === 'overview') {
      const { count: totalUsers } = await supabase.from('users').select('*', { count: 'exact', head: true });
      const { count: verifiedUsers } = await supabase.from('users').select('*', { count: 'exact', head: true }).eq('status', 'Verified');
      const { count: totalEvents } = await supabase.from('events').select('*', { count: 'exact', head: true }).eq('is_active', true);
      const { count: totalSchedules } = await supabase.from('schedules').select('*', { count: 'exact', head: true });
      const { count: totalAnnouncements } = await supabase.from('announcements').select('*', { count: 'exact', head: true }).eq('is_active', true);
      const { count: totalPosts } = await supabase.from('community_posts').select('*', { count: 'exact', head: true }).eq('is_active', true);
      const { count: totalMeetings } = await supabase.from('ministry_meetings').select('*', { count: 'exact', head: true });

      // Get users by role
      const { data: roleData } = await supabase.from('users').select('role');
      const roleDistribution = {};
      (roleData || []).forEach((u) => { roleDistribution[u.role] = (roleDistribution[u.role] || 0) + 1; });

      // Get users by ministry
      const { data: ministryData } = await supabase.from('users').select('ministry');
      const ministryDistribution = {};
      (ministryData || []).forEach((u) => { ministryDistribution[u.ministry] = (ministryDistribution[u.ministry] || 0) + 1; });

      return NextResponse.json({
        success: true,
        data: {
          totalUsers: totalUsers || 0,
          verifiedUsers: verifiedUsers || 0,
          totalEvents: totalEvents || 0,
          totalSchedules: totalSchedules || 0,
          totalAnnouncements: totalAnnouncements || 0,
          totalPosts: totalPosts || 0,
          totalMeetings: totalMeetings || 0,
          roleDistribution,
          ministryDistribution,
        },
      });
    }

    if (type === 'attendance') {
      const { data } = await supabase.from('attendance')
        .select('status, event_date')
        .order('event_date', { ascending: false })
        .limit(500);

      const summary = { Present: 0, Absent: 0, Late: 0, Excused: 0 };
      (data || []).forEach((a) => { summary[a.status] = (summary[a.status] || 0) + 1; });

      return NextResponse.json({ success: true, data: { records: data, summary } });
    }

    if (type === 'personal') {
      const userId = searchParams.get('userId');
      if (!userId) return NextResponse.json({ success: false, message: 'User ID required' }, { status: 400 });

      const { data: attendanceData } = await supabase.from('attendance')
        .select('*').eq('user_id', userId).order('event_date', { ascending: false });

      const summary = { Present: 0, Absent: 0, Late: 0, Excused: 0 };
      (attendanceData || []).forEach((a) => { summary[a.status] = (summary[a.status] || 0) + 1; });

      return NextResponse.json({ success: true, data: { attendance: attendanceData, summary } });
    }

    return NextResponse.json({ success: false, message: 'Unknown report type' }, { status: 400 });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

// POST - a download from Reports & Logs, so the audit log shows who took
// which file. The file itself is made in the browser.
export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const gate = await requireRole(actorIdOf(request, body), STAFF_ROLES);
    if (gate.error) return denied(gate);
    const report = String(body.report || '').trim();
    const format = String(body.format || '').trim();
    if (!report || !/^(pdf|xlsx|docx|csv)$/i.test(format)) return NextResponse.json({ success: false, message: 'Say which report and which file type.' }, { status: 400 });
    await logDownload(gate.user, { report, format, detail: body.detail });
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
