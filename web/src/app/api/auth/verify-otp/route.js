import { NextResponse } from 'next/server';
import { limit, tooManyRequests } from '@/lib/rateLimiter';
import { supabaseAdmin as supabase } from '@/lib/supabase';
import { codeMatches } from '@/lib/resetCode';
// password_resets has RLS on and no policies (supabase/migrations/security_lints.sql):
// only the server's service-role client can read or write it.

export async function POST(request) {
  try {
    const { email, otp } = await request.json();

    if (!email || !otp) {
      return NextResponse.json({ success: false, message: 'Email and OTP are required' }, { status: 400 });
    }

    // A 6-digit code is guessable without this.
    const attempt = await limit(`verify-otp:${String(email).trim().toLowerCase()}`, 5, 10 * 60 * 1000, { shared: true });
    if (!attempt.allowed) {
      return tooManyRequests(attempt.retryAfterSec, 'Too many wrong codes. Please wait a few minutes and request a new one.');
    }

    // The table keeps only the code's fingerprint (lib/resetCode.js).
    const address = String(email).trim().toLowerCase();
    const { data: resetRecord } = await supabase
      .from('password_resets')
      .select('id, otp, expires_at')
      .eq('email', address)
      .maybeSingle();

    if (!resetRecord || !codeMatches(resetRecord.otp, address, otp)) {
      return NextResponse.json({ success: false, message: 'Invalid OTP code' }, { status: 401 });
    }

    // Check expiration
    if (new Date(resetRecord.expires_at) < new Date()) {
      // Clean up expired OTP
      await supabase.from('password_resets').delete().eq('id', resetRecord.id);
      return NextResponse.json({ success: false, message: 'OTP has expired. Please request a new one.' }, { status: 401 });
    }

    return NextResponse.json({ success: true, message: 'OTP verified successfully' });
  } catch (error) {
    console.error('Verify OTP error:', error);
    return NextResponse.json({ success: false, message: 'Server error: ' + error.message }, { status: 500 });
  }
}
