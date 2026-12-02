import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { limit, clientIp } from '@/lib/rateLimiter';
import { isPassToken } from '@/lib/eventPass';
import { bookingOf, emailPasses, passByCode, passByToken } from '@/lib/eventPassServer';

// The Event Pass, for anybody holding one - no account.
//
//   GET  ?token=7F3K2P9QX4M8C2RT       the pass in the QR
//   POST { code, lastName }            the printed code, when the pass is lost
//   POST { action: 'email', token }    send the pass to the email on it again
//
// Shows only what the holder needs (lib/eventPassServer shapePass). A typed
// code is guessed far more easily than a token, so it also needs the last name
// and is held to a few tries per address.

export const dynamic = 'force-dynamic';

const ok = (data) => NextResponse.json({ success: true, data }, { headers: { 'Cache-Control': 'no-store' } });
const fail = (message, status) => NextResponse.json({ success: false, message }, { status, headers: { 'Cache-Control': 'no-store' } });
const NOT_FOUND = "We couldn't find that registration. It may have been cancelled, or this isn't one of our event passes.";

export async function GET(request) {
  const token = String(new URL(request.url).searchParams.get('token') || '').toUpperCase();
  if (!isPassToken(token)) return fail(NOT_FOUND, 404);
  try {
    const pass = await passByToken(token);
    return pass ? ok(pass) : fail(NOT_FOUND, 404);
  } catch {
    return fail('Something went wrong. Please try again.', 500);
  }
}

export async function POST(request) {
  let body;
  try { body = await request.json(); } catch { return fail('Bad request', 400); }
  const ip = clientIp(request);

  if (body?.action === 'email') {
    const token = String(body.token || '').toUpperCase();
    if (!isPassToken(token)) return fail(NOT_FOUND, 404);
    const gate = await limit(`pass-email:${token}`, 3, 60 * 60 * 1000, { shared: true });
    if (!gate.allowed) return fail('It was sent a few times already. Please check your inbox and spam folder.', 429);
    const { data: reg } = await supabaseAdmin.from('event_registrations').select('*').eq('pass_token', token).maybeSingle();
    if (!reg || reg.deleted_at || reg.status === 'cancelled') return fail(NOT_FOUND, 404);
    const sent = await emailPasses(await bookingOf(reg), 'received', 6000);
    return sent.sent
      ? NextResponse.json({ success: true, message: `Sent to ${sent.to}.` })
      : fail(sent.reason || 'The email could not be sent.', 503);
  }

  const gate = await limit(`pass-code:${ip}`, 12, 10 * 60 * 1000, { shared: true });
  if (!gate.allowed) return fail('Too many tries. Please wait a few minutes and try again.', 429);
  try {
    const pass = await passByCode(body?.code, body?.lastName);
    return pass ? ok(pass) : fail("We couldn't find a registration with that code and last name. Check both and try again.", 404);
  } catch {
    return fail('Something went wrong. Please try again.', 500);
  }
}
