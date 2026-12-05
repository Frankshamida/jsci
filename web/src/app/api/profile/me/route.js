import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

// ============================================================
// GET /api/profile/me?userId=..
// The signed-in account as it is now, for the dashboard to keep up with
// changes an Admin makes (a role, a ministry, verification) and to notice an
// account that was deleted. The dashboard used to listen for these over
// Supabase Realtime with the public key; the tables are closed to that key now
// (supabase/migrations/security_rls_lockdown.sql), so it asks here instead,
// every few minutes (POLL_MS.ownAccount).
//
// Only what the dashboard shows of the account itself: never the e-mail,
// password, security answer or anything else stored about it.
//
// The dashboard also sends the e-mail it signed in with (x-account-email,
// a header so it stays out of URLs and logs). When the account's e-mail is no
// longer that one, the account was handed to someone else
// (scripts/reset-staff-account.mjs) and this browser is told to sign out:
// signedOut, and nothing about the account.
// ============================================================

const FIELDS = 'id, firstname, lastname, role, additional_roles, status, is_active, ministry, sub_role, birthdate, life_verse, profile_picture, email';
const NO_STORE = { headers: { 'Cache-Control': 'private, no-store' } };

export async function GET(request) {
  const userId = new URL(request.url).searchParams.get('userId');
  if (!userId) return NextResponse.json({ success: false, message: 'Not signed in.' }, { status: 401 });
  try {
    const { data, error } = await supabaseAdmin.from('users').select(FIELDS).eq('id', String(userId)).maybeSingle();
    if (error) throw error;
    if (!data) return NextResponse.json({ success: true, exists: false }, NO_STORE);
    const { email, ...user } = data;
    const signedInAs = String(request.headers.get('x-account-email') || '').trim().toLowerCase();
    if (signedInAs && signedInAs !== String(email || '').trim().toLowerCase()) {
      return NextResponse.json({ success: true, exists: true, signedOut: true }, NO_STORE);
    }
    return NextResponse.json({ success: true, exists: true, user }, NO_STORE);
  } catch (error) {
    return NextResponse.json({ success: false, message: 'The account could not be checked just now.' }, { status: 500 });
  }
}
