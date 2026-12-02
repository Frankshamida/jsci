import { supabaseAdmin } from '@/lib/supabase';

// The one way a meal is written down. SERVER ONLY.
//
// Two routes hand meals out - the Meals Counter in the dashboard
// (api/events/claims) and the meals name screen scanning on its own
// (api/rfid/station) - and they used to write them two different ways: one
// replaced an existing lunch with a new timestamp, the other refused it. The
// same card at both counters could get two different answers. Both now come
// through here, so there is one rule:
//
//   the attendee must be checked in for THAT day (Day 2 lunch is not owed to
//   somebody who only came on Day 1), and a meal already on the record stays
//   as it was - the time it was first served is never overwritten.
//
// Written ON CONFLICT DO NOTHING, so the write itself says whether the meal
// was already taken: two taps of one card can never be two lunches.
//
// Returns { result: 'served' | 'already' | 'blocked', claimedAt, claimedBy }.
// Throws on a database error, with the missing-migration case named.

export const MEALS = ['lunch', 'dinner'];

export async function serveMeal({ registrationId, eventId, meal, dayNumber, actorId }) {
  const { data: here, error: hereError } = await supabaseAdmin
    .from('event_day_attendance')
    .select('day_number')
    .eq('registration_id', registrationId)
    .eq('day_number', dayNumber)
    .limit(1);
  if (hereError) {
    throw new Error(/event_day_attendance/i.test(hereError.message || '')
      ? 'Per-day attendance is not set up yet — run supabase/migrations/event_day_attendance.sql, then try again.'
      : hereError.message);
  }
  if (!here || here.length === 0) return { result: 'blocked', claimedAt: null, claimedBy: null };

  const { data: wrote, error } = await supabaseAdmin
    .from('event_claims')
    .upsert([{
      registration_id: registrationId,
      event_id: eventId,
      kind: meal,
      day_number: dayNumber,
      claimed_by: actorId || null,
      claimed_at: new Date().toISOString(),
      items: [],
    }], { onConflict: 'registration_id,kind,day_number', ignoreDuplicates: true })
    .select('claimed_at, claimed_by');
  if (error) throw error;
  if (wrote && wrote.length > 0) {
    return { result: 'served', claimedAt: wrote[0].claimed_at, claimedBy: wrote[0].claimed_by };
  }

  // Already on the record: when, and by whom, so the desk can say so.
  const { data: had } = await supabaseAdmin
    .from('event_claims')
    .select('claimed_at, claimed_by')
    .eq('registration_id', registrationId)
    .eq('kind', meal)
    .eq('day_number', dayNumber)
    .maybeSingle();
  return { result: 'already', claimedAt: had?.claimed_at || null, claimedBy: had?.claimed_by || null };
}
