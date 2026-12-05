import { NextResponse } from 'next/server';
import { supabaseAdmin as db } from '@/lib/supabase';
import { uploadBufferToCloudinary } from '@/lib/cloudinary';
import { isUuid, NO_STORE } from '@/lib/watchAccess';
import { limit, tooManyRequests } from '@/lib/rateLimiter';
import { BOOKINGS, BOOKINGS_MIGRATION_NOTE, announce, audit, fullName, historyItem, loadActor, shapeBooking, tableMissing } from '@/lib/bookingsServer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'];
const MAX_BYTES = 4 * 1024 * 1024;
const bad = (message, status = 400) => NextResponse.json({ success: false, message }, { status, headers: NO_STORE });

// POST /api/bookings/proof  multipart { actorId, bookingId, file }
// The receipt of a GCash or bank QR payment for a booking. The office checks
// it in Bookings (verify / reject-proof on /api/bookings/[id]).
export async function POST(request) {
  try {
    const form = await request.formData();
    const actor = await loadActor(form.get('actorId'));
    if (!actor) return bad('Please sign in again.', 401);
    const byUser = await limit(`bkproof:${actor.id}`, 10, 60 * 60 * 1000, { shared: true });
    if (!byUser.allowed) return tooManyRequests(byUser.retryAfterSec, 'Several receipts were sent in the last hour. Please wait a little.');
    const bookingId = String(form.get('bookingId') || '');
    if (!isUuid(bookingId)) return bad('That booking was not found.', 404);
    const { data: b, error } = await db.from(BOOKINGS).select('*').eq('id', bookingId).maybeSingle();
    if (error) throw error;
    if (!b || b.requester_id !== actor.id) return bad('That booking was not found.', 404);
    if (b.give_kind !== 'amount' || b.status !== 'awaiting_payment' || b.payment_status === 'paid') return bad('There is nothing to pay on this booking.', 409);
    const file = form.get('file');
    if (!file || typeof file.arrayBuffer !== 'function') return bad('Choose the picture or file of your receipt.');
    if (file.type && !TYPES.includes(file.type)) return bad('Use a photo, a screenshot or a PDF of your receipt.');
    if (file.size > MAX_BYTES) return bad('That file is larger than 4 MB. Try a screenshot instead.', 413);
    const up = await uploadBufferToCloudinary(await file.arrayBuffer(), {
      fileName: file.name || 'receipt', mimeType: file.type, folder: 'JSCI-System/booking-receipts',
    });
    const history = [...(Array.isArray(b.history) ? b.history : []), historyItem('Uploaded a GCash / bank QR receipt', fullName(actor))];
    const { data: row, error: upErr } = await db.from(BOOKINGS).update({
      payment_way: 'qr', payment_status: 'review', proof_url: up.secureUrl, history, updated_at: new Date().toISOString(),
    }).eq('id', b.id).eq('status', 'awaiting_payment').neq('payment_status', 'paid').select('*').maybeSingle();
    if (upErr) throw upErr;
    if (!row) return bad('This booking just changed. Please look at it again.', 409);
    await audit(actor, 'booking_proof', row, `${row.requester_name} uploaded a receipt for ${row.ref}`);
    await announce('proof', row, { origin: new URL(request.url).origin });
    return NextResponse.json({ success: true, booking: shapeBooking(row) }, { headers: NO_STORE });
  } catch (error) {
    if (tableMissing(error)) return bad(BOOKINGS_MIGRATION_NOTE, 503);
    console.error('[booking proof]', error?.message || error);
    return bad('The receipt could not be uploaded. Please try again.', 500);
  }
}
