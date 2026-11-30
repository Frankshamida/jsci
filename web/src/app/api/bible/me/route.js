import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { BIBLE_BOOKS, HIGHLIGHT_COLORS, NOTE_MAX, versionOf } from '@/lib/bible';
import { manilaToday, requireReader } from '@/lib/bibleServer';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

// ============================================================
// /api/bible/me - one member's own Bible Reader data
//   GET  ?actorId=..&book=John&chapter=3
//        -> { success, ready, marks: [{ verse, color, note, bookmarked }],
//             read, readChapters (of this book), progress: { book, chapter, version } | null,
//             streak, readToday }
//   POST { actorId, action: 'mark', book, chapter, verses: [16, 17],
//          color?: 'y'|'g'|'b'|'p'|null, note?: string|null, bookmarked?: bool }
//   POST { actorId, action: 'read', book, chapter, done: bool }
//   POST { actorId, action: 'position', book, chapter, version }
// Every POST answers with the same shape as GET, for that chapter.
// ready: false until supabase/migrations/bible_reader.sql has been run; the
// reader then still works, it just cannot keep anything.
// ============================================================

const bad = (message, status = 400) => NextResponse.json({ success: false, message }, { status });
const tableMissing = (error) => !!error && (error.code === '42P01' || error.code === 'PGRST205'
  || /bible_(marks|reading_log|reading_days|progress)/.test(String(error.message || '')));
const NOT_READY = { success: true, ready: false, marks: [], read: false, readChapters: [], progress: null, streak: 0, readToday: false };

const chapterOf = (book, chapter) => {
  const hit = BIBLE_BOOKS.find(([b]) => b === book);
  const n = Number(chapter);
  return hit && Number.isInteger(n) && n >= 1 && n <= hit[1] ? { book: hit[0], chapter: n } : null;
};

// Days in a row with some reading, ending today (or yesterday, so a streak is
// not lost before today's reading is done).
function streakOf(days, today) {
  const set = new Set(days);
  const step = (ymd, n) => { const d = new Date(`${ymd}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  let cursor = set.has(today) ? today : step(today, -1);
  let n = 0;
  while (set.has(cursor)) { n += 1; cursor = step(cursor, -1); }
  return n;
}

async function stateFor(userId, at) {
  const today = manilaToday();
  const [marks, read, progress, days] = await Promise.all([
    supabaseAdmin.from('bible_marks').select('verse, color, note, bookmarked').eq('user_id', userId).eq('book', at.book).eq('chapter', at.chapter),
    supabaseAdmin.from('bible_reading_log').select('chapter').eq('user_id', userId).eq('book', at.book),
    supabaseAdmin.from('bible_progress').select('book, chapter, version').eq('user_id', userId).maybeSingle(),
    supabaseAdmin.from('bible_reading_days').select('day').eq('user_id', userId).order('day', { ascending: false }).limit(400),
  ]);
  const failed = [marks, read, progress, days].find((r) => r.error);
  if (failed) {
    if (tableMissing(failed.error)) return NOT_READY;
    throw new Error(failed.error.message);
  }
  const dayList = (days.data || []).map((d) => String(d.day).slice(0, 10));
  const readChapters = (read.data || []).map((r) => r.chapter).sort((a, b) => a - b);
  return {
    success: true,
    ready: true,
    marks: (marks.data || []).map((m) => ({ verse: m.verse, color: m.color, note: m.note || '', bookmarked: !!m.bookmarked })),
    read: readChapters.includes(at.chapter),
    readChapters,
    progress: progress.data || null,
    streak: streakOf(dayList, today),
    readToday: dayList[0] === today,
  };
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const at = chapterOf(searchParams.get('book'), searchParams.get('chapter'));
    if (!at) return bad('That chapter does not exist.');
    const who = await requireReader(searchParams.get('actorId'));
    if (who.error) return bad(who.error, who.status);
    return NextResponse.json(await stateFor(who.user.id, at));
  } catch (error) {
    return bad(error.message || 'Could not load your Bible notes.', 500);
  }
}

export async function POST(request) {
  try {
    const body = await request.json().catch(() => null);
    const at = chapterOf(body?.book, body?.chapter);
    if (!at) return bad('That chapter does not exist.');
    const who = await requireReader(body?.actorId);
    if (who.error) return bad(who.error, who.status);
    const userId = who.user.id;
    const now = new Date().toISOString();

    if (body.action === 'mark') {
      const verses = [...new Set((Array.isArray(body.verses) ? body.verses : []).map(Number))]
        .filter((n) => Number.isInteger(n) && n >= 1 && n <= 200).slice(0, 200);
      if (!verses.length) return bad('Choose a verse first.');
      if ('color' in body && body.color !== null && !HIGHLIGHT_COLORS.includes(body.color)) return bad('Unknown highlight colour.');

      const { data: existing, error: readErr } = await supabaseAdmin.from('bible_marks')
        .select('verse, color, note, bookmarked')
        .eq('user_id', userId).eq('book', at.book).eq('chapter', at.chapter).in('verse', verses);
      if (readErr) return tableMissing(readErr) ? NextResponse.json(NOT_READY) : bad(readErr.message, 500);
      const had = new Map((existing || []).map((m) => [m.verse, m]));

      const keep = [];
      const drop = [];
      verses.forEach((verse) => {
        const old = had.get(verse) || {};
        const row = {
          user_id: userId, book: at.book, chapter: at.chapter, verse, updated_at: now,
          color: 'color' in body ? body.color : (old.color || null),
          note: 'note' in body ? (String(body.note || '').trim().slice(0, NOTE_MAX) || null) : (old.note || null),
          bookmarked: 'bookmarked' in body ? !!body.bookmarked : !!old.bookmarked,
        };
        if (row.color || row.note || row.bookmarked) keep.push(row); else if (had.has(verse)) drop.push(verse);
      });
      if (keep.length) {
        const { error } = await supabaseAdmin.from('bible_marks').upsert(keep, { onConflict: 'user_id,book,chapter,verse' });
        if (error) return tableMissing(error) ? NextResponse.json(NOT_READY) : bad(error.message, 500);
      }
      if (drop.length) {
        const { error } = await supabaseAdmin.from('bible_marks').delete()
          .eq('user_id', userId).eq('book', at.book).eq('chapter', at.chapter).in('verse', drop);
        if (error) return bad(error.message, 500);
      }
    } else if (body.action === 'read') {
      if (body.done) {
        const today = manilaToday();
        const log = await supabaseAdmin.from('bible_reading_log')
          .upsert({ user_id: userId, book: at.book, chapter: at.chapter, read_on: today }, { onConflict: 'user_id,book,chapter' });
        if (log.error) return tableMissing(log.error) ? NextResponse.json(NOT_READY) : bad(log.error.message, 500);
        const day = await supabaseAdmin.from('bible_reading_days')
          .upsert({ user_id: userId, day: today, chapters: 1 }, { onConflict: 'user_id,day', ignoreDuplicates: true });
        if (day.error) return bad(day.error.message, 500);
      } else {
        const { error } = await supabaseAdmin.from('bible_reading_log').delete()
          .eq('user_id', userId).eq('book', at.book).eq('chapter', at.chapter);
        if (error) return tableMissing(error) ? NextResponse.json(NOT_READY) : bad(error.message, 500);
      }
    } else if (body.action === 'position') {
      const { error } = await supabaseAdmin.from('bible_progress').upsert({
        user_id: userId, book: at.book, chapter: at.chapter, version: versionOf(body.version).id, updated_at: now,
      }, { onConflict: 'user_id' });
      if (error) return tableMissing(error) ? NextResponse.json(NOT_READY) : bad(error.message, 500);
    } else {
      return bad('Unknown action.');
    }

    return NextResponse.json(await stateFor(userId, at));
  } catch (error) {
    return bad(error.message || 'Could not save that.', 500);
  }
}
