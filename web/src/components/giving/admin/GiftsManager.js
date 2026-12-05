'use client';

// Dashboard > Giving > Gifts: every gift sent to the church, newest first.
// Match each with the church's GCash, Maya or bank history by its reference
// number, then Confirm it: the giver is emailed a thank-you with a link to the
// giving jar. Mark it failed if the money never came, refunded if it was given
// back. Record a gift handed over in person (cash, a card at church) with
// "Record a gift".
//
// The page fits the window, with no page scroll (useDeskFit, givingFit.css):
// the list shows as many rows as fit ("Rows: Fit the screen"), with pages for
// the rest. On a wide screen a gift's details stay beside the list; narrower,
// they open in a side drawer, and on a phone in a sheet from the bottom.
//
// A donation shows its drive, with the drive's photo; clicking it shows only
// that drive's gifts.
//
// Every gift says how it came in (CardMark.js): by card through Stripe (the
// card's brand mark; confirmed by Stripe, nothing to check), by QR scan from
// GCash, Maya or a bank (a QR tile in the method's colour; you confirm it),
// or in person (recorded by staff). "Came in through" shows one kind only.

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  FUNDS, giftWhen, jarPath, methodLabel, peso, phYear, receiptPath,
} from '@/lib/giving';
import { Field, Modal, Switch } from '@/components/social/kit';
import { Drawer, DriveThumb, Pill, pageOf } from '@/components/giving/desk';
import {
  BRAND_NAMES, CHANNELS, CardFace, ChannelChip, IconCard, IconShield, PayTile, TestTag,
  cardBrand, giftChannel, isTestCardGift, stripePaymentUrl,
} from '@/components/giving/CardMark';
import { visitorView } from '@/lib/insidePaths';
import { joyCover, useDeskFit, useMeasure } from './useDeskFit';
import { FitPager, IconExternal, IconFilter, IconPlus, IconSearch, Toast } from './fitParts';

const API = '/api/giving/manage/gifts';
const FORM_ID = 'gvg';
const IN_PERSON = ['Cash', 'Card'];
const STATUS = {
  pending: { tone: 'wa', label: 'To confirm' },
  successful: { tone: 'ok', label: 'Confirmed' },
  failed: { tone: 'ba', label: 'Failed' },
  refunded: { tone: 'of', label: 'Refunded' },
};
const STATUS_TABS = [
  { key: 'all', label: 'All' },
  { key: 'pending', label: 'To confirm' },
  { key: 'successful', label: 'Confirmed' },
  { key: 'failed', label: 'Failed' },
  { key: 'refunded', label: 'Refunded' },
];
const FUND_COLORS = { Tithes: 'var(--gd-f1)', Offering: 'var(--gd-f2)', Donation: 'var(--gd-f3)' };
const CHANNEL_BAR = { card: 'var(--gc-card-bar)', qr: 'var(--gc-qr-bar)', person: 'var(--gc-person-bar)' };
const FIXED_FUNDS = ['all', 'Tithes', 'Offering', 'drives'];
const TZ = 'Asia/Manila';

// "2026-11-26T15:30", in Philippine time, for <input type="datetime-local">.
const phLocal = (iso) => {
  const d = iso ? new Date(iso) : new Date();
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
};
const phMonth = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit' }).format(iso ? new Date(iso) : new Date());
const prevMonth = (ym) => { const [y, m] = ym.split('-').map(Number); const d = new Date(Date.UTC(y, m - 2, 1)); return d.toISOString().slice(0, 7); };
const DAY = new Intl.DateTimeFormat('en-US', { timeZone: TZ, month: 'short', day: 'numeric' });
const shortDay = (iso) => { const d = iso ? new Date(iso) : null; return d && !Number.isNaN(d.getTime()) ? DAY.format(d) : ''; };
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
const isDonation = (g) => !!g.campaign_id || g.fund === 'Donation';
const share = (v, total) => (total ? Math.round((v / total) * 100) : 0);

// What "Paid through" says: the card and its last digits, or the method.
const shortId = (id) => (id && id.length > 16 ? `${id.slice(0, 9)}…${id.slice(-4)}` : id || '');
const payTitle = (g) => {
  if (giftChannel(g) !== 'card') return methodLabel(g);
  const b = cardBrand(g.method_name);
  return `${b === 'card' ? 'Card' : BRAND_NAMES[b]}${g.card_last4 ? ` •••• ${g.card_last4}` : ''}`;
};
// Paid by GCash, Maya or QR Ph through HitPay (lib/givingHitpay). QR Ph cannot
// be refunded through HitPay: the treasurer sends that back by hand.
const byHitpay = (g) => !!g?.hitpay_payment_id;
const hitpayRefundable = (g) => byHitpay(g) && !/QR Ph|InstaPay/i.test(String(g.method_name || ''));
const paySub = (g) => {
  if (giftChannel(g) === 'card') return `Stripe · ${shortId(g.stripe_payment_intent || g.stripe_session_id)}`;
  if (byHitpay(g)) return `HitPay · ${shortId(g.hitpay_payment_id)}`;
  if (g.reference_no) return `Ref ${g.reference_no}`;
  return g.source === 'admin' ? `Recorded by ${g.recorded_by_name || 'staff'}` : 'No reference';
};
// The line under a status: who settled it.
const statusBy = (g) => {
  const card = giftChannel(g) === 'card';
  if (g.status === 'successful') return card ? 'by Stripe' : g.confirmed_by_name ? `by ${g.confirmed_by_name}` : g.recorded_by_name ? `by ${g.recorded_by_name}` : '';
  if (g.status === 'refunded') return card ? 'through Stripe' : hitpayRefundable(g) ? 'through HitPay' : '';
  return '';
};
const CHANNEL_NOTE = { card: 'by card', qr: 'by QR scan', person: 'in person' };
const CHANNEL_HEAD = { card: 'By card', qr: 'By QR scan', person: 'In person' };

const blank = (methods) => ({
  amount: '',
  fund: 'Offering',
  campaign_id: '',
  how: methods.find((m) => m.category !== 'cash')?.id || 'Cash',
  card_last4: '',
  reference_no: '',
  given_at: phLocal(),
  donor_name: '',
  donor_email: '',
  message: '',
  status: 'successful',
  send_email: true,
});

const fromGift = (g) => ({
  id: g.id,
  amount: String(g.amount),
  fund: g.fund,
  campaign_id: g.campaign_id || '',
  how: g.method_id || (IN_PERSON.includes(g.method_name) ? g.method_name : 'Other'),
  other: g.method_id || IN_PERSON.includes(g.method_name) ? '' : g.method_name,
  card_last4: g.card_last4 || '',
  reference_no: g.reference_no || '',
  given_at: phLocal(g.given_at),
  donor_name: g.donor_name || '',
  donor_email: g.donor_email || '',
  message: g.message || '',
});

// The form, as the API reads it.
const toGift = (f, methods) => {
  const method = methods.find((m) => m.id === f.how);
  return {
    amount: f.amount,
    fund: f.campaign_id ? 'Donation' : f.fund,
    campaign_id: f.campaign_id || null,
    method_id: method ? method.id : null,
    method_name: method ? method.name : f.how === 'Other' ? f.other : f.how,
    card_last4: f.how === 'Card' ? f.card_last4 : '',
    reference_no: f.reference_no,
    given_at: f.given_at,
    donor_name: f.donor_name,
    donor_email: f.donor_email,
    message: f.message,
    status: f.status,
    send_email: f.send_email,
  };
};

export default function GiftsManager({ actorId, onPending, fund = 'all', onFund, onOpenDrives }) {
  const [gifts, setGifts] = useState([]);
  const [methods, setMethods] = useState([]);
  const [campaigns, setCampaigns] = useState([]);
  const [emailReady, setEmailReady] = useState(true);
  const [loading, setLoading] = useState(true);
  const [setupNote, setSetupNote] = useState('');
  const [notice, setNotice] = useState(null);
  // Opened from a drive (its "Gifts"): all its gifts. Otherwise the ones to
  // confirm first, when there are any (set once they load).
  const [filter, setFilter] = useState(fund !== 'all' ? 'all' : null);
  const [query, setQuery] = useState('');
  const [channel, setChannel] = useState('all'); // 'all', 'card', 'qr' or 'person'
  const [page, setPage] = useState(1);
  const [rowsChoice, setRowsChoice] = useState('fit'); // 'fit', 25 or 50
  const [openId, setOpenId] = useState(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [form, setForm] = useState(null);
  const [pristine, setPristine] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [ask, setAsk] = useState(null); // { gift, action }
  const [askNote, setAskNote] = useState('');
  const [askEmail, setAskEmail] = useState(true);

  // ---- The window: which layout, and how many rows fit ----
  const [fitRef, fit] = useDeskFit();
  const mode = fit.w && fit.w < 640 ? 'phone' : fit.w >= 1080 ? 'panel' : 'table';
  const short = fit.h > 0 && fit.h < (mode === 'phone' ? 660 : 690);
  const rowH = mode === 'phone' ? (short ? 60 : 64) : short ? 46 : 52;
  const bodyRef = useRef(null);
  const cardRef = useRef(null);
  const boxRef = useRef(null);
  const pagerRef = useRef(null);
  const panelRef = useRef(null);
  // shrink: how far the list stops short of the bottom, to end above Joy;
  // n: rows that fit; joyPager: the pager runs under Joy (keep its right end
  // clear); panelCover: how much of the details' bottom she covers.
  const [lay, setLay] = useState({ shrink: 0, n: 0, joyPager: false, panelCover: 0, listW: 0 });
  const layRef = useRef(lay);
  layRef.current = lay;

  const load = useCallback(async () => {
    if (!actorId) return;
    setLoading(true);
    try {
      const res = await fetch(`${API}?actorId=${encodeURIComponent(actorId)}`, { cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (res.status === 503) { setSetupNote(json.message); setGifts([]); return; }
      if (!json.success) throw new Error(json.message || 'Could not load the gifts.');
      setSetupNote('');
      setGifts(json.data || []);
      setMethods(json.methods || []);
      setCampaigns(json.campaigns || []);
      setEmailReady(json.emailReady !== false);
      setFilter((f) => f || ((json.data || []).some((g) => g.status === 'pending') ? 'pending' : 'all'));
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  }, [actorId]);
  useEffect(() => { load(); }, [load]);

  const driveById = useMemo(() => new Map(campaigns.map((c) => [c.id, c])), [campaigns]);
  const driveOf = (g) => {
    if (!g.campaign_id) return null;
    const c = driveById.get(g.campaign_id);
    return { id: g.campaign_id, title: c?.title || g.campaign_title || 'Donation drive', image: c?.image_url || c?.images?.[0] || null };
  };
  const forText = (g) => driveOf(g)?.title || g.fund || 'Offering';

  // The summary: what waits, this year by how it came in and by fund.
  const sums = useMemo(() => {
    const month = phMonth();
    const before = prevMonth(month);
    const year = phYear();
    const c = { pending: 0, successful: 0, failed: 0, refunded: 0, waiting: 0, waitingQr: 0 };
    const m = { now: 0, nowN: 0, prev: 0 };
    const y = { total: 0, n: 0, Tithes: 0, Offering: 0, Donation: 0 };
    const ch = { card: { v: 0, n: 0 }, qr: { v: 0, n: 0 }, person: { v: 0, n: 0 } };
    let testCards = 0;
    gifts.forEach((g) => {
      c[g.status] = (c[g.status] || 0) + 1;
      if (isTestCardGift(g)) testCards += 1;
      if (g.status === 'pending') { c.waiting += g.amount; if (giftChannel(g) === 'qr') c.waitingQr += 1; }
      if (g.status !== 'successful') return;
      const gm = phMonth(g.given_at);
      if (gm === month) { m.now += g.amount; m.nowN += 1; }
      if (gm === before) m.prev += g.amount;
      if (phYear(g.given_at) === year) {
        y.total += g.amount; y.n += 1;
        y[isDonation(g) ? 'Donation' : g.fund === 'Tithes' ? 'Tithes' : 'Offering'] += g.amount;
        const k = ch[giftChannel(g)];
        k.v += g.amount; k.n += 1;
      }
    });
    return { c, m, y, ch, testCards, month, before, year };
  }, [gifts]);
  useEffect(() => { onPending?.(sums.c.pending); }, [sums.c.pending, onPending]);

  // What a search looks through, once per gift rather than once per keystroke.
  const hay = useMemo(() => {
    const m = new Map();
    gifts.forEach((g) => {
      const brand = giftChannel(g) === 'card' ? BRAND_NAMES[cardBrand(g.method_name)] : '';
      m.set(g.id, [g.donor_name, g.donor_email, g.reference_no, g.receipt_no, g.method_name, brand, g.card_last4, g.stripe_payment_intent, g.hitpay_payment_id, String(g.amount), peso(g.amount)]
        .filter(Boolean).join(' ').toLowerCase());
    });
    return m;
  }, [gifts]);
  const q = useDeferredValue(query).trim().toLowerCase();

  const shown = useMemo(() => gifts.filter((g) => {
    if (filter && filter !== 'all' && g.status !== filter) return false;
    if (channel !== 'all' && giftChannel(g) !== channel) return false;
    if (fund === 'drives' && !isDonation(g)) return false;
    if ((fund === 'Tithes' || fund === 'Offering') && (g.fund !== fund || g.campaign_id)) return false;
    if (!FIXED_FUNDS.includes(fund) && g.campaign_id !== fund) return false;
    return !q || (hay.get(g.id) || '').includes(q);
  }), [gifts, filter, channel, fund, q, hay]);
  // The counts on the tabs: each status within the kind chosen, each kind
  // within the status chosen.
  const counts = useMemo(() => {
    const st = { all: 0, pending: 0, successful: 0, failed: 0, refunded: 0 };
    const ch = { all: 0, card: 0, qr: 0, person: 0 };
    gifts.forEach((g) => {
      const k = giftChannel(g);
      if (channel === 'all' || k === channel) { st.all += 1; st[g.status] = (st[g.status] || 0) + 1; }
      if (!filter || filter === 'all' || g.status === filter) { ch.all += 1; ch[k] = (ch[k] || 0) + 1; }
    });
    return { st, ch };
  }, [gifts, filter, channel]);

  // Rows on a page: as many as fit, or 25 or 50 that scroll in the list.
  const fitN = Math.max(1, lay.n || 8);
  const per = mode === 'phone' || rowsChoice === 'fit' ? fitN : rowsChoice;
  const scrolls = mode !== 'phone' && rowsChoice !== 'fit';
  // Back to the first page whenever what is shown changes.
  useEffect(() => { setPage(1); }, [filter, fund, query, channel]);
  // When the rows on a page change (the window was resized), keep the first
  // gift you were looking at on the page.
  const lastPer = useRef(per);
  useEffect(() => {
    if (lastPer.current === per) return;
    const first = (page - 1) * lastPer.current;
    lastPer.current = per;
    setPage(Math.floor(first / per) + 1);
    // Only when `per` changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [per]);
  const paged = pageOf(shown, page, per);
  const drive = !FIXED_FUNDS.includes(fund) ? (driveById.get(fund) || null) : null;

  const replace = (saved) => setGifts((list) => list.map((g) => (g.id === saved.id ? saved : g)));
  const who = (g) => g.donor_name || g.donor_email || 'Anonymous';
  const emailLine = (email, g) => {
    if (!email) return '';
    if (email.sent) return ` ${who(g)} was emailed a thank-you.`;
    return ` The thank-you email was not sent: ${email.reason} You can copy the thank-you link from the gift's details and send it yourself.`;
  };

  // ---- Confirm, failed, refunded, back to pending, email again ----
  const openAsk = (gift, action) => { setAsk({ gift, action }); setAskNote(''); setAskEmail(!!gift.donor_email); };
  const act = async (gift, action, extra = {}) => {
    setBusyId(gift.id);
    setNotice(null);
    try {
      const res = await fetch(API, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actorId, id: gift.id, action, ...extra }),
      });
      const json = await res.json().catch(() => ({}));
      if (!json.success) throw new Error(json.message || 'Could not do that.');
      replace(json.data);
      const said = {
        confirm: `${peso(gift.amount)} from ${who(gift)} is confirmed.${emailLine(json.email, gift)}`,
        fail: `${peso(gift.amount)} from ${who(gift)} is marked failed.`,
        refund: `${peso(gift.amount)} from ${who(gift)} is marked refunded.`,
        reopen: `${peso(gift.amount)} from ${who(gift)} is waiting to be confirmed again.`,
        resend: json.email?.sent ? `The thank-you email went to ${gift.donor_email} again.` : `The email was not sent: ${json.email?.reason || 'unknown reason'}`,
      }[action];
      setNotice({ type: action === 'resend' && !json.email?.sent ? 'warn' : json.email && !json.email.sent ? 'warn' : 'ok', text: said });
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setBusyId(null);
      setAsk(null);
    }
  };
  const runAsk = () => {
    if (!ask) return;
    const { gift, action } = ask;
    if (action === 'delete') { remove(gift); return; }
    act(gift, action, { note: askNote, sendEmail: askEmail });
  };
  const remove = async (gift) => {
    setBusyId(gift.id);
    try {
      const res = await fetch(API, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actorId, id: gift.id }) });
      const json = await res.json().catch(() => ({}));
      if (!json.success) throw new Error(json.message || 'Could not delete it.');
      setGifts((list) => list.filter((g) => g.id !== gift.id));
      setOpenId(null);
      setDrawerOpen(false);
      setNotice({ type: 'ok', text: `The gift ${gift.receipt_no} was deleted.` });
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setBusyId(null);
      setAsk(null);
    }
  };

  // A donation's link is its drive's page, where its hearts drop into the jar;
  // a tithe's or an offering's is its receipt.
  const copyLink = async (gift) => {
    const slug = campaigns.find((c) => c.id === gift.campaign_id && c.is_published !== false)?.slug;
    const url = `${window.location.origin}${slug ? jarPath(slug, gift.token) : receiptPath(gift.token)}`;
    try { await navigator.clipboard.writeText(url); setNotice({ type: 'ok', text: `The thank-you link for ${who(gift)} is copied. Paste it in Messenger or an email.` }); } catch {
      setNotice({ type: 'warn', text: url });
    }
  };
  const copyText = async (text) => {
    try { await navigator.clipboard.writeText(text); setNotice({ type: 'ok', text: `Copied ${text}.` }); } catch { setNotice({ type: 'warn', text }); }
  };

  // ---- Record a gift / edit one ----
  const openForm = (gift = null) => {
    const f = gift ? fromGift(gift) : blank(methods);
    setForm(f);
    setPristine(JSON.stringify(f));
    setFormError('');
    setNotice(null);
  };
  const set = (k, v) => { setFormError(''); setForm((f) => ({ ...f, [k]: v })); };
  const dirty = !!form && JSON.stringify(form) !== pristine;
  const save = async () => {
    if (!form) return;
    setSaving(true);
    setFormError('');
    try {
      const res = await fetch(API, {
        method: form.id ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actorId, id: form.id, gift: toGift(form, methods) }),
      });
      const json = await res.json().catch(() => ({}));
      if (!json.success) throw new Error(json.message || 'Could not save the gift.');
      if (form.id) replace(json.data); else setGifts((list) => [json.data, ...list].sort((a, b) => String(b.given_at).localeCompare(String(a.given_at))));
      setNotice({
        type: json.email && !json.email.sent ? 'warn' : 'ok',
        text: form.id ? `The gift ${json.data.receipt_no} is saved.` : `${peso(json.data.amount)} from ${who(json.data)} is recorded (${json.data.receipt_no}).${emailLine(json.email, json.data)}`,
      });
      setForm(null);
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const method = form ? methods.find((m) => m.id === form.how) : null;
  const open = openId ? gifts.find((g) => g.id === openId) || null : null;
  // Beside the list: the gift picked, or the first one on the page.
  const panelGift = mode === 'panel' ? (open || paged.rows[0] || null) : null;
  const colorOf = (g) => methods.find((m) => m.id === g.method_id)?.logo_color || null;
  const pick = (g) => { setOpenId(g.id); if (mode !== 'panel') setDrawerOpen(true); };
  const closeDrawer = () => { setDrawerOpen(false); setOpenId(null); };
  // The drawer is for narrower windows: widening the window closes it, and
  // narrowing it never opens one on its own.
  useEffect(() => { setDrawerOpen(false); }, [mode]);

  // ---- Measure: rows that fit, and Joy's corner ----
  const notesKey = `${setupNote ? 1 : 0}${!setupNote && !emailReady && !loading ? 1 : 0}${!setupNote && sums.testCards > 0 ? 1 : 0}`;
  useMeasure(() => {
    const body = bodyRef.current;
    const card = cardRef.current;
    const box = boxRef.current;
    if (!body || !card || !box) return;
    const prev = layRef.current;
    const b = body.getBoundingClientRect();
    const c = card.getBoundingClientRect();
    const pagerH = pagerRef.current ? pagerRef.current.offsetHeight : 0;
    // How much of the list's full height Joy would cover, from the bottom.
    const cover = joyCover(c, fit.joy, b.bottom);
    const shrink = Math.max(0, cover - pagerH);
    const room = Math.max(0, box.clientHeight - (shrink - prev.shrink));
    const n = Math.max(1, Math.floor(room / rowH));
    const panel = panelRef.current ? panelRef.current.getBoundingClientRect() : null;
    const panelCover = panel ? joyCover(panel, fit.joy) : 0;
    const next = { shrink, n, joyPager: cover > 0, panelCover, listW: Math.round(c.width) };
    if (next.shrink !== prev.shrink || next.n !== prev.n || next.joyPager !== prev.joyPager || next.panelCover !== prev.panelCover || next.listW !== prev.listW) {
      layRef.current = next;
      setLay(next);
    }
  }, [bodyRef, cardRef, boxRef, panelRef], [mode, fit.h, fit.w, fit.joy, rowH, notesKey, !!drive, loading]);
  const narrow = mode !== 'phone' && lay.listW > 0 && lay.listW < 760;

  const forCell = (g, close = false) => {
    const d = driveOf(g);
    if (!d) return g.fund || 'Offering';
    return (
      <button type="button" className="gd-drv" title={`${d.title}: show only its gifts`}
        onClick={(e) => { e.stopPropagation(); onFund?.(d.id); if (close) closeDrawer(); }}>
        <DriveThumb src={d.image} /><span className="gd-drv-name">{d.title}</span>
      </button>
    );
  };

  // ---- A gift's details: the same in the panel, the drawer and the sheet ----
  const actionsFor = (g) => {
    const ch = giftChannel(g);
    const busy = busyId === g.id;
    if (ch === 'card' && g.status !== 'pending') {
      return g.status === 'successful' ? (
        <>
          {g.donor_email && <button type="button" className="gd-btn" onClick={() => act(g, 'resend')} disabled={busy}>Resend thank-you</button>}
          <button type="button" className="gd-btn is-danger" onClick={() => openAsk(g, 'refund')} disabled={busy}>Refund through Stripe</button>
        </>
      ) : null;
    }
    return (
      <>
        {(g.status === 'pending' || g.status === 'failed') && (
          <button type="button" className="gd-btn is-primary" onClick={() => openAsk(g, 'confirm')} disabled={busy}>{g.status === 'failed' ? 'Confirm it after all' : 'Confirm — it arrived'}</button>
        )}
        {g.status === 'pending' && <button type="button" className="gd-btn" onClick={() => openAsk(g, 'fail')} disabled={busy}>Not found</button>}
        {g.status === 'successful' && g.donor_email && <button type="button" className="gd-btn" onClick={() => act(g, 'resend')} disabled={busy}>Resend thank-you</button>}
        {g.status === 'successful' && <button type="button" className="gd-btn" onClick={() => openAsk(g, 'refund')} disabled={busy}>Mark refunded</button>}
        {g.status !== 'pending' && <button type="button" className="gd-btn" onClick={() => act(g, 'reopen')} disabled={busy}>Back to To confirm</button>}
      </>
    );
  };

  const detailsBody = (g) => {
    const ch = giftChannel(g);
    return (
      <>
        {ch === 'card' && (
          <>
            <CardFace brand={g.method_name} last4={g.card_last4} name={g.donor_name || 'Anonymous'} test={isTestCardGift(g)} />
            {g.status === 'successful' && (
              <div className="gc-good" role="note"><IconShield size={18} /><span>Stripe confirmed this payment{g.email_sent_at ? ' and the thank-you went out on its own' : ''}. There is nothing to check.</span></div>
            )}
            {g.status === 'refunded' && (
              <div className="gc-good is-off" role="note"><IconShield size={18} /><span>{g.status_note || 'Refunded through Stripe.'} It reaches the card in 5–10 days.</span></div>
            )}
          </>
        )}
        {ch === 'qr' && (
          <div className="gc-how">
            <PayTile gift={g} color={colorOf(g)} big />
            <div>
              <ChannelChip channel="qr" />
              <b>{g.method_name || 'App transfer'}</b>
              <p>{g.source === 'admin'
                ? `Found in the church's ${g.method_name || 'account'} history and recorded by ${g.recorded_by_name || 'staff'}.`
                : `The giver scanned the church's ${g.method_name || ''} QR, or sent to its number, and added the reference.`}</p>
            </div>
          </div>
        )}
        {ch === 'person' && (
          <div className="gc-how">
            <PayTile gift={g} big />
            <div>
              <ChannelChip channel="person" />
              <b>{methodLabel(g)}, given in person</b>
              <p>Recorded by {g.recorded_by_name || 'staff'}.</p>
            </div>
          </div>
        )}
        {g.status === 'pending' && ch !== 'card' && (
          <div className="gd-check">
            Find <b>{peso(g.amount)}</b> in the {g.method_name || 'account'} history{g.reference_no ? <> with reference <b>{g.reference_no}</b></> : ''}, then confirm.
          </div>
        )}
        <dl className="gd-kv">
          <div><dt>For</dt><dd>{forCell(g, true)}</dd></div>
          <div><dt>Email</dt><dd>{g.donor_email || '—'}</dd></div>
          <div><dt>Came in</dt><dd><ChannelChip channel={ch} />{isTestCardGift(g) && <TestTag />}</dd></div>
          {ch === 'card' ? (
            <>
              <div><dt>Card</dt><dd>{payTitle(g)}</dd></div>
              <div><dt>Stripe payment</dt><dd className="gc-mono">{g.stripe_payment_intent ? <>{shortId(g.stripe_payment_intent)}<button type="button" className="gd-copy" onClick={() => copyText(g.stripe_payment_intent)} aria-label="Copy the Stripe payment id">Copy</button></> : '—'}</dd></div>
            </>
          ) : (
            <>
              <div><dt>Paid through</dt><dd>{methodLabel(g)}</dd></div>
              <div><dt>Reference</dt><dd>{g.reference_no ? <>{g.reference_no}<button type="button" className="gd-copy" onClick={() => copyText(g.reference_no)} aria-label="Copy the reference">Copy</button></> : '—'}</dd></div>
            </>
          )}
          <div><dt>Receipt no.</dt><dd>{g.receipt_no}</dd></div>
          <div><dt>{ch === 'card' ? 'Paid' : 'Sent'}</dt><dd>{giftWhen(g.given_at, { short: true })}</dd></div>
          {g.source === 'admin' && <div><dt>Recorded by</dt><dd>{g.recorded_by_name || 'Staff'}</dd></div>}
          {g.status === 'successful' && g.donor_email && <div><dt>Thank-you</dt><dd>{g.email_sent_at ? 'Emailed' : 'Not emailed'}</dd></div>}
          {g.status_note && !(ch === 'card' && g.status === 'refunded') && <div><dt>Note</dt><dd>{g.status_note}</dd></div>}
        </dl>
        {g.message && <p className="gd-msg">&ldquo;{g.message}&rdquo;</p>}
        {g.proof_url && (
          <a className="gd-proof" href={g.proof_url} target="_blank" rel="noopener noreferrer" aria-label="Open the screenshot the giver sent">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={g.proof_url} alt="The screenshot the giver sent" />
          </a>
        )}
        <div className="gd-dr-links">
          <a className="gd-link" href={receiptPath(g.token)} target="_blank" rel="noopener noreferrer">View receipt</a>
          {stripePaymentUrl(g) && <a className="gd-link" href={stripePaymentUrl(g)} target="_blank" rel="noopener noreferrer">Open in Stripe ↗</a>}
          {g.status === 'successful' && <button type="button" className="gd-link" onClick={() => copyLink(g)}>Copy thank-you link</button>}
          {/* A card gift's card and payment come from Stripe: not edited here. */}
          {ch !== 'card' && <button type="button" className="gd-link" onClick={() => openForm(g)}>Edit details</button>}
          <button type="button" className="gd-link is-danger" onClick={() => openAsk(g, 'delete')}>Delete</button>
        </div>
      </>
    );
  };

  // ---- The parts of the page ----
  const phone = mode === 'phone';
  const chanTotal = sums.ch.card.v + sums.ch.qr.v + sums.ch.person.v;
  const showPending = () => { setChannel('all'); setFilter('pending'); };
  const filtersOn = (channel !== 'all' ? 1 : 0) + (fund !== 'all' ? 1 : 0);
  const fundSelect = (id, className) => (
    <select id={id} className={className} value={fund} onChange={(e) => onFund?.(e.target.value)} aria-label={id ? undefined : 'Fund'}>
      <option value="all">All funds</option>
      <option value="Tithes">Tithes</option>
      <option value="Offering">Offering</option>
      <option value="drives">All donation drives</option>
      {campaigns.length > 0 && (
        <optgroup label="One drive">
          {campaigns.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
        </optgroup>
      )}
    </select>
  );
  const channelSeg = (labelId) => (
    <div className="gc-seg" role="group" aria-labelledby={labelId}>
      <button type="button" aria-pressed={channel === 'all'} onClick={() => setChannel('all')}>All<em>{counts.ch.all}</em></button>
      {CHANNELS.map((c) => (
        <button key={c.key} type="button" aria-pressed={channel === c.key} onClick={() => setChannel(c.key)}
          title={c.key === 'card' ? 'Card gifts never need confirming. Stripe already did.' : undefined}>
          <c.Icon size={15} />{c.label}<em>{counts.ch[c.key] || 0}</em>
        </button>
      ))}
    </div>
  );
  const search = (
    <label className="gf-search">
      <IconSearch />
      <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name, reference or card ending" aria-label="Search gifts" />
    </label>
  );

  const notes = [];
  if (setupNote) notes.push(<div key="setup" className="gf-note is-warn" role="note">{setupNote}</div>);
  if (!setupNote && !emailReady && !loading) {
    notes.push(<div key="mail" className="gf-note is-warn" role="note">Thank-you emails are not set up yet, so confirming a gift sends nothing. Copy the thank-you link from a gift&apos;s details and send it yourself.</div>);
  }
  if (!setupNote && sums.testCards > 0) {
    notes.push(<div key="test" className="gf-note" role="note"><IconCard size={16} /><span><b>Card giving is in Stripe test mode.</b> Card gifts tagged <TestTag /> moved no real money.</span></div>);
  }

  const summary = !setupNote && (
    <section className="gf-sum" aria-label="Summary">
      <div className={`gf-cell is-confirm ${sums.c.pending ? 'is-hot' : ''}`}>
        <div className="gf-k"><span>To confirm{sums.c.pending > 0 && <span className="gf-k-n"> · {sums.c.pending}</span>}</span></div>
        <div className="gf-v">{peso(sums.c.waiting)}</div>
        <div className="gf-s"><span>{sums.c.pending ? plural(sums.c.pending, sums.c.waitingQr === sums.c.pending ? 'QR gift' : 'gift') : 'Nothing waiting'}</span></div>
        {sums.c.pending > 0 && <button type="button" className="gf-review" onClick={showPending}>Review</button>}
      </div>
      {CHANNELS.map((c) => {
        const v = sums.ch[c.key];
        const pct = share(v.v, chanTotal);
        const how = { card: 'confirmed by Stripe', qr: 'confirmed by you', person: 'recorded' }[c.key];
        return (
          <div key={c.key} className="gf-cell is-chan" title={`${plural(v.n, 'gift')} ${CHANNEL_NOTE[c.key]} in ${sums.year} · ${how}`}>
            <div className="gf-k"><c.Icon size={14} /><span>{phone ? `${c.label} · ${sums.year}` : `${CHANNEL_HEAD[c.key]} in ${sums.year}`}<span className="gf-pct">{phone ? '' : ` · ${pct}%`}</span></span></div>
            <div className="gf-v">{peso(v.v)}</div>
            <div className="gf-s">
              <span className="gf-share" role="img" aria-label={`${pct}% of this year's gifts`}><i style={{ width: `${pct}%`, background: CHANNEL_BAR[c.key] }}></i></span>
              <span>{pct}% · {plural(v.n, 'gift')}</span>
            </div>
          </div>
        );
      })}
      <div className="gf-cell is-fund">
        <div className="gf-k"><span>{sums.year} by fund</span><span className="gf-k-total">{peso(sums.y.total)}</span></div>
        <div className="gf-fund-bar" role="img" aria-label={`Tithes ${peso(sums.y.Tithes)}, offerings ${peso(sums.y.Offering)}, donation drives ${peso(sums.y.Donation)}`}>
          {[['Tithes', sums.y.Tithes], ['Offering', sums.y.Offering], ['Donation', sums.y.Donation]].filter(([, v]) => v > 0).map(([k, v]) => (
            <i key={k} style={{ flex: v, background: FUND_COLORS[k] }}></i>
          ))}
        </div>
        <div className="gf-legend">
          <span title={peso(sums.y.Tithes)}><i style={{ background: FUND_COLORS.Tithes }}></i>Tithes <b>{share(sums.y.Tithes, sums.y.total)}%</b></span>
          <span title={peso(sums.y.Offering)}><i style={{ background: FUND_COLORS.Offering }}></i>Offerings <b>{share(sums.y.Offering, sums.y.total)}%</b></span>
          <span title={peso(sums.y.Donation)}><i style={{ background: FUND_COLORS.Donation }}></i>Drives <b>{share(sums.y.Donation, sums.y.total)}%</b></span>
        </div>
      </div>
    </section>
  );

  const empty = loading ? (
    <div className="gf-empty">Loading…</div>
  ) : shown.length === 0 ? (
    <div className="gf-empty">
      {gifts.length === 0 && !setupNote ? (
        <><strong>No gifts yet</strong>Tithes, offerings and donations sent online appear here, waiting for you to confirm them.</>
      ) : !setupNote && (filter === 'pending' && !query && fund === 'all' && channel !== 'card'
        ? <><strong>Nothing to confirm</strong>Every gift has been checked.</>
        : <><strong>No gifts match</strong>{channel !== 'all' ? `No gifts came in ${CHANNEL_NOTE[channel]} with this status or fund.` : 'Try another status or fund, or clear the search.'}</>)}
    </div>
  ) : null;

  const rowsStyle = { '--gf-n': per };

  const driveBanner = drive && (
    <div className="gd-filter">
      <DriveThumb src={drive.image_url || drive.images?.[0]} />
      <span className="gd-filter-text">Gifts to <b>{drive.title}</b>: {peso(gifts.filter((g) => g.campaign_id === drive.id && g.status === 'successful').reduce((a, g) => a + g.amount, 0))} confirmed{drive.goal_amount ? ` of ${peso(drive.goal_amount)}` : ''}</span>
      {onOpenDrives && !phone && <button type="button" className="gd-link" onClick={onOpenDrives}>Open drives</button>}
      <button type="button" className="gd-link" onClick={() => onFund?.('all')}>Clear</button>
    </div>
  );

  const pager = (
    <FitPager
      ref={pagerRef}
      phone={phone}
      total={shown.length}
      page={paged.page}
      per={per}
      onPage={setPage}
      rowsChoice={rowsChoice}
      fitN={fitN}
      onRows={phone ? null : setRowsChoice}
      joy={lay.joyPager}
      noun="gifts"
    />
  );

  return (
    <div ref={fitRef} className="gd gf" data-mode={mode} data-short={short ? '' : undefined}>
      <header className="gf-head">
        <div className="gf-head-text">
          <h2 className="gf-title">Gifts</h2>
          <p className="gf-sub gf-ell">Confirm QR gifts once you find them in the church&apos;s account. Card gifts confirm themselves through Stripe.</p>
        </div>
        <div className="gf-head-act">
          <a className="gd-btn gf-ext" href={visitorView('/donation')} target="_blank" rel="noopener noreferrer"><IconExternal /><span className="gf-btn-text">View the giving page</span></a>
          <button type="button" className="gd-btn is-primary" onClick={() => openForm()} disabled={!!setupNote || loading}>
            <IconPlus /><span className="gf-btn-long">Record a gift</span><span className="gf-btn-short">Record</span>
          </button>
        </div>
      </header>

      {notes.length > 0 && <div className="gf-notes">{notes}</div>}
      {summary}

      {phone && (
        <>
          <div className="gf-ptabs" role="group" aria-label="Status">
            {STATUS_TABS.map((t) => (
              <button key={t.key} type="button" className="gf-ptab" aria-pressed={(filter || 'all') === t.key} onClick={() => setFilter(t.key)}>
                {t.label}<em>{counts.st[t.key] || 0}</em>
              </button>
            ))}
          </div>
          <div className="gf-ptools">
            {search}
            <button type="button" className="gf-filters" onClick={() => setFiltersOpen(true)} aria-label={filtersOn ? `Filters, ${filtersOn} on` : 'Filters'}>
              <IconFilter />Filters{filtersOn > 0 && <b>{filtersOn}</b>}
            </button>
          </div>
        </>
      )}

      <div className="gf-body" ref={bodyRef}>
        <section
          ref={cardRef}
          className={`gd-card gf-list ${narrow ? 'is-narrow' : ''}`}
          aria-label="Gifts"
          style={lay.shrink > 0 ? { '--gf-card-h': `calc(100% - ${lay.shrink}px)` } : undefined}
        >
          {!phone && (
            <>
              <div className="gf-bar">
                <div className="gf-tabs" role="group" aria-label="Status">
                  {STATUS_TABS.map((t) => (
                    <button key={t.key} type="button" className="gf-tab" aria-pressed={(filter || 'all') === t.key} onClick={() => setFilter(t.key)}>
                      {t.label}<em>{counts.st[t.key] || 0}</em>
                    </button>
                  ))}
                </div>
                {search}
              </div>
              <div className="gf-bar2">
                <span className="gf-bar2-k" id="gvg-channel">Came in through</span>
                {channelSeg('gvg-channel')}
                <label className="gf-fund">Fund{fundSelect()}</label>
              </div>
            </>
          )}
          {driveBanner}
          {!phone && (
            <div className="gf-thead" aria-hidden="true">
              <span>Giver</span><span className="gf-c-for">For</span><span>Paid through</span><span className="gf-c-amt">Amount</span><span>Status</span><span></span>
            </div>
          )}
          <div ref={boxRef} className={`gf-box ${scrolls ? 'is-scroll' : ''}`}>
            {empty || (
              <ul className="gf-rows" style={rowsStyle}>
                {paged.rows.map((g) => {
                  const ch = giftChannel(g);
                  const st = STATUS[g.status] || STATUS.pending;
                  const on = !!panelGift && panelGift.id === g.id;
                  const cls = `${g.status === 'pending' ? ' is-pending' : ''}${g.status === 'failed' || g.status === 'refunded' ? ' is-off' : ''}${busyId === g.id ? ' is-busy' : ''}${on ? ' is-on' : ''}`;
                  const label = `${peso(g.amount)} from ${who(g)}, ${CHANNEL_NOTE[ch]}, ${st.label}. Open details`;
                  if (phone) {
                    return (
                      <li key={g.id} className={`gf-prow${cls}`}>
                        <button type="button" className="gf-open" onClick={() => pick(g)} aria-label={label}></button>
                        <PayTile gift={g} color={colorOf(g)} />
                        <span className="gf-prow-main">
                          <span className="gf-prow-top"><b className="gf-ell">{who(g)}</b><b className="gf-amt">{peso(g.amount)}</b></span>
                          <span className="gf-prow-sub">
                            <span className="gf-ell">{[forText(g), payTitle(g), shortDay(g.given_at)].filter(Boolean).join(' · ')}</span>
                            <Pill tone={st.tone}>{st.label}</Pill>
                          </span>
                        </span>
                        {g.status === 'pending' && (
                          <button type="button" className="gf-tick" onClick={() => openAsk(g, 'confirm')} disabled={busyId === g.id} aria-label={`Confirm ${peso(g.amount)} from ${who(g)}`}>
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                          </button>
                        )}
                      </li>
                    );
                  }
                  return (
                    <li key={g.id} className={`gf-row${cls}`}>
                      <button type="button" className="gf-open" onClick={() => pick(g)} aria-label={label} aria-current={on ? 'true' : undefined}></button>
                      <span className="gf-c-giver">
                        <b className="gf-ell">{who(g)}</b>
                        <small className="gf-ell">{narrow ? `${shortDay(g.given_at)} · ${forText(g)}` : giftWhen(g.given_at, { short: true })}</small>
                      </span>
                      <span className="gf-c-for">{forCell(g)}</span>
                      <span className="gf-c-pay">
                        <span className="gc-pay">
                          <PayTile gift={g} color={colorOf(g)} />
                          <span className="gc-pay-text">
                            <b>{payTitle(g)}</b>
                            <span className="gc-pay-sub">
                              <ChannelChip channel={ch} />
                              {isTestCardGift(g) && <TestTag />}
                              <span className="gc-pay-ref">{paySub(g)}</span>
                            </span>
                          </span>
                        </span>
                      </span>
                      <span className="gf-c-amt">{peso(g.amount)}</span>
                      <span className="gf-c-st"><Pill tone={st.tone}>{st.label}</Pill>{statusBy(g) && <small className="gf-ell">{statusBy(g)}</small>}</span>
                      <span className="gf-c-act">
                        {g.status === 'pending' && (
                          <button type="button" className="gd-btn is-primary" onClick={() => openAsk(g, 'confirm')} disabled={busyId === g.id}>Confirm</button>
                        )}
                        {g.status === 'successful' && ch === 'card' && (
                          <span className="gc-auto" title="Stripe confirmed this payment: nothing to check"><IconShield size={14} />Auto</span>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          {pager}
        </section>

        {mode === 'panel' && (
          <aside ref={panelRef} className="gd-card gf-panel" aria-label={panelGift ? `Gift from ${who(panelGift)}` : 'Gift details'}>
            {panelGift ? (
              <>
                <div className="gf-p-head">
                  <div className="gf-p-top"><Pill tone={STATUS[panelGift.status]?.tone || 'wa'}>{STATUS[panelGift.status]?.label || 'To confirm'}</Pill><span className="gf-p-no">{panelGift.receipt_no}</span></div>
                  <div className="gf-p-big">{peso(panelGift.amount)}</div>
                  <div className="gf-p-who">from <b>{who(panelGift)}</b></div>
                  {(() => { const a = actionsFor(panelGift); return a ? <div className="gf-p-acts">{a}</div> : null; })()}
                </div>
                <div className="gf-p-body" style={lay.panelCover > 0 ? { paddingBottom: 14 + lay.panelCover } : undefined}>{detailsBody(panelGift)}</div>
              </>
            ) : (
              <p className="gf-p-empty">{loading ? 'Loading…' : 'Pick a gift to see its details here.'}</p>
            )}
          </aside>
        )}
      </div>

      <Toast notice={notice} onClose={() => setNotice(null)} />

      {mode !== 'panel' && drawerOpen && open && (
        <Drawer
          label={`Gift from ${who(open)}`}
          onClose={closeDrawer}
          head={(
            <>
              <Pill tone={STATUS[open.status]?.tone || 'wa'}>{STATUS[open.status]?.label}</Pill>
              <div className="gd-dr-big">{peso(open.amount)}</div>
              <div className="gd-dr-who">from {who(open)}</div>
            </>
          )}
          foot={actionsFor(open)}
        >
          {detailsBody(open)}
        </Drawer>
      )}

      {filtersOpen && (
        <Modal
          small
          title="Filters"
          onClose={() => setFiltersOpen(false)}
          footer={(
            <>
              <button type="button" className="sm-btn" onClick={() => { setChannel('all'); onFund?.('all'); }} disabled={!filtersOn}>Clear</button>
              <button type="button" className="sm-btn is-primary" onClick={() => setFiltersOpen(false)}>Show {plural(shown.length, 'gift')}</button>
            </>
          )}
        >
          <div className="gd gf-fsheet">
            <div>
              <p className="sm-label" id="gvg-fchannel">Came in through</p>
              {channelSeg('gvg-fchannel')}
            </div>
            <Field id="gvg-ffund" label="Fund">
              {fundSelect('gvg-ffund', 'sm-input')}
            </Field>
          </div>
        </Modal>
      )}

      {ask && (
        <Modal
          small
          title={{
            confirm: 'Confirm this gift?',
            fail: 'Mark this gift as failed?',
            refund: giftChannel(ask.gift) === 'card' ? 'Refund this card gift?' : hitpayRefundable(ask.gift) ? 'Refund this HitPay gift?' : 'Mark this gift as refunded?',
            delete: 'Delete this gift?',
          }[ask.action]}
          onClose={() => { if (busyId !== ask.gift.id) setAsk(null); }}
          busy={busyId === ask.gift.id}
          initialFocus=".gvm-ask-cancel"
          footer={(
            <>
              <button type="button" className="sm-btn gvm-ask-cancel" onClick={() => setAsk(null)} disabled={busyId === ask.gift.id}>Cancel</button>
              <button
                type="button"
                className={`sm-btn ${ask.action === 'delete' || ask.action === 'fail' ? 'is-danger-solid' : 'is-primary'}`}
                onClick={runAsk}
                disabled={busyId === ask.gift.id}
              >
                {busyId === ask.gift.id ? 'Working…' : { confirm: 'Yes, it arrived', fail: 'Mark as failed', refund: giftChannel(ask.gift) === 'card' ? 'Refund through Stripe' : hitpayRefundable(ask.gift) ? 'Refund through HitPay' : 'Mark as refunded', delete: 'Delete' }[ask.action]}
              </button>
            </>
          )}
        >
          <div className="gvm-ask">
            <dl className="gvm-facts">
              <div><dt>Amount</dt><dd>{peso(ask.gift.amount)}</dd></div>
              <div><dt>From</dt><dd>{ask.gift.donor_name || 'Anonymous'}{ask.gift.donor_email ? ` (${ask.gift.donor_email})` : ''}</dd></div>
              <div><dt>Sent through</dt><dd>{methodLabel(ask.gift)}</dd></div>
              <div><dt>Reference</dt><dd>{ask.gift.reference_no || '—'}</dd></div>
              <div><dt>When</dt><dd>{giftWhen(ask.gift.given_at, { short: true })}</dd></div>
            </dl>
            {ask.action === 'confirm' && (
              <>
                <p className="sm-confirm-text">Confirm it only once you have found this amount and reference number in the church&apos;s {ask.gift.method_name} history.</p>
                {ask.gift.donor_email && (
                  <Switch
                    checked={askEmail}
                    onChange={setAskEmail}
                    title="Email the giver a thank-you"
                    text={emailReady ? 'With the receipt, and a link to see the gift drop into the giving jar.' : 'Emails are not set up yet, so nothing will be sent.'}
                  />
                )}
              </>
            )}
            {ask.action === 'refund' && giftChannel(ask.gift) === 'card' && (
              <p className="sm-confirm-text">Stripe sends {peso(ask.gift.amount)} back to the {payTitle(ask.gift)} card. The giver sees it in 5–10 days.</p>
            )}
            {ask.action === 'refund' && hitpayRefundable(ask.gift) && (
              <p className="sm-confirm-text">HitPay sends {peso(ask.gift.amount)} back to the giver&apos;s {String(ask.gift.method_name || 'GCash').replace(/\s*\(HitPay\)$/, '')}.</p>
            )}
            {ask.action === 'refund' && byHitpay(ask.gift) && !hitpayRefundable(ask.gift) && (
              <p className="sm-confirm-text">QR Ph payments cannot be refunded through HitPay. Send {peso(ask.gift.amount)} back to the giver yourself, then mark it here.</p>
            )}
            {(ask.action === 'fail' || ask.action === 'refund') && (
              <Field id="gvm-ask-note" label="A note for the giver" optional below={<p className="sm-hint">Shown on their receipt.</p>}>
                <textarea id="gvm-ask-note" className="sm-input" rows={2} maxLength={300} value={askNote} onChange={(e) => setAskNote(e.target.value)} placeholder={ask.action === 'fail' ? 'e.g. No transfer with this reference number reached our GCash.' : 'e.g. Sent back to your GCash on Nov 28.'} />
              </Field>
            )}
            {ask.action === 'delete' && (
              <p className="sm-confirm-text">The gift {ask.gift.receipt_no} and its receipt are removed for good. To keep a record, mark it failed instead.</p>
            )}
          </div>
        </Modal>
      )}

      {form && (
        <Modal
          title={form.id ? 'Edit gift' : 'Record a gift'}
          subtitle={form.id ? 'Correct the details. Confirming, failing and refunding are in the gift\'s details.' : 'For a gift given in person, or one you found before it was sent through the page.'}
          onClose={() => { if (!saving) setForm(null); }}
          busy={saving}
          dirty={dirty}
          initialFocus={`#${FORM_ID}-amount`}
          footer={(
            <>
              {formError && <p className="sm-foot-error" role="alert">{formError}</p>}
              <button type="button" className="sm-btn" onClick={() => setForm(null)} disabled={saving}>Cancel</button>
              <button type="button" className="sm-btn is-primary" onClick={save} disabled={saving}>
                {saving ? 'Saving…' : form.id ? 'Save changes' : form.status === 'successful' ? 'Record as confirmed' : 'Record to confirm later'}
              </button>
            </>
          )}
        >
          <div className="sm-fields gvm-form">
            <div className="sm-two">
              <Field id={`${FORM_ID}-amount`} label="Amount" required>
                <input id={`${FORM_ID}-amount`} className="sm-input" inputMode="decimal" value={form.amount} onChange={(e) => set('amount', e.target.value.replace(/[^\d.,]/g, ''))} placeholder="₱ 500" />
              </Field>
              <Field id={`${FORM_ID}-when`} label="Date and time" required>
                <input id={`${FORM_ID}-when`} type="datetime-local" className="sm-input" value={form.given_at} onChange={(e) => set('given_at', e.target.value)} />
              </Field>
            </div>

            <div className="sm-two">
              <Field id={`${FORM_ID}-fund`} label="Fund or purpose" required>
                <select id={`${FORM_ID}-fund`} className="sm-input" value={form.campaign_id ? 'Donation' : form.fund} disabled={!!form.campaign_id} onChange={(e) => set('fund', e.target.value)}>
                  {FUNDS.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
                </select>
              </Field>
              <Field id={`${FORM_ID}-appeal`} label="Donation drive" optional>
                <select id={`${FORM_ID}-appeal`} className="sm-input" value={form.campaign_id} onChange={(e) => set('campaign_id', e.target.value)}>
                  <option value="">None</option>
                  {campaigns.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
                </select>
              </Field>
            </div>

            <div className="sm-two">
              <Field id={`${FORM_ID}-how`} label="Given through" required>
                <select id={`${FORM_ID}-how`} className="sm-input" value={form.how} onChange={(e) => set('how', e.target.value)}>
                  {methods.filter((m) => m.category !== 'cash').map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                  <option value="Cash">Cash</option>
                  <option value="Card">Card</option>
                  <option value="Other">Other…</option>
                </select>
              </Field>
              {form.how === 'Card' ? (
                <Field id={`${FORM_ID}-last4`} label="Card ending in" optional>
                  <input id={`${FORM_ID}-last4`} className="sm-input" inputMode="numeric" maxLength={4} value={form.card_last4} onChange={(e) => set('card_last4', e.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="4242" />
                </Field>
              ) : form.how === 'Other' ? (
                <Field id={`${FORM_ID}-other`} label="What it was" required>
                  <input id={`${FORM_ID}-other`} className="sm-input" maxLength={60} value={form.other || ''} onChange={(e) => set('other', e.target.value)} placeholder="e.g. Cheque" />
                </Field>
              ) : (
                <Field id={`${FORM_ID}-ref`} label="Reference number" optional>
                  <input id={`${FORM_ID}-ref`} className="sm-input is-code" maxLength={40} value={form.reference_no} onChange={(e) => set('reference_no', e.target.value)} placeholder={method ? `From the ${method.name} receipt` : 'If there is one'} />
                </Field>
              )}
            </div>
            {(form.how === 'Card' || form.how === 'Other') && (
              <Field id={`${FORM_ID}-ref2`} label="Reference number" optional>
                <input id={`${FORM_ID}-ref2`} className="sm-input is-code" maxLength={40} value={form.reference_no} onChange={(e) => set('reference_no', e.target.value)} />
              </Field>
            )}

            <div className="sm-two">
              <Field id={`${FORM_ID}-name`} label="Giver's name" optional>
                <input id={`${FORM_ID}-name`} className="sm-input" maxLength={100} value={form.donor_name} onChange={(e) => set('donor_name', e.target.value)} placeholder="Empty for anonymous" />
              </Field>
              <Field id={`${FORM_ID}-email`} label="Giver's email" optional>
                <input id={`${FORM_ID}-email`} type="email" className="sm-input" maxLength={200} value={form.donor_email} onChange={(e) => set('donor_email', e.target.value)} placeholder="For the receipt" />
              </Field>
            </div>

            <Field id={`${FORM_ID}-note`} label="Note" optional>
              <textarea id={`${FORM_ID}-note`} className="sm-input" rows={2} maxLength={500} value={form.message} onChange={(e) => set('message', e.target.value)} />
            </Field>

            {!form.id && (
              <>
                <Switch
                  checked={form.status === 'successful'}
                  onChange={(v) => set('status', v ? 'successful' : 'pending')}
                  title="It is in the church's account"
                  text={form.status === 'successful' ? 'Recorded as confirmed.' : 'Recorded as To confirm, to check later.'}
                />
                {form.status === 'successful' && form.donor_email.trim() && (
                  <Switch
                    checked={form.send_email}
                    onChange={(v) => set('send_email', v)}
                    title="Email the giver a thank-you"
                    text={emailReady ? 'With the receipt and the giving jar link.' : 'Emails are not set up yet, so nothing will be sent.'}
                  />
                )}
              </>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
