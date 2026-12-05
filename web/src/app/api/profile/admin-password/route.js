import { NextResponse } from 'next/server';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { supabaseAdmin } from '@/lib/supabase';
import { actorIdOf, denied, requireRole } from '@/lib/actor';
import { limit, tooManyRequests } from '@/lib/rateLimiter';

// The access password that opens Permissions Control - the Super Admin's own,
// for their own account only (List of Modules G1, G2: Super Admin only).
//
//   POST { userId, actorId, password }   set or change it
//   PUT  { userId, actorId, password }   check it
//   GET  ?userId=&actorId=               is one set?
//
// Kept as a bcrypt hash. Passwords saved before were plain SHA-256: they still
// work, and are re-saved as bcrypt the first time they are typed correctly.

const isOldHash = (v) => /^[0-9a-f]{64}$/.test(String(v || ''));
const sha256 = (v) => crypto.createHash('sha256').update(String(v)).digest('hex');

// The caller must be signed in as the Super Admin, and asking about their own
// account.
async function self(request, body, userId) {
  const gate = await requireRole(actorIdOf(request, body), ['Super Admin']);
  if (gate.error) return gate;
  if (!userId || String(gate.user.id) !== String(userId)) return { error: 'You can only manage your own access password.', status: 403 };
  return gate;
}

export async function POST(request) {
  try {
    const body = await request.json();
    const { userId, password } = body;
    const gate = await self(request, body, userId);
    if (gate.error) return denied(gate);
    if (!password || String(password).length < 6) {
      return NextResponse.json({ success: false, message: 'Use at least 6 characters for the access password.' }, { status: 400 });
    }
    const { error } = await supabaseAdmin.from('users')
      .update({ admin_access_password: await bcrypt.hash(String(password), 12) }).eq('id', userId);
    if (error) throw error;
    return NextResponse.json({ success: true, message: 'Admin access password set successfully' });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function PUT(request) {
  try {
    const body = await request.json();
    const { userId, password } = body;
    const gate = await self(request, body, userId);
    if (gate.error) return denied(gate);
    if (!password) return NextResponse.json({ success: false, message: 'Please enter your access password' }, { status: 400 });

    const attempt = await limit(`admin-access:${userId}`, 8, 15 * 60 * 1000, { shared: true });
    if (!attempt.allowed) return tooManyRequests(attempt.retryAfterSec, 'Too many tries. Please wait a few minutes.');

    const { data, error } = await supabaseAdmin.from('users').select('admin_access_password').eq('id', userId).single();
    if (error) throw error;
    const stored = data?.admin_access_password;
    if (!stored) {
      return NextResponse.json({ success: false, message: 'No admin access password set. Please set one in My Profile first.', noPassword: true }, { status: 403 });
    }

    const ok = isOldHash(stored)
      ? crypto.timingSafeEqual(Buffer.from(stored), Buffer.from(sha256(password)))
      : await bcrypt.compare(String(password), stored);
    if (!ok) return NextResponse.json({ success: false, message: 'Incorrect password' }, { status: 401 });

    // An old SHA-256 hash is replaced the moment the right password is known.
    if (isOldHash(stored)) {
      await supabaseAdmin.from('users').update({ admin_access_password: await bcrypt.hash(String(password), 12) }).eq('id', userId);
    }
    return NextResponse.json({ success: true, message: 'Password verified' });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function GET(request) {
  try {
    const userId = new URL(request.url).searchParams.get('userId');
    const gate = await self(request, null, userId);
    if (gate.error) return denied(gate);
    const { data, error } = await supabaseAdmin.from('users').select('admin_access_password').eq('id', userId).single();
    if (error) throw error;
    return NextResponse.json({ success: true, hasPassword: !!data.admin_access_password });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
