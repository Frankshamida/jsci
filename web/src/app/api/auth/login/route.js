import { NextResponse } from 'next/server';
import { sessionUser } from '@/lib/authUser';
import { limit, tooManyRequests } from '@/lib/rateLimiter';
import { supabase } from '@/lib/supabase';
import bcrypt from 'bcryptjs';

export async function POST(request) {
  try {
    const { email, password } = await request.json();

    if (!email || !password) {
      return NextResponse.json({ success: false, message: 'Email and password are required' }, { status: 400 });
    }

    // Per-account, across every IP: stops password guessing even when the
    // attacker rotates addresses. Checked before bcrypt, which is the costly part.
    const attempt = await limit(`login:${String(email).trim().toLowerCase()}`, 10, 15 * 60 * 1000, { shared: true });
    if (!attempt.allowed) {
      return tooManyRequests(attempt.retryAfterSec, 'Too many login attempts for this account. Please wait a few minutes and try again.');
    }

    // Find user by email
    const { data: user, error } = await supabase
      .from('users')
      .select('*')
      .eq('email', email.trim().toLowerCase())
      .single();

    if (error || !user) {
      return NextResponse.json({ success: false, message: 'Invalid email or password' }, { status: 401 });
    }

    // Compare password
    const passwordMatch = await bcrypt.compare(password, user.password);
    if (!passwordMatch) {
      return NextResponse.json({ success: false, message: 'Invalid email or password' }, { status: 401 });
    }

    // Check if account is active
    if (user.is_active === false) {
      return NextResponse.json({ success: false, message: 'Account has been deactivated. Contact admin.' }, { status: 403 });
    }

    // Update last login
    await supabase.from('users').update({ last_login: new Date().toISOString() }).eq('id', user.id);

    // Return user data (without password)
    const userData = sessionUser(user);

    return NextResponse.json({ success: true, data: userData });
  } catch (error) {
    console.error('Login error:', error);
    // Logged above; the person never sees the server's own words.
    return NextResponse.json({ success: false, message: 'We couldn’t sign you in just now. Please try again in a minute.' }, { status: 500 });
  }
}
