import { NextResponse } from 'next/server';
import { clientIp, limit, tooManyRequests } from '@/lib/rateLimiter';
import { parseReference, versionOf } from '@/lib/bible';
import { exactPassage, requireReader } from '@/lib/bibleServer';

export const dynamic = 'force-dynamic';

// ============================================================
// /api/community/verse - a verse for a Verse post, word for word (KJV)
//   GET ?ref=John 3:16&actorId=.. -> { success, ref, text }
// ============================================================

const bad = (message, status = 400) => NextResponse.json({ success: false, message }, { status });

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const who = await requireReader(searchParams.get('actorId'));
    if (who.error) return bad(who.error, who.status);
    const rate = await limit(`hub:verse:${who.user.id || clientIp(request)}`, 30, 60 * 1000);
    if (!rate.allowed) return tooManyRequests(rate.retryAfterSec, 'Please wait a moment before looking up another verse.');

    const r = parseReference(searchParams.get('ref'));
    if (!r || !r.verse) return bad('Type a verse like John 3:16 or Psalm 23:1-3.');
    const ref = `${r.book === 'Psalms' ? 'Psalm' : r.book} ${r.chapter}:${r.verse}${r.to && r.to > r.verse ? `-${Math.min(r.to, r.verse + 5)}` : ''}`;
    const text = await exactPassage(ref, versionOf('KJV').api);
    if (!text) return bad('That verse was not found.', 404);
    return NextResponse.json({ success: true, ref, version: 'KJV', text });
  } catch (e) {
    console.error('[community/verse]', e?.message);
    return bad('The verse could not be loaded. Please try again.', 500);
  }
}
