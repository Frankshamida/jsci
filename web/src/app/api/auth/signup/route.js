import { NextResponse } from 'next/server';
import { sessionUser } from '@/lib/authUser';
import { supabase } from '@/lib/supabase';
import bcrypt from 'bcryptjs';
import { formatAccountName } from '@/lib/eventFormat';
import { accountWithName, nameTakenForSelf } from '@/lib/nameClash';

const SERVER_TROUBLE = 'We couldn’t make your account just now. Nothing was saved. Please try again in a minute.';

export async function POST(request) {
  try {
    const body = await request.json();
    const { firstname, lastname, birthdate, email, password } = body;

    // Validate required fields
    if (!firstname || !lastname || !email || !password) {
      return NextResponse.json({ success: false, message: 'All required fields must be filled', code: 'MISSING' }, { status: 400 });
    }

    // Validate email format
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ success: false, message: 'Please enter a valid email address', field: 'email' }, { status: 400 });
    }

    if (password.length < 8) {
      return NextResponse.json({ success: false, message: 'Password must be at least 8 characters', field: 'password' }, { status: 400 });
    }

    // Check if email already exists
    const { data: existing } = await supabase
      .from('users')
      .select('id')
      .eq('email', email.trim().toLowerCase())
      .single();

    if (existing) {
      return NextResponse.json({ success: false, message: 'Email already registered. Please use another or login.', code: 'EMAIL_TAKEN', field: 'email' }, { status: 409 });
    }

    // One full name, one account: lineups record people by name.
    const name = formatAccountName(firstname, lastname);
    const twin = await accountWithName(name.firstname, name.lastname);
    if (twin) return NextResponse.json({ success: false, message: nameTakenForSelf(twin), code: 'NAME_TAKEN', field: 'name' }, { status: 409 });

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 12);

    // Insert new user
    const { data: newUser, error } = await supabase
      .from('users')
      .insert({
        // "frank DwEEZel gomez" is saved as "Frank Dweezel Gomez"
        ...name,
        birthdate: birthdate || null,
        ministry: null,
        email: email.trim().toLowerCase(),
        password: hashedPassword,
        role: 'Guest',
        security_question: 'N/A',
        security_answer: 'N/A',
        status: 'Unverified',
      })
      .select()
      .single();

    if (error) {
      console.error('Supabase insert error:', error);
      // The person never sees the database's words; the log keeps them.
      return NextResponse.json({ success: false, message: SERVER_TROUBLE, code: 'SERVER' }, { status: 500 });
    }

    // Signed in from here: the password was typed a moment ago, so asking for
    // it again on the login page only lost people (and where they were going).
    await supabase.from('users').update({ last_login: new Date().toISOString() }).eq('id', newUser.id);
    return NextResponse.json({
      success: true,
      message: 'Account created successfully!',
      data: { memberId: newUser.member_id },
      user: sessionUser(newUser),
    });
  } catch (error) {
    console.error('Signup error:', error);
    return NextResponse.json({ success: false, message: SERVER_TROUBLE, code: 'SERVER' }, { status: 500 });
  }
}
