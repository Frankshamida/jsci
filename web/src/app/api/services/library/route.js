import { NextResponse } from 'next/server';
import { cached } from '@/lib/serverCache';
import { publicVideo, publishedVideos, videosTableMissing } from '@/lib/serviceVideosServer';
import { loadPublishedStreams, publicStream } from '@/lib/sundayServiceServer';

export const dynamic = 'force-dynamic';
// Every read fresh. On its own, force-dynamic does not stop Next 14 from
// keeping the database reads of a GET-only route in its data cache for good.
export const revalidate = 0;

const STREAMS_TTL_MS = 20 * 1000;

// GET - every service for Dashboard > Live (components/live): the Sunday
// Services (Facebook Lives, which one is live now) and the Midweek and Special
// Service videos. The same titles, dates, speakers and slugs /sunday-service
// and /midweek show to anyone - never a player or a video link; those go only
// to a signed-in account, through /api/live-streams/watch and
// /api/service-videos/watch.
//
// Kept 20 s here and at the CDN, so a church opening the page at nine on
// Sunday costs one set of reads.
export async function GET() {
  try {
    const [sunday, videos] = await Promise.all([
      cached('services:sunday', STREAMS_TTL_MS, loadPublishedStreams).then((rows) => rows.map(publicStream)),
      publishedVideos().then((rows) => rows.map(publicVideo)).catch((error) => {
        if (videosTableMissing(error)) return [];
        throw error;
      }),
    ]);
    return NextResponse.json({ sunday, videos }, {
      headers: { 'Cache-Control': 'public, max-age=0, s-maxage=20, stale-while-revalidate=40' },
    });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
