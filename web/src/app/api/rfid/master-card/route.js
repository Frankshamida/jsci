import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { isPlausibleUid, normalizeUid, uidCandidates, sameCard } from '@/lib/rfid';
import { gateDesk } from '@/lib/eventDeskGate';

// POST /api/rfid/master-card  { uid, eventId, actorId }
//   Is this the card that unlocks the Attendance columns for corrections?
//
// The answer used to be a card number written into the page itself - readable
// by anyone in the browser, and changed only by a new deploy. It is decided
// here now, and two kinds of card open it:
//
//   a Super Admin access card   set under Events RFID -> Super Admin access
//                               card, by the Super Admin, on their own account
//   the event master card       the physical card already in use, kept
//                               working; RFID_MASTER_CARDS (comma-separated
//                               card numbers) replaces it without a code change
//
// The lock is a guard against a stray click, not a permission - the routes
// behind the columns check who is asking on their own.

export const dynamic = 'force-dynamic';

const ACCESS_LABEL = 'Super Admin Access';
const masterCards = () => String(process.env.RFID_MASTER_CARDS || '14AF2DA7')
  .split(',')
  .map((c) => normalizeUid(c))
  .filter(Boolean);

export async function POST(request) {
  try {
    const { uid, eventId, actorId } = await request.json();
    const gate = await gateDesk(actorId, eventId || null);
    if (gate.denied) return gate.denied;
    if (!isPlausibleUid(uid)) {
      return NextResponse.json({ success: false, message: 'That does not look like a card number' }, { status: 400 });
    }

    if (masterCards().some((m) => sameCard(m, uid))) {
      return NextResponse.json({ success: true, ok: true, by: 'master' });
    }

    const { data: cards } = await supabaseAdmin
      .from('rfid_cards')
      .select('id, is_active, label, users:user_id (role, is_active)')
      .in('uid', uidCandidates(uid))
      .eq('label', ACCESS_LABEL);
    const access = (cards || []).find((c) => c.is_active !== false
      && c.users?.role === 'Super Admin' && c.users?.is_active !== false);
    if (access) return NextResponse.json({ success: true, ok: true, by: 'super-admin' });

    return NextResponse.json({
      success: true,
      ok: false,
      message: 'That is not the master card or a Super Admin access card.',
    });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
