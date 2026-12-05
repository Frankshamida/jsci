import { NextResponse } from 'next/server';
import { actorIdOf, denied, requireRole } from '@/lib/actor';
import { limit } from '@/lib/rateLimiter';
import { checkAlerts, forecast, readAlerts, readHistory, readUsage, saveAlerts } from '@/lib/cloudUsageServer';

export const dynamic = 'force-dynamic';
// Every read fresh. On its own, force-dynamic does not stop Next 14 from
// keeping the database reads of a GET-only route in its data cache for good.
export const revalidate = 0;

// ============================================================
// Cloudinary Usage (Super Admin).
// GET ?actorId=&history=1&fresh=1
//   -> { ...usage, history?: { ready, rows }, forecast?, alerts? }
// PUT { actorId, at75, at90 }   the warning settings
//
// Cloudinary's Admin API is limited to ~500 calls an hour on the free plan,
// and usage moves slowly: every caller is served from one read every 5
// minutes (lib/cloudUsageServer). "Check again" (fresh=1) skips that copy, a
// few times an hour at most.
// ============================================================

const fail = (error) => NextResponse.json(
  { success: false, message: error.message || 'Unexpected error' },
  { status: error.status && error.status < 600 ? error.status : 500 },
);

export async function GET(request) {
  try {
    const gate = await requireRole(actorIdOf(request), ['Super Admin']);
    if (gate.error) return denied(gate);
    const { searchParams } = new URL(request.url);
    let fresh = searchParams.get('fresh') === '1';
    if (fresh) fresh = (await limit(`cloud-fresh:${gate.user.id}`, 12, 60 * 60 * 1000)).allowed;
    const usage = await readUsage({ fresh });
    // The 75% / 90% warnings go out from whichever read crosses the line.
    await checkAlerts(usage).catch((e) => console.error('Cloudinary alerts:', e?.message || e));
    const data = { ...usage };
    if (searchParams.get('history') === '1') {
      const [history, alerts] = await Promise.all([readHistory(120), readAlerts()]);
      data.history = history;
      data.forecast = forecast(history.rows, usage);
      data.alerts = { at75: alerts.at75 !== false, at90: alerts.at90 !== false };
    }
    return NextResponse.json({ success: true, data }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return fail(error);
  }
}

export async function PUT(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const gate = await requireRole(actorIdOf(request, body), ['Super Admin']);
    if (gate.error) return denied(gate);
    const alerts = await saveAlerts({ at75: body.at75, at90: body.at90 }, gate.user.id);
    return NextResponse.json({ success: true, data: alerts });
  } catch (error) {
    return fail(error);
  }
}
