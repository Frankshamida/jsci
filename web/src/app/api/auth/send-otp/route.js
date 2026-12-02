import { NextResponse } from 'next/server';
import { limit, tooManyRequests } from '@/lib/rateLimiter';
import { supabaseAdmin as supabase } from '@/lib/supabase';
import { CODE_MINUTES, codeHash, newResetCode, resetEmailReady, sendResetCode } from '@/lib/resetCode';
// password_resets has RLS on and no policies (supabase/migrations/security_lints.sql):
// only the server's service-role client can read or write it.

// POST { email } - email a password reset code (lib/resetCode.js).
//
// The code never comes back in this answer, and the answer is the same
// whether or not the email has an account, so the page cannot be used to
// find out who is registered.

const SENT = `If that email has an account, a 6-digit code is on its way. It works for ${CODE_MINUTES} minutes.`;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request) {
  try {
    const { email } = await request.json();
    const address = String(email || '').trim().toLowerCase();
    if (!EMAIL.test(address)) {
      return NextResponse.json({ success: false, message: 'Please enter a valid email address' }, { status: 400 });
    }

    const attempt = await limit(`send-otp:${address}`, 3, 10 * 60 * 1000, { shared: true });
    if (!attempt.allowed) {
      return tooManyRequests(attempt.retryAfterSec, 'A code was sent recently. Please check your email or wait a few minutes before asking for another.');
    }

    if (!resetEmailReady()) {
      return NextResponse.json({ success: false, message: 'Password reset by email is not set up yet. Please contact the church office.' }, { status: 503 });
    }

    const { data: user } = await supabase
      .from('users')
      .select('id, firstname, email, is_active')
      .eq('email', address)
      .maybeSingle();
    // No account, or one that is switched off: the same answer, and nothing sent.
    if (!user || user.is_active === false) return NextResponse.json({ success: true, message: SENT });

    const code = newResetCode();
    await supabase.from('password_resets').delete().eq('email', address);
    const { error: insertError } = await supabase.from('password_resets').insert({
      email: address,
      otp: codeHash(address, code),
      expires_at: new Date(Date.now() + CODE_MINUTES * 60 * 1000).toISOString(),
    });
    if (insertError) {
      console.error('Error storing reset code:', insertError.message);
      return NextResponse.json({ success: false, message: 'Something went wrong. Please try again.' }, { status: 500 });
    }

    const sent = await sendResetCode({ ...user, email: address }, code);
    if (!sent.sent) {
      console.error('Reset code email failed:', sent.reason);
      await supabase.from('password_resets').delete().eq('email', address);
      return NextResponse.json({ success: false, message: 'The email could not be sent right now. Please try again in a minute.' }, { status: 502 });
    }
    return NextResponse.json({ success: true, message: SENT });
  } catch (error) {
    console.error('Send reset code error:', error);
    return NextResponse.json({ success: false, message: 'Something went wrong. Please try again.' }, { status: 500 });
  }
}
