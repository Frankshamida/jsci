import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { requireRole } from '@/lib/actor';
import { JOY_MIGRATION_NOTE, joyTablesMissing } from '@/lib/joyAiServer';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

const DAY = 86400000;

// GET ?actorId= - Dashboard > Joy AI > Overview, for an Admin or the Super
// Admin: questions this week and last, how many Joy answered from the
// church's documents, the questions waiting in Unanswered, the documents on,
// and which documents she used most in the last 30 days (also each
// document's own count, for Knowledge). From joy_questions, which keeps no
// words and no names.
export async function GET(request) {
  const who = await requireRole(new URL(request.url).searchParams.get('actorId'), ['Admin']);
  if (who.error) return NextResponse.json({ success: false, message: who.error }, { status: who.status });

  const now = Date.now();
  const iso = (ms) => new Date(ms).toISOString();
  try {
    const [qs, open, docs] = await Promise.all([
      supabaseAdmin.from('joy_questions').select('asked_at, doc_ids, unsure, place')
        .gte('asked_at', iso(now - 30 * DAY)).order('asked_at', { ascending: false }).limit(20000),
      supabaseAdmin.from('joy_unanswered').select('id', { count: 'exact', head: true }).eq('status', 'open'),
      supabaseAdmin.from('joy_knowledge_docs').select('id, title, is_active, chunk_count'),
    ]);
    if (qs.error) throw qs.error;
    if (open.error) throw open.error;

    const rows = qs.data || [];
    const at = (r) => new Date(r.asked_at).getTime();
    const week = rows.filter((r) => at(r) >= now - 7 * DAY);
    const lastWeek = rows.filter((r) => at(r) < now - 7 * DAY && at(r) >= now - 14 * DAY);
    const fromDocs = (list) => (list.length ? Math.round((list.filter((r) => (r.doc_ids || []).length).length / list.length) * 100) : null);
    const uses = {};
    rows.forEach((r) => (r.doc_ids || []).forEach((id) => { uses[id] = (uses[id] || 0) + 1; }));
    const docList = docs.data || [];
    const titles = new Map(docList.map((d) => [d.id, d.title]));
    const top = Object.entries(uses).filter(([id]) => titles.has(id)).sort((a, b) => b[1] - a[1]).slice(0, 6)
      .map(([id, n]) => ({ id, title: titles.get(id), uses: n }));
    const on = docList.filter((d) => d.is_active);

    // Counts older than four months are not needed for anything.
    if (Math.random() < 0.05) await supabaseAdmin.from('joy_questions').delete().lt('asked_at', iso(now - 120 * DAY));

    return NextResponse.json({
      success: true,
      data: {
        week: week.length,
        lastWeek: lastWeek.length,
        fromDocs: fromDocs(week),
        fromDocsLast: fromDocs(lastWeek),
        unsureWeek: week.filter((r) => r.unsure).length,
        open: open.count || 0,
        docsOn: on.length,
        docsTotal: docList.length,
        sections: on.reduce((n, d) => n + (d.chunk_count || 0), 0),
        top,
        uses,
        month: rows.length,
        docs: docList.map((d) => ({ id: d.id, title: d.title, is_active: d.is_active })),
      },
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    if (joyTablesMissing(error)) return NextResponse.json({ success: true, data: null, setup: JOY_MIGRATION_NOTE });
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
