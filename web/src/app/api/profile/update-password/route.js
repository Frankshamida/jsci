import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { limit, tooManyRequests } from '@/lib/rateLimiter';
import bcrypt from 'bcryptjs';

// POST { email, currentPassword, newPassword } - change your own password.
//
// The current password is checked HERE, in the same request. It used to be
// checked only by a separate call the page made first, so this route would
// change any account's password for anybody who sent its email address.

export async function POST(request) {
  try {
    const { email, currentPassword, newPassword } = await request.json();
    const address = String(email || '').trim().toLowerCase();

    if (!address || !currentPassword || !newPassword) {
      return NextResponse.json({ success: false, message: 'Your current and new passwords are both needed.' }, { status: 400 });
    }
    if (String(newPassword).length < 8) {
      return NextResponse.json({ success: false, message: 'Password must be at least 8 characters' }, { status: 400 });
    }

    const attempt = await limit(`update-password:${address}`, 10, 15 * 60 * 1000, { shared: true });
    if (!attempt.allowed) return tooManyRequests(attempt.retryAfterSec, 'Too many tries. Please wait a few minutes and try again.');

    const { data: user } = await supabase.from('users').select('id, password, is_active').eq('email', address).maybeSingle();
    const ok = !!user && user.is_active !== false && user.password && user.password !== 'GOOGLE_AUTH'
      && await bcrypt.compare(String(currentPassword), user.password);
    if (!ok) {
      return NextResponse.json({ success: false, message: 'Your current password is not right.' }, { status: 401 });
    }

    const hashedPassword = await bcrypt.hash(String(newPassword), 12);
    const { error } = await supabase.from('users').update({ password: hashedPassword }).eq('id', user.id);
    if (error) {
      return NextResponse.json({ success: false, message: 'Error updating password' }, { status: 500 });
    }
    return NextResponse.json({ success: true, message: 'Password updated successfully!' });
  } catch (error) {
    console.error('Update password error:', error);
    return NextResponse.json({ success: false, message: 'Something went wrong. Please try again.' }, { status: 500 });
  }
}
