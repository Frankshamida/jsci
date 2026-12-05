import { NextResponse } from 'next/server';
import { requireRole, STAFF_ROLES } from '@/lib/actor';
import { isPlausibleUid } from '@/lib/rfid';
import { isYmd, manilaDate } from '@/lib/attendanceDesk';
import { checkIn, findByCard, findByQr, loadDesk, loadMarks, saveMarks } from '@/lib/attendanceDeskServer';

// ============================================================
// Dashboard > Attendance (components/attendance/AttendanceDesk)
// Pastors, Admins and the Super Admin. Song Leaders mark their own lineup
// through /api/lineup/attendance instead.
//
// GET  ?actorId=&date=YYYY-MM-DD&service=regular|special[&only=marks]
//        the day: people, marks, the Sunday lineup, insight facts
//        (only=marks: just the marks, for polling while a service is live)
// POST { actorId, date, service, action, ... }
//        action 'mark'  records: [{ userId, status | 'Clear', note? }]
//        action 'qr'    code: the scanned text (the ID card's /id/<code> link)
//        action 'card'  uid: the card number, how: 'keyboard' | 'serial' (the
//                       Arduino on the USB serial port) | 'nfc' | 'manual'
// ============================================================

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const bad = (message, status = 400) => NextResponse.json({ success: false, message }, { status });
const fresh = { 'Cache-Control': 'private, no-store' };

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const who = await requireRole(searchParams.get('actorId'), STAFF_ROLES);
    if (who.error) return bad(who.error, who.status);
    const date = searchParams.get('date') || manilaDate();
    if (!isYmd(date)) return bad('That is not a date.');
    if (searchParams.get('only') === 'marks') {
      return NextResponse.json({ success: true, data: { date, records: await loadMarks(date) } }, { headers: fresh });
    }
    const data = await loadDesk({ date, service: searchParams.get('service') });
    return NextResponse.json({ success: true, data }, { headers: fresh });
  } catch (error) {
    console.error('GET /api/attendance/desk error:', error);
    return bad('Could not load attendance right now.', 500);
  }
}

export async function POST(request) {
  let body;
  try { body = await request.json(); } catch { return bad('Nothing to save.'); }
  try {
    const who = await requireRole(body?.actorId, STAFF_ROLES);
    if (who.error) return bad(who.error, who.status);
    const actorId = who.user.id;
    const today = manilaDate();
    const date = body?.date || today;
    if (!isYmd(date)) return bad('That is not a date.');
    if (date > today) return bad('Attendance can be marked on the day of the service or after.');
    const service = body?.service === 'special' ? 'special' : 'regular';

    if (body.action === 'mark') {
      const result = await saveMarks({ actorId, date, service, records: Array.isArray(body.records) ? body.records.slice(0, 2000) : [] });
      if (result.error) return bad(result.error);
      return NextResponse.json({ success: true, data: result });
    }

    if (body.action === 'qr' || body.action === 'card') {
      if (date !== today) return bad('Card and QR check-in is for today only. Mark past days by hand.');
      let found;
      if (body.action === 'qr') found = await findByQr(body.code);
      else {
        if (!isPlausibleUid(body.uid)) return bad('That does not look like a card number.');
        found = await findByCard(body.uid, body.how, actorId);
      }
      if (found.error) return NextResponse.json({ success: false, message: found.error, data: { unknown: true } }, { status: 404 });
      const done = await checkIn({ actorId, date, service, userId: found.person.id, source: body.action === 'qr' ? 'qr' : 'rfid' });
      return NextResponse.json({
        success: true,
        data: { person: found.person, ...done },
        message: done.already ? `${found.person.name} is already marked ${done.record.status}.` : `${found.person.name}: ${done.record.status}`,
      });
    }

    return bad('Unknown action.');
  } catch (error) {
    console.error('POST /api/attendance/desk error:', error);
    return bad('Could not save that right now. Please try again.', 500);
  }
}
