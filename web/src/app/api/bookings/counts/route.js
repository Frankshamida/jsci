import { NextResponse } from 'next/server';
import { supabaseAdmin as db } from '@/lib/supabase';
import { NO_STORE } from '@/lib/watchAccess';
import { isOfficeUser, isPastorUser } from '@/lib/bookings';
import { BOOKINGS, loadActor, sweepReminders, tableMissing } from '@/lib/bookingsServer';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

// GET /api/bookings/counts?actorId=..  - the sidebar's numbers
//   mine     my bookings that wait for me: pay to confirm, a new time to answer
//   pastor   requests waiting for this pastor: open requests sent to them that
//            nobody took yet (first to accept), and ones the office gave them
//   open     just the open requests (the "Open requests" tab)
//   office   bookings that need the office: nobody took it, one to reassign, a
//            receipt to check
// Also sends any reminders that are due (lib/bookingsServer sweepReminders,
// at most every few minutes) - which is also when an open request nobody
// took goes to the office.
export async function GET(request) {
  const actor = await loadActor(new URL(request.url).searchParams.get('actorId'));
  if (!actor) return NextResponse.json({ success: false }, { status: 401, headers: NO_STORE });
  try {
    await sweepReminders({ origin: new URL(request.url).origin });
    const count = async (build) => {
      const { count: n, error } = await build(db.from(BOOKINGS).select('id', { count: 'exact', head: true }));
      if (error) throw error;
      return n || 0;
    };
    const future = new Date().toISOString();
    const mine = await count((q) => q.eq('requester_id', actor.id)
      .or('and(status.eq.awaiting_payment,payment_status.eq.unpaid),status.eq.new_time,status.eq.declined')
      .gte('start_at', future));
    let pastor = 0;
    let open = 0;
    if (isPastorUser(actor)) {
      open = await count((q) => q.eq('status', 'pending').is('pastor_id', null).gte('start_at', future)
        .contains('asked_pastors', [actor.id]).not('passed_pastors', 'cs', `{${actor.id}}`));
      pastor = open + await count((q) => q.eq('pastor_id', actor.id).eq('status', 'pending'));
    }
    const office = isOfficeUser(actor)
      // Only days still to come need a pastor (as the Needs a pastor tray shows).
      ? await count((q) => q.or(`and(needs_reassign.eq.true,status.in.(pending,new_time,awaiting_payment,confirmed,declined),start_at.gte."${future}"),payment_status.eq.review`))
      : 0;
    return NextResponse.json({ success: true, mine, pastor, open, office }, { headers: NO_STORE });
  } catch (error) {
    if (tableMissing(error)) return NextResponse.json({ success: true, mine: 0, pastor: 0, open: 0, office: 0, missing: true }, { headers: NO_STORE });
    console.error('bookings counts:', error?.message || error);
    return NextResponse.json({ success: false }, { status: 500, headers: NO_STORE });
  }
}
