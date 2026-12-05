import { NextResponse } from 'next/server';
import { supabaseAdmin as supabase } from '@/lib/supabase';
import { cardSetup } from '@/lib/eventStripe';
import { walletSetup } from '@/lib/hitpay';

export const dynamic = 'force-dynamic';

// Only these roles may add / edit / remove payment channels, or see the ones
// switched off (Giving > Payment methods is theirs alone).
const MANAGER_ROLES = ['Admin', 'Super Admin'];

// 'bank' and 'online' are accounts you send money TO. 'cash' is money handed to
// a person at a desk, so it carries a name and instructions and nothing else -
// see CASH_BLANKS below.
// 'card' is paid inside the window through Stripe: no account, no QR, and
// only one of it (lib/eventStripe). 'hitpay' is GCash, Maya and QR Ph on
// HitPay's own page: the same, and only one of it too (lib/hitpay).
const CATEGORIES = ['bank', 'online', 'cash', 'card', 'hitpay'];
const SINGLE = { card: 'Card payment', hitpay: 'GCash · Maya · QR Ph (HitPay)' };

// Cash has no account to pay into and no QR to scan. Rather than trust the form
// to send empty strings, the columns are blanked here, so switching an existing
// bank channel over to cash cannot leave a stale account number behind for a
// payer to copy.
const CASH_BLANKS = { account_number: null, account_name: null, qr_url: null };
const NO_ACCOUNT = (category) => category === 'cash' || category === 'card' || category === 'hitpay';

// Cash is drawn in amber everywhere it appears (.pm-logo-cash) - green already
// means "online payment" - so a cash row with no logo defaults to amber rather
// than to the bank blue.
const DEFAULT_COLOR = (category) => {
  if (category === 'cash') return '#d97706';
  if (category === 'hitpay') return '#0a5cff';
  return category === 'card' ? '#635bff' : '#1e3a8a';
};

// One card channel is enough: it is the same Stripe account whatever it is
// called. The same for HitPay. -> the existing one, or null.
async function existingSingle(category, exceptId = null) {
  const { data } = await supabase.from('payment_methods').select('id, name').eq('category', category);
  return (data || []).find((m) => m.id !== exceptId) || null;
}

async function verifyManager(actorId) {
  if (!actorId) return null;
  try {
    const { data } = await supabase.from('users').select('id, firstname, lastname, role').eq('id', actorId).single();
    if (data && MANAGER_ROLES.includes(data.role)) return data;
  } catch { /* ignore */ }
  return null;
}

async function logAudit(actor, action, resourceId, details) {
  try {
    await supabase.from('audit_logs').insert({
      user_id: actor?.id || null,
      user_name: actor ? `${actor.firstname} ${actor.lastname}`.trim() : 'System',
      action, resource: 'payment_method',
      resource_id: resourceId ? String(resourceId) : null,
      details: details || null,
    });
  } catch { /* non-fatal */ }
}

// Which events reference each channel, keyed by payment method id. Events store
// the ids in a jsonb array, so the rows are read once and grouped here rather
// than running a query per channel.
async function usageByMethod() {
  const map = {};
  try {
    const { data } = await supabase
      .from('events')
      .select('id, title, event_date, is_active, payment_method_ids')
      .not('payment_method_ids', 'is', null)
      .order('event_date', { ascending: false });
    (data || []).forEach((evt) => {
      const ids = Array.isArray(evt.payment_method_ids) ? evt.payment_method_ids : [];
      ids.forEach((id) => {
        if (!map[id]) map[id] = [];
        map[id].push({ id: evt.id, title: evt.title, event_date: evt.event_date, is_active: evt.is_active });
      });
    });
  } catch { /* usage is informational - never block the listing */ }
  return map;
}

// Trim to null so empty inputs don't store empty strings.
const clean = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);

// "Bank name" is wrong for the other two - a cash entry is named for where the
// money is handed over, not for a bank.
const nameRequired = (category) => {
  if (category === 'cash') return 'Give this cash option a name, e.g. "Cash on the day"';
  if (category === 'card') return 'Give card payment a name payers will see, e.g. "Credit / Debit Card"';
  if (category === 'hitpay') return 'Give it a name payers will see, e.g. "GCash · Maya · QR Ph"';
  return 'Bank / channel name is required';
};

// GET                 -> active payment methods (public, for payers)
// GET ?actorId=..     -> all payment methods incl. inactive (managers only)
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const actorId = searchParams.get('actorId');
    const actor = actorId ? await verifyManager(actorId) : null;

    let query = supabase
      .from('payment_methods')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true });

    // Without a verified manager, only expose the channels meant for payers.
    if (!actor) query = query.eq('is_active', true);

    const { data, error } = await query;
    if (error) throw error;

    // Managers see where each channel is in use, so they know what a change or
    // a delete would affect.
    // Whether card payment can work here (Stripe's keys), never the keys.
    if (actor) {
      const usage = await usageByMethod();
      const withUsage = (data || []).map((m) => ({ ...m, used_by_events: usage[m.id] || [] }));
      return NextResponse.json({ success: true, data: withUsage, canManage: true, card: cardSetup({ full: true }), wallet: walletSetup({ full: true }) });
    }

    return NextResponse.json({ success: true, data: data || [], canManage: false, card: cardSetup(), wallet: walletSetup() }, {
      headers: { 'Cache-Control': 'public, max-age=0, s-maxage=60, stale-while-revalidate=600' },
    });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

// POST { actorId, category, name, accountNumber, accountName, logoUrl, logoColor, notes, isActive, sortOrder }
export async function POST(request) {
  try {
    const body = await request.json();
    const actor = await verifyManager(body.actorId);
    if (!actor) return NextResponse.json({ success: false, message: 'Access denied. Admins only.' }, { status: 403 });

    const category = CATEGORIES.includes(body.category) ? body.category : 'bank';
    if (!clean(body.name)) {
      return NextResponse.json({ success: false, message: nameRequired(category) }, { status: 400 });
    }
    if (SINGLE[category]) {
      const one = await existingSingle(category);
      if (one) return NextResponse.json({ success: false, message: `${SINGLE[category]} is already set up as "${one.name}". Edit that one instead.` }, { status: 409 });
    }

    const { data, error } = await supabase.from('payment_methods').insert({
      category,
      name: clean(body.name),
      account_number: clean(body.accountNumber),
      account_name: clean(body.accountName),
      logo_url: clean(body.logoUrl),
      qr_url: clean(body.qrUrl),
      logo_color: clean(body.logoColor) || DEFAULT_COLOR(category),
      notes: clean(body.notes),
      ...(NO_ACCOUNT(category) ? CASH_BLANKS : {}),
      is_active: body.isActive !== false,
      sort_order: Number.isFinite(Number(body.sortOrder)) ? Number(body.sortOrder) : 0,
      created_by: actor.id,
    }).select().single();
    if (error) throw error;

    await logAudit(actor, 'payment_method_create', data.id, `Added ${category} payment method "${data.name}"`);
    return NextResponse.json({ success: true, data, message: 'Payment method added' });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

// PATCH { id, actorId, ...fields }  -> update one payment method
export async function PATCH(request) {
  try {
    const body = await request.json();
    if (!body.id) return NextResponse.json({ success: false, message: 'id is required' }, { status: 400 });

    const actor = await verifyManager(body.actorId);
    if (!actor) return NextResponse.json({ success: false, message: 'Access denied. Admins only.' }, { status: 403 });

    // The row as it stands, so an edit that does not mention the category is
    // still judged against the category the row HAS. Without this, a PATCH that
    // sent only an accountNumber could write a bank account onto a cash row.
    const { data: existing } = await supabase
      .from('payment_methods').select('category').eq('id', body.id).single();

    const update = { updated_at: new Date().toISOString() };
    if (body.category !== undefined) {
      if (!CATEGORIES.includes(body.category)) {
        return NextResponse.json({ success: false, message: 'Invalid category' }, { status: 400 });
      }
      update.category = body.category;
      if (SINGLE[body.category] && existing?.category !== body.category) {
        const one = await existingSingle(body.category, body.id);
        if (one) return NextResponse.json({ success: false, message: `${SINGLE[body.category]} is already set up as "${one.name}". Edit that one instead.` }, { status: 409 });
      }
    }
    if (body.name !== undefined) {
      if (!clean(body.name)) {
        return NextResponse.json({ success: false, message: nameRequired(update.category || existing?.category) }, { status: 400 });
      }
      update.name = clean(body.name);
    }
    if (body.accountNumber !== undefined) update.account_number = clean(body.accountNumber);
    if (body.accountName !== undefined) update.account_name = clean(body.accountName);
    if (body.logoUrl !== undefined) update.logo_url = clean(body.logoUrl);
    if (body.qrUrl !== undefined) update.qr_url = clean(body.qrUrl);
    if (body.logoColor !== undefined) update.logo_color = clean(body.logoColor) || DEFAULT_COLOR(update.category || existing?.category);
    if (body.notes !== undefined) update.notes = clean(body.notes);
    if (body.isActive !== undefined) update.is_active = !!body.isActive;
    if (body.sortOrder !== undefined && Number.isFinite(Number(body.sortOrder))) update.sort_order = Number(body.sortOrder);

    // Turning an existing bank or online channel into cash has to take the
    // account away with it, and an edit to a row that is ALREADY cash must not
    // be able to put one back. The form hides those fields once cash is chosen,
    // so without this the old number would stay in the row - invisible to the
    // Admin who changed it, and still shown to everyone asked to pay.
    const nextCategory = update.category || existing?.category;
    if (NO_ACCOUNT(nextCategory)) Object.assign(update, CASH_BLANKS);

    const { data, error } = await supabase.from('payment_methods').update(update).eq('id', body.id).select().single();
    if (error) throw error;

    await logAudit(actor, 'payment_method_update', body.id, `Updated payment method "${data.name}"`);
    return NextResponse.json({ success: true, data, message: 'Payment method updated' });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

// DELETE ?id=..&actorId=..
export async function DELETE(request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ success: false, message: 'id is required' }, { status: 400 });

    const actor = await verifyManager(searchParams.get('actorId'));
    if (!actor) return NextResponse.json({ success: false, message: 'Access denied. Admins only.' }, { status: 403 });

    const { data: existing } = await supabase.from('payment_methods').select('name').eq('id', id).single();

    // Deleting a channel an event still points at would leave that event's
    // registrants with no account to pay into, and would strip the details from
    // registrations already made against it. Hiding is the safe alternative.
    const usage = (await usageByMethod())[id] || [];
    if (usage.length > 0) {
      return NextResponse.json({
        success: false,
        inUse: true,
        usedByEvents: usage,
        message: `"${existing?.name || 'This payment method'}" is used by ${usage.length} event${usage.length === 1 ? '' : 's'}. Remove it from those events first, or hide it instead so it stays on past registrations.`,
      }, { status: 409 });
    }

    const { error } = await supabase.from('payment_methods').delete().eq('id', id);
    if (error) throw error;

    await logAudit(actor, 'payment_method_delete', id, `Deleted payment method "${existing?.name || id}"`);
    return NextResponse.json({ success: true, message: 'Payment method deleted' });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
