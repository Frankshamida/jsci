import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import bcrypt from 'bcryptjs';

// POST { userId, email, newPassword } - a first password for an account made
// with Google, so it can also sign in with email.
//
// Only for an account that has NO password yet, and only for the account
// asking (its id and email must belong together). It used to set a password
// on any account linked to Google - overwriting one that already had a
// password - for anybody who sent the email address.

export async function POST(request) {
  try {
    const { userId, email, newPassword } = await request.json();
    const address = String(email || '').trim().toLowerCase();

    if (!userId || !address || !newPassword) {
      return NextResponse.json({ success: false, message: 'Please sign in again, then set your password.' }, { status: 400 });
    }
    if (String(newPassword).length < 8) {
      return NextResponse.json({ success: false, message: 'Password must be at least 8 characters' }, { status: 400 });
    }

    const { data: user } = await supabase
      .from('users')
      .select('id, email, password, is_active')
      .eq('id', String(userId))
      .maybeSingle();

    if (!user || user.is_active === false || String(user.email || '').toLowerCase() !== address) {
      return NextResponse.json({ success: false, message: 'Please sign in again, then set your password.' }, { status: 403 });
    }
    if (user.password !== 'GOOGLE_AUTH') {
      return NextResponse.json({ success: false, message: 'This account already has a password. Change it with your current password instead.' }, { status: 400 });
    }

    const hashedPassword = await bcrypt.hash(String(newPassword), 12);
    const { error } = await supabase.from('users').update({ password: hashedPassword }).eq('id', user.id);
    if (error) {
      return NextResponse.json({ success: false, message: 'Error setting password' }, { status: 500 });
    }
    return NextResponse.json({ success: true, message: 'Password created successfully! You can now log in with your email and password.' });
  } catch (error) {
    console.error('Set password error:', error);
    return NextResponse.json({ success: false, message: 'Something went wrong. Please try again.' }, { status: 500 });
  }
}
