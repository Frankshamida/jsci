import { NextResponse } from 'next/server';
import { clientIp, limit, tooManyRequests } from '@/lib/rateLimiter';
import { groqConfigured } from '@/lib/groq';
import { BIBLE_BOOKS, versionOf } from '@/lib/bible';
import { aiChapter, exactChapter, requireReader } from '@/lib/bibleServer';

export const dynamic = 'force-dynamic';

// ============================================================
// /api/bible/chapter - the text of one chapter for the Bible Reader
//   GET ?book=John&chapter=3&version=KJV&actorId=..
//   -> { success, book, chapter, version, exact, verses: [{ v, t }] }
// exact: true for the public-domain editions (word for word), false for the
// versions the AI writes out (see lib/bibleServer).
// ============================================================

const bad = (message, status = 400) => NextResponse.json({ success: false, message }, { status });

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const hit = BIBLE_BOOKS.find(([b]) => b === searchParams.get('book'));
    const chapter = Number(searchParams.get('chapter'));
    if (!hit || !Number.isInteger(chapter) || chapter < 1 || chapter > hit[1]) return bad('That chapter does not exist.');
    const version = versionOf(searchParams.get('version'));

    const who = await requireReader(searchParams.get('actorId'));
    if (who.error) return bad(who.error, who.status);

    const rate = await limit(`bible:chapter:${who.user.id || clientIp(request)}`, 40, 60 * 1000);
    if (!rate.allowed) return tooManyRequests(rate.retryAfterSec, 'That is a lot of chapters at once. Please wait a moment.');

    if (version.source === 'api') {
      const verses = await exactChapter(hit[0], chapter, version.api);
      return NextResponse.json({ success: true, book: hit[0], chapter, version: version.id, exact: true, verses });
    }

    if (!groqConfigured()) return bad('This version needs the AI, which is not set up on this server. Please choose KJV, BSB, WEB or Tagalog.', 503);
    const ai = await limit('ai:chat:global', Number(process.env.AI_CHAT_GLOBAL_PER_MIN) || 30, 60 * 1000, { shared: true });
    if (!ai.allowed) return tooManyRequests(ai.retryAfterSec, 'The AI is very busy right now. Please try again in a minute, or choose KJV, BSB, WEB or Tagalog.');
    const verses = await aiChapter(hit[0], chapter, version.id);
    return NextResponse.json({ success: true, book: hit[0], chapter, version: version.id, exact: false, verses });
  } catch (error) {
    return bad(error.message || 'The chapter could not be loaded.', 502);
  }
}
