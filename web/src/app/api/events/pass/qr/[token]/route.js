import QRCode from 'qrcode';
import { isPassToken, passPath } from '@/lib/eventPass';
import { siteOrigin } from '@/lib/socialCard';

// The pass's QR as a picture, for the registration email: Gmail and most mail
// apps do not show images written into the email itself, so the email links
// to this instead. The QR only holds the pass link - nothing is read here, and
// the same token always draws the same picture, so it is cached for a day.

export async function GET(_request, { params }) {
  const token = String(params?.token || '').toUpperCase();
  if (!isPassToken(token)) return new Response('Not found', { status: 404 });
  const png = await QRCode.toBuffer(`${siteOrigin()}${passPath(token)}`, {
    type: 'png', width: 300, margin: 1, errorCorrectionLevel: 'M',
    color: { dark: '#1a1a2e', light: '#ffffff' },
  });
  return new Response(png, {
    headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400, immutable' },
  });
}
