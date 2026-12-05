// One way to settle a HitPay checkout, whoever asks: the webhook, the payer
// coming back (/api/hitpay/return) or a receipt page. It always asks HitPay
// itself (fetchRequest, with the API key) - never what a browser says.

import { fetchRequest } from '@/lib/hitpay';
import { settleGiftCheckout } from '@/lib/givingHitpay';
import { settleEventWallet } from '@/lib/eventHitpay';
import { settleBookingWallet } from '@/lib/bookingsHitpay';

/** -> { kind, state, ...what that kind returns } */
export async function settleHitpayRow(row, { origin } = {}) {
  const pr = await fetchRequest(row.request_id);
  if (String(pr?.id || '') !== String(row.request_id)) return { kind: row.kind, state: 'open' };
  if (row.kind === 'give') return { kind: 'give', ...(await settleGiftCheckout(row, pr)) };
  if (row.kind === 'event') return { kind: 'event', ...(await settleEventWallet(row, pr)) };
  if (row.kind === 'booking') return { kind: 'booking', ...(await settleBookingWallet(row, pr, origin ? { origin } : {})) };
  return { kind: row.kind, state: 'open' };
}
