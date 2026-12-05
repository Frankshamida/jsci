import QRCode from 'qrcode';
import { receiptPath } from '@/lib/giving';
import { siteOrigin } from '@/lib/socialCard';

// A gift receipt's QR as a picture, for the "Gift confirmed" email: Gmail and
// most mail apps do not show images written into the email itself, so the
// email links to this instead. The QR only holds the receipt's link - nothing
// is read from the database, and the same token always draws the same
// picture, so it is cached.

const TOKEN_RE = /^[A-Za-z0-9_-]{16,64}$/;

export async function GET(_request, { params }) {
  const token = String(params?.token || '');
  if (!TOKEN_RE.test(token)) return new Response('Not found', { status: 404 });
  const png = await QRCode.toBuffer(`${siteOrigin()}${receiptPath(token)}`, {
    type: 'png', width: 300, margin: 1, errorCorrectionLevel: 'M',
    color: { dark: '#1a1a2e', light: '#ffffff' },
  });
  return new Response(png, {
    headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400, immutable' },
  });
}
