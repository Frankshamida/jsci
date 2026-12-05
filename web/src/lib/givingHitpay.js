// Giving by GCash, Maya or QR Ph, through HitPay (server only).
//
// Like card giving (lib/givingStripe): nothing is written until HitPay says it
// is paid. /api/giving/hitpay/checkout keeps everything about the gift in the
// checkout's payload (lib/hitpay); the webhook or the giver coming back calls
// settleGiftCheckout(), and the gift is written once (the unique
// hitpay_request_id), already confirmed, and the thank-you email goes out.

import { supabaseAdmin } from '@/lib/supabase';
import { isUuid } from '@/lib/watchAccess';
import { peso } from '@/lib/giving';
import { GIFTS, cleanEmail, forgetGiving, logGiving, newReceiptNo, sendConfirmedEmail } from '@/lib/givingServer';
import { markCheckout, readRequest, refundPayment, walletMethodLabel, walletRefundable } from '@/lib/hitpay';

async function giftByRequest(requestId) {
  const { data, error } = await supabaseAdmin.from(GIFTS).select('*').eq('hitpay_request_id', requestId).maybeSingle();
  if (error) throw error;
  return data || null;
}

/**
 * Make the gift say what HitPay says. row: our hitpay_checkouts row; pr:
 * HitPay's payment request, just fetched with the API key.
 * -> { gift, state }  state: paid | processing | open | expired | failed
 */
export async function settleGiftCheckout(row, pr) {
  const read = readRequest(pr);
  const md = row.payload || {};
  if (read.state !== 'paid') {
    await markCheckout(row, read.state);
    return { gift: await giftByRequest(row.request_id), state: read.state };
  }
  const p = read.payment;
  // The amount is ours, not the browser's: it was fixed when the checkout opened.
  if (Math.abs((Number(p.amount) || Number(row.amount)) - Number(row.amount)) > 0.009) {
    console.error('[giving hitpay] amount differs', row.token, p.amount, row.amount);
  }
  const now = new Date().toISOString();
  const payment = {
    hitpay_request_id: row.request_id,
    hitpay_payment_id: p.id || null,
    method_name: `${p.label || walletMethodLabel(p.type)} (HitPay)`,
    method_category: 'online',
    reference_no: p.id || row.request_id,
  };
  const paidPatch = { status: 'successful', confirmed_at: now, confirmed_by_name: 'HitPay', status_note: null };

  let gift = await giftByRequest(row.request_id);
  let fresh = false;
  if (!gift) {
    const record = {
      token: row.target,
      user_id: isUuid(md.user_id) ? md.user_id : null,
      donor_name: md.donor_name || p.name || null,
      donor_email: cleanEmail(md.donor_email || p.email) || null,
      is_anonymous: md.anonymous === true,
      amount: Number(row.amount),
      fund: md.fund || 'Offering',
      campaign_id: isUuid(md.campaign_id) ? md.campaign_id : null,
      campaign_title: md.campaign_title || null,
      method_id: null,
      message: md.message || null,
      source: 'online',
      given_at: now,
      ...payment,
      ...paidPatch,
    };
    for (let i = 0; i < 4 && !gift; i += 1) {
      const { data, error } = await supabaseAdmin.from(GIFTS).insert({ ...record, receipt_no: newReceiptNo() }).select('*').single();
      if (!error) { gift = data; fresh = true; break; }
      if (error.code !== '23505') throw error;
      // The webhook and the return page met: keep the one that is there.
      gift = await giftByRequest(row.request_id);
    }
    if (!gift) throw new Error('The gift could not be saved.');
  }

  await markCheckout(row, 'paid', p);
  if (fresh) {
    forgetGiving();
    await logGiving({ name: 'HitPay' }, 'giving_gift_wallet_paid', gift.id, `${payment.method_name} payment ${gift.receipt_no} (${peso(gift.amount)}) paid through HitPay`);
    if (gift.donor_email) {
      try { await sendConfirmedEmail(gift); } catch (e) { console.error('[giving hitpay] email', e.message); }
    }
  }
  return { gift, state: 'paid' };
}

/**
 * The treasurer's Refund on a HitPay gift: the money goes back through HitPay
 * first. QR Ph cannot be refunded through HitPay, so for it the gift is only
 * marked, and the treasurer is told to send it back by hand.
 * -> { ok, skipped?, manual?, message? }
 */
export async function refundWalletGift(gift) {
  if (!gift?.hitpay_payment_id) return { ok: true, skipped: true };
  if (!walletRefundable(/QR Ph/i.test(String(gift.method_name || '')) ? 'qrph_netbank' : 'gcash')) {
    return { ok: true, skipped: true, manual: true, message: 'QR Ph payments cannot be refunded through HitPay. Send the money back yourself, then keep this note.' };
  }
  return refundPayment(gift.hitpay_payment_id, gift.amount, `give-refund-${gift.id}`);
}
