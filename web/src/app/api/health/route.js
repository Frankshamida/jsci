import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { cached } from '@/lib/serverCache';

// GET /api/health - which parts of the site work right now, for /maintenance.
//
//   db    the database: every page's records, and email sign-in
//         (/api/auth/login checks passwords against it)
//   auth  Supabase Auth, which only "Continue with Google" uses
//
// Says "ok" or "down" and nothing more - no error text, no addresses. Kept for
// 20 seconds, so a page full of people pressing Check again is still one check.

export const dynamic = 'force-dynamic';

const TIMEOUT_MS = 5000;

const withTimeout = (promise) => Promise.race([
  promise,
  new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), TIMEOUT_MS)),
]);

async function databaseState() {
  if (!supabaseAdmin) return 'down';
  try {
    const { error } = await withTimeout(supabaseAdmin.from('events').select('id').limit(1));
    return error ? 'down' : 'ok';
  } catch {
    return 'down';
  }
}

async function authState() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return 'down';
  try {
    const res = await withTimeout(fetch(`${url}/auth/v1/health`, { headers: { apikey: key }, cache: 'no-store' }));
    return res.ok ? 'ok' : 'down';
  } catch {
    return 'down';
  }
}

export async function GET() {
  const data = await cached('health:status', 20_000, async () => {
    const [db, auth] = await Promise.all([databaseState(), authState()]);
    return { db, auth, checkedAt: new Date().toISOString() };
  });
  return NextResponse.json({ success: true, data }, { headers: { 'Cache-Control': 'no-store' } });
}
