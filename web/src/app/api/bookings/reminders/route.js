import { NextResponse } from 'next/server';
import { sweepReminders } from '@/lib/bookingsServer';
import { siteOrigin } from '@/lib/socialCard';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// GET /api/bookings/reminders - once a day from Vercel Cron (vercel.json).
// Sends what is due: 1 day before, payment due or overdue, a pastor who has not
// answered, "mark it done". The 2-hours-before reminder needs more than a daily
// run, so the bookings pages also send what is due whenever they are opened.
// When CRON_SECRET is set in Vercel, only Vercel's own call is let in. Each
// reminder goes out once, however often this runs.
export async function GET(request) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ success: false, message: 'Not allowed.' }, { status: 401 });
  }
  const result = await sweepReminders({ force: true, origin: siteOrigin() });
  return NextResponse.json({ success: true, ...result });
}
