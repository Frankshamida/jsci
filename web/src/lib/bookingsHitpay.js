// Paying for a church service booking by GCash, Maya or QR Ph, through HitPay
// (server only). The same shape as paying by card (settleBookingCheckout in
// lib/bookingsServer): /api/bookings/hitpay/checkout opens the checkout
// (lib/hitpay); the webhook or the payer coming back settles it here, once.

import { supabaseAdmin as db } from '@/lib/supabase';
import { siteOrigin } from '@/lib/socialCard';
import { peso } from '@/lib/bookings';
import { BOOKINGS, announce, audit, historyItem, newReceiptNo } from '@/lib/bookingsServer';
import { markCheckout, readRequest, refundPayment, walletRefundable } from '@/lib/hitpay';

/**
 * Make the booking say what HitPay says.
 * -> { state, bookingId }  state: paid | processing | open | expired | failed | refunded | manual
 */
export async function settleBookingWallet(row, pr, { origin = siteOrigin() } = {}) {
  const base = { bookingId: row.target };
  const read = readRequest(pr);
  if (read.state !== 'paid') {
    await markCheckout(row, read.state);
    return { ...base, state: read.state };
  }
  const p = read.payment;
  await markCheckout(row, 'paid', p);
  const { data: b, error } = await db.from(BOOKINGS).select('*').eq('id', row.target).maybeSingle();
  if (error) throw error;
  if (!b) return { ...base, state: 'manual' };
  if (b.payment_status === 'paid' && b.hitpay_payment_id && b.hitpay_payment_id === p.id) return { ...base, state: 'paid' };

  // Paid some other way, or cancelled, while HitPay's page was open.
  if (b.payment_status === 'paid' || !['awaiting_payment', 'confirmed', 'pending'].includes(b.status)) {
    if (walletRefundable(p.type)) {
      const back = await refundPayment(p.id, p.amount || row.amount, `bk-dup-${p.id}`);
      await audit(null, 'booking_wallet_refund', b, back.ok
        ? `${p.label} payment ${p.id} given back through HitPay: the booking was already paid or cancelled`
        : `${p.label} payment ${p.id} could NOT be given back automatically - refund it in HitPay. ${back.message || ''}`);
      return { ...base, state: 'refunded' };
    }
    await audit(null, 'booking_wallet_refund_manual', b, `${p.label} payment ${p.id} (${peso(p.amount || row.amount)}) came in after the booking was paid or cancelled. HitPay cannot refund QR Ph: send it back by hand.`);
    return { ...base, state: 'manual' };
  }

  const paid = Number(row.amount) || 0;
  const method = `${p.label} (HitPay)`;
  const history = [...(Array.isArray(b.history) ? b.history : []), historyItem(`Paid ${peso(paid)} by ${method}`, b.requester_name)];
  const now = new Date().toISOString();
  const patch = {
    payment_status: 'paid', payment_way: 'wallet', paid_amount: paid, paid_at: now,
    payment_method: method, payment_ref: p.id || row.request_id, hitpay_request_id: row.request_id, hitpay_payment_id: p.id || null,
    proof_url: null, receipt_no: b.receipt_no || newReceiptNo(), history, updated_at: now,
    ...(b.status === 'awaiting_payment' ? { status: 'confirmed' } : {}),
  };
  const { data: done, error: upErr } = await db.from(BOOKINGS).update(patch).eq('id', b.id).neq('payment_status', 'paid').select('*').maybeSingle();
  if (upErr) throw upErr;
  if (done) {
    await audit(null, 'booking_wallet_paid', done, `${done.requester_name} paid ${peso(paid)} by ${method} for ${done.service_name} (${p.id})`);
    await announce('paid', done, { origin, extra: { byWallet: p.label } });
  }
  return { ...base, state: 'paid' };
}

/** The money back through HitPay for a wallet-paid booking. -> { ok, skipped?, manual?, message? } */
export async function refundBookingWallet(b) {
  if (!b?.hitpay_payment_id) return { ok: true, skipped: true };
  if (/QR Ph|InstaPay/i.test(String(b.payment_method || ''))) return { ok: true, skipped: true, manual: true, message: 'QR Ph payments cannot be refunded through HitPay: send the money back by hand.' };
  return refundPayment(b.hitpay_payment_id, Number(b.paid_amount || b.amount) || 0, `bk-refund-${b.hitpay_payment_id}`);
}
