import { NextResponse } from 'next/server';
import { ADMIN_ROLES, actorIdOf, denied, requireRole } from '@/lib/actor';
import { supabase } from '@/lib/supabase';
import { auditRows } from '@/lib/reportsServer';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

// GET - Fetch audit logs (Super Admin)
// ?days=1|7|30|90|365|0 (0 = every day) &limit=  -> { data, more }
// Each row carries actor_name and actor_role, looked up from user_id: many
// routes saved only the id, and those rows used to read "System".
export async function GET(request) {
  try {
    // Checked on the server, not only hidden on the screen (lib/actor.js).
    const gate = await requireRole(actorIdOf(request), ['Super Admin']);
    if (gate.error) return denied(gate);
    const { searchParams } = new URL(request.url);
    const days = searchParams.has('days') ? Math.max(0, Math.min(3660, parseInt(searchParams.get('days'), 10) || 0)) : 30;
    const limit = parseInt(searchParams.get('limit'), 10) || 2000;
    const userId = searchParams.get('userId');
    const action = searchParams.get('action');

    const { rows, more } = await auditRows({ days, limit });
    const data = rows.filter((r) => (!userId || r.user_id === userId) && (!action || r.action === action));
    return NextResponse.json({ success: true, data, more }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

// POST - Log an action
export async function POST(request) {
  try {
    // Checked on the server, not only hidden on the screen (lib/actor.js).
    const gate = await requireRole(actorIdOf(request), ADMIN_ROLES);
    if (gate.error) return denied(gate);
    const { userId, userName, action, resource, resourceId, details } = await request.json();

    const { data, error } = await supabase.from('audit_logs').insert({
      user_id: userId, user_name: userName, action, resource,
      resource_id: resourceId, details: details || {},
    }).select().single();

    if (error) throw error;
    return NextResponse.json({ success: true, data });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
