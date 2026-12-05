import { NextResponse } from 'next/server';
import { actorIdOf, denied, requireRole } from '@/lib/actor';
import { readFiles } from '@/lib/cloudUsageServer';
import { cloudTips } from '@/lib/reportsJoy';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

// ============================================================
// The largest Cloudinary files, for Cloudinary Usage (Super Admin).
// GET ?actorId= -> { folders, videos, bigPhotos, biggest, tips, totalFiles, scanned }
//
// Read-only: nothing is deleted or moved from here. One search of the
// largest files every 30 minutes (lib/cloudUsageServer).
// ============================================================

export async function GET(request) {
  try {
    const gate = await requireRole(actorIdOf(request), ['Super Admin']);
    if (gate.error) return denied(gate);
    const f = await readFiles();
    const data = {
      readAt: f.readAt,
      totalFiles: f.totalFiles,
      scanned: f.scanned,
      scannedBytes: f.scannedBytes,
      folders: f.folders.slice(0, 20),
      videos: f.videos,
      bigPhotos: f.bigPhotos,
      biggest: f.files.slice(0, 100),
      tips: cloudTips(f),
    };
    return NextResponse.json({ success: true, data }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: error.message || 'Could not read the files.' },
      { status: error.status && error.status < 600 ? error.status : 500 },
    );
  }
}
