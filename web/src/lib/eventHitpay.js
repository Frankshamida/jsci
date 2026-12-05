// Paying for an event by GCash, Maya or QR Ph, through HitPay (server only).
//
// The same shape as paying by card (lib/eventStripe): the registration is saved
// first, waiting for payment; /api/events/hitpay/checkout opens a HitPay
// checkout for what the booking owes, with the rows in its payload (lib/hitpay);
// once HitPay says it is paid - the webhook or the payer coming back - the rows
// become Paid (payment_verified) on their own and the pass email follows, once.
//
// An event takes it when it ticked a payment method of category 'hitpay' (the
// "GCash · Maya · QR Ph" row hitpay_payments.sql adds), like Cash or Card.

import { supabaseAdmin as supabase } from '@/lib/supabase';
import { isUuid } from '@/lib/watchAccess';
import { peso } from '@/lib/giving';
import { emailPasses } from '@/lib/eventPassServer';
import { CARD_PAYABLE } from '@/lib/eventStripe';
import { markCheckout, readRequest, refundPayment, walletRefundable } from '@/lib/hitpay';

export const WALLET_PAYABLE = CARD_PAYABLE;

// The event's GCash · Maya · QR Ph channel, if it ticked one that is switched on.
export async function eventWalletChannel(event) {
  const ids = Array.isArray(event?.payment_method_ids) ? event.payment_method_ids.filter(isUuid) : [];
  if (!ids.length) return null;
  const { data } = await supabase.from('payment_methods').select('id, name, category, is_active').in('id', ids);
  return (data || []).find((m) => m.category === 'hitpay' && m.is_active !== false) || null;
}

export const paidByWallet = (reg) => !!reg?.hitpay_payment_id;

async function logAudit(action, resourceId, details) {
  try {
    await supabase.from('audit_logs').insert({
      user_id: null, user_name: 'HitPay', action, resource: 'event_registration',
      resource_id: resourceId ? String(resourceId) : null, details: details || null,
    });
  } catch { /* non-fatal */ }
}

async function rowsOf(md) {
  const ids = (Array.isArray(md.registration_ids) ? md.registration_ids : []).filter(isUuid);
  let q = supabase.from('event_registrations').select('*').is('deleted_at', null);
  if (ids.length) q = q.in('id', ids);
  else if (md.group_ref && isUuid(md.event_id)) q = q.eq('event_id', md.event_id).eq('group_ref', md.group_ref);
  else q = q.eq('id', md.registration_id);
  const { data, error } = await q;
  if (error) throw error;
  return data || [];
}

/**
 * Make the registrations say what HitPay says.
 * -> { state, back, token, registrationId, rows? }
 *    state: paid | processing | open | expired | failed | refunded | manual
 */
export async function settleEventWallet(row, pr) {
  const md = row.payload || {};
  const base = { back: md.back || null, token: md.pass_token || null, registrationId: md.registration_id || row.target };
  const read = readRequest(pr);
  if (read.state !== 'paid') {
    await markCheckout(row, read.state);
    return { ...base, state: read.state };
  }
  const p = read.payment;
  const rows = await rowsOf(md);
  await markCheckout(row, 'paid', p);
  if (p.id && rows.length && rows.every((r) => r.hitpay_payment_id === p.id)) return { ...base, state: 'paid', rows };
  const due = rows.filter((r) => WALLET_PAYABLE.includes(r.status));

  // Paid some other way, or cancelled, while HitPay's page was open: the money
  // goes straight back - or, for QR Ph (HitPay cannot refund it), the office is
  // told to send it back by hand.
  if (!due.length) {
    if (p.id && !rows.some((r) => r.hitpay_payment_id === p.id)) {
      if (walletRefundable(p.type)) {
        const back = await refundPayment(p.id, p.amount || row.amount, `evt-dup-${p.id}`);
        await logAudit('event_wallet_refund', base.registrationId, back.ok
          ? `${p.label} payment ${p.id} (${peso(p.amount || row.amount)}) given back through HitPay: the booking was already settled or cancelled`
          : `${p.label} payment ${p.id} (${peso(p.amount || row.amount)}) could NOT be given back automatically - refund it in HitPay. ${back.message || ''}`);
        return { ...base, state: 'refunded', rows };
      }
      await logAudit('event_wallet_refund_manual', base.registrationId, `${p.label} payment ${p.id} (${peso(p.amount || row.amount)}) came in after the booking was settled or cancelled. HitPay cannot refund QR Ph: send it back by hand.`);
      return { ...base, state: 'manual', rows };
    }
    return { ...base, state: 'paid', rows };
  }

  const now = new Date().toISOString();
  const { data, error } = await supabase.from('event_registrations').update({
    status: 'payment_verified',
    payment_method: `${p.label} (HitPay)`,
    payment_reference: p.id || row.request_id,
    payment_proof_url: null,
    verified_at: now,
    verified_by: null,
    hitpay_request_id: row.request_id,
    hitpay_payment_id: p.id || null,
  }).in('id', due.map((r) => r.id)).in('status', WALLET_PAYABLE).select('*');
  if (error) throw error;
  const marked = data || [];
  if (marked.length) {
    await logAudit('event_wallet_paid', marked[0].id, `${marked.length === 1 ? marked[0].attendee_name : `${marked.length} attendees`} paid ${peso(row.amount)} by ${p.label} through HitPay (${p.id})`);
    if (marked.some((r) => r.attendee_email)) await emailPasses(marked, 'verified');
  }
  return { ...base, state: 'paid', rows: marked.length ? marked : rows };
}

/** The money back through HitPay when a wallet-paid registration is refunded. -> { ok, skipped?, manual?, message? } */
export async function refundEventWallet(reg, amount = null) {
  if (!paidByWallet(reg)) return { ok: true, skipped: true };
  if (/QR Ph|InstaPay/i.test(String(reg.payment_method || ''))) {
    return { ok: true, skipped: true, manual: true, message: 'QR Ph payments cannot be refunded through HitPay: send the money back by hand.' };
  }
  const value = Number(amount) > 0 ? Number(amount) : Number(reg.amount_paid || reg.amount) || 0;
  return refundPayment(reg.hitpay_payment_id, value, `evt-refund-${reg.id}-${Math.round(value * 100)}`);
}
