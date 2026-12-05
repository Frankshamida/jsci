'use client';

// Dashboard > Giving > Donation drives: what the church asks people to
// donate to - "Typhoon Relief", "Building Fund". Each has its own page
// (/donation/<slug>) with up to 8 photos, its story, and its jar, which fills
// toward the goal as donations are confirmed. A featured drive is also shown,
// like a quiet advertisement, beside the News articles, in the Community Hub
// and on the home page, until the day it ends.
//
// The page fits the window, with no page scroll (useDeskFit, givingFit.css):
// as many drive cards as fit, with pages for the rest. A short window shows
// each drive as a row instead of a tall card; a phone shows one per row.
//
// The window shows the card exactly as people will see it while it is typed.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import GivingCard from '@/components/giving/GivingCard';
import { campaignEnds, campaignOpen, campaignPath, peso } from '@/lib/giving';
import { Confirm, Field, ManageMenu, Modal, Switch } from '@/components/social/kit';
import { JAR_IMAGE, Pill, pageOf, sized } from '@/components/giving/desk';
import { visitorView } from '@/lib/insidePaths';
import { joyCover, useDeskFit, useMeasure } from './useDeskFit';
import { FitPager, IconDots, IconExternal, IconPlus, IconSearch, Toast } from './fitParts';

const MAX_PHOTOS = 8;
const plural = (n, one, many = `${one}s`) => `${Number(n || 0).toLocaleString('en-US')} ${n === 1 ? one : many}`;

const API = '/api/giving/manage/campaigns';
const FORM_ID = 'gva';
const CREATE = 'create'; // the "Create a drive" tile, first in the grid
const TABS = [
  { key: 'all', label: 'All' },
  { key: 'running', label: 'Taking gifts' },
  { key: 'ended', label: 'Ended' },
  { key: 'hidden', label: 'Hidden' },
];

const blank = () => ({ title: '', summary: '', story: '', images: [], goal_amount: '', ends_on: '', is_published: true, is_featured: true });
const fromCampaign = (c) => ({
  id: c.id,
  title: c.title || '',
  summary: c.summary || '',
  story: c.story || '',
  images: Array.isArray(c.images) && c.images.length ? c.images : c.image_url ? [c.image_url] : [],
  goal_amount: c.goal_amount != null ? String(c.goal_amount) : '',
  ends_on: c.ends_on || '',
  is_published: c.is_published !== false,
  is_featured: c.is_featured !== false,
});

// Where a drive stands, said once.
const standing = (c) => {
  if (!c.is_published) return { tone: 'of', label: 'Hidden' };
  if (!campaignOpen(c)) return { tone: 'of', label: 'Ended' };
  return c.is_featured ? { tone: 'wa', label: 'Featured' } : { tone: 'ok', label: 'Taking gifts' };
};

// A phone photo is 3-10 MB; a serverless request takes 4.5 MB.
async function shrink(file) {
  if (file.size <= 1.5 * 1024 * 1024) return file;
  try {
    const imageCompression = (await import('browser-image-compression')).default;
    return await imageCompression(file, { maxSizeMB: 1.5, maxWidthOrHeight: 1600, useWebWorker: true });
  } catch { return file; }
}

export default function CampaignsManager({ actorId, onSeeGifts }) {
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [setupNote, setSetupNote] = useState('');
  const [notice, setNotice] = useState(null);
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState(null);
  const [form, setForm] = useState(null);
  const [pristine, setPristine] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [formError, setFormError] = useState('');
  const [confirm, setConfirm] = useState(null);

  // ---- The window ----
  const [fitRef, fit] = useDeskFit();
  const phone = !!fit.w && fit.w < 640;
  const short = fit.h > 0 && fit.h < (phone ? 660 : 690);
  const bodyRef = useRef(null);
  const wrapRef = useRef(null);
  const boxRef = useRef(null);
  const pagerRef = useRef(null);
  const [lay, setLay] = useState({ shrink: 0, boxH: 0, boxW: 0, joyPager: false });
  const layRef = useRef(lay);
  layRef.current = lay;

  const load = useCallback(async () => {
    if (!actorId) return;
    setLoading(true);
    try {
      const res = await fetch(`${API}?actorId=${encodeURIComponent(actorId)}`, { cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (res.status === 503) { setSetupNote(json.message); setList([]); return; }
      if (!json.success) throw new Error(json.message || 'Could not load the donation drives.');
      setSetupNote('');
      setList(json.data || []);
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  }, [actorId]);
  useEffect(() => { load(); }, [load]);

  const counts = useMemo(() => {
    const open = list.filter((c) => c.is_published && campaignOpen(c));
    // The open drive whose end date comes first.
    const soon = open.filter((c) => c.ends_on).sort((a, b) => String(a.ends_on).localeCompare(String(b.ends_on)))[0] || null;
    return {
      running: open.length,
      featured: open.filter((c) => c.is_featured).length,
      hidden: list.filter((c) => !c.is_published).length,
      ended: list.filter((c) => c.is_published && !campaignOpen(c)).length,
      raised: list.reduce((t, c) => t + (Number(c.raised) || 0), 0),
      gifts: list.reduce((t, c) => t + (Number(c.gifts) || 0), 0),
      soon,
    };
  }, [list]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return list.filter((c) => {
      if (filter === 'running' && !(c.is_published && campaignOpen(c))) return false;
      if (filter === 'hidden' && c.is_published) return false;
      if (filter === 'ended' && !(c.is_published && !campaignOpen(c))) return false;
      return !q || `${c.title} ${c.summary || ''} ${c.story || ''}`.toLowerCase().includes(q);
    });
  }, [list, filter, query]);

  const openForm = (c = null) => {
    const f = c ? fromCampaign(c) : blank();
    setForm(f);
    setPristine(JSON.stringify(f));
    setFormError('');
    setNotice(null);
  };
  const set = (k, v) => { setFormError(''); setForm((f) => ({ ...f, [k]: v })); };
  const dirty = !!form && JSON.stringify(form) !== pristine;

  // Photos, one after another, up to 8 in all.
  const upload = async (files) => {
    const picked = [...(files || [])];
    if (!picked.length) return;
    const room = MAX_PHOTOS - (form?.images.length || 0);
    if (room <= 0) { setFormError(`A drive can have up to ${MAX_PHOTOS} photos.`); return; }
    const pick = picked.slice(0, room);
    if (pick.some((f) => !/^image\/(jpeg|png|webp)$/.test(f.type))) { setFormError('Use JPG, PNG or WebP photos.'); return; }
    setUploading(true);
    setFormError(picked.length > room ? `Only ${room} more ${room === 1 ? 'photo fits' : 'photos fit'}; the rest were left out.` : '');
    try {
      for (const file of pick) {
        const small = await shrink(file);
        const body = new FormData();
        body.append('actorId', actorId);
        body.append('file', small, small.name || file.name || 'drive.jpg');
        const res = await fetch('/api/giving/upload', { method: 'POST', body });
        const json = await res.json().catch(() => ({}));
        if (!json.success) throw new Error(json.message || 'A photo could not be uploaded.');
        setForm((f) => ({ ...f, images: [...f.images, json.data.url].slice(0, MAX_PHOTOS) }));
      }
    } catch (err) {
      setFormError(err.message);
    } finally {
      setUploading(false);
    }
  };
  const removePhoto = (url) => setForm((f) => ({ ...f, images: f.images.filter((u) => u !== url) }));
  const makeCover = (url) => setForm((f) => ({ ...f, images: [url, ...f.images.filter((u) => u !== url)] }));

  const save = async () => {
    if (!form) return;
    if (form.title.trim().length < 3) { setFormError('Give the drive a title.'); return; }
    setSaving(true);
    setFormError('');
    try {
      const res = await fetch(API, {
        method: form.id ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actorId, id: form.id, campaign: form }),
      });
      const json = await res.json().catch(() => ({}));
      if (!json.success) throw new Error(json.message || 'Could not save the drive.');
      const saved = json.data;
      const before = list.find((c) => c.id === saved.id);
      setList((l) => (before ? l.map((c) => (c.id === saved.id ? saved : c)) : [saved, ...l]));
      const where = saved.is_published ? `at ${campaignPath(saved.slug)}${saved.is_featured ? ', and shows beside the News and in the Community Hub within a minute' : ''}` : 'hidden, until you show it';
      setNotice({ type: 'ok', text: before ? `"${saved.title}" is saved.${before.slug !== saved.slug ? ` Its address is now ${campaignPath(saved.slug)}.` : ''}` : `"${saved.title}" is up, ${where}.` });
      setForm(null);
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const act = async (c, action) => {
    setBusyId(c.id);
    setNotice(null);
    try {
      const res = await fetch(API, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actorId, id: c.id, action }) });
      const json = await res.json().catch(() => ({}));
      if (!json.success) throw new Error(json.message || 'Could not do that.');
      setList((l) => l.map((x) => (x.id === c.id ? json.data : x)));
      setNotice({
        type: 'ok',
        text: {
          publish: `"${c.title}" is on the website again.`,
          hide: `"${c.title}" is hidden from the website.`,
          feature: `"${c.title}" is featured. It shows beside the News, in the Community Hub and on the home page within a minute.`,
          unfeature: `"${c.title}" is no longer featured. It stays on the Donate page.`,
        }[action],
      });
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setBusyId(null);
    }
  };

  const remove = async () => {
    const c = confirm;
    setBusyId(c.id);
    try {
      const res = await fetch(API, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actorId, id: c.id }) });
      const json = await res.json().catch(() => ({}));
      if (!json.success) throw new Error(json.message || 'Could not delete it.');
      setList((l) => l.filter((x) => x.id !== c.id));
      setNotice({ type: 'ok', text: `"${c.title}" is deleted. Its gifts are kept, with its name on them.` });
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setBusyId(null);
      setConfirm(null);
    }
  };

  const copyLink = async (c) => {
    const url = `${window.location.origin}${campaignPath(c.slug)}`;
    try { await navigator.clipboard.writeText(url); setNotice({ type: 'ok', text: `The link to "${c.title}" is copied.` }); } catch { setNotice({ type: 'warn', text: url }); }
  };

  // The card as it will look, from what is typed.
  const preview = form ? {
    slug: 'preview',
    title: form.title.trim() || 'Your drive\'s title',
    summary: form.summary.trim(),
    image_url: form.images[0] || null,
    goal_amount: Number(String(form.goal_amount).replace(/[^\d.]/g, '')) || null,
    ends_on: form.ends_on || null,
    raised: list.find((c) => c.id === form.id)?.raised || 0,
    gifts: list.find((c) => c.id === form.id)?.gifts || 0,
  } : null;

  const canCreate = !setupNote && !loading;

  // ---- Measure: the room for the drives, and Joy's corner ----
  useMeasure(() => {
    const body = bodyRef.current;
    const wrap = wrapRef.current;
    const box = boxRef.current;
    if (!body || !wrap || !box) return;
    const prev = layRef.current;
    const b = body.getBoundingClientRect();
    const w = wrap.getBoundingClientRect();
    const pagerH = pagerRef.current ? pagerRef.current.offsetHeight : 0;
    const cover = joyCover(w, fit.joy, b.bottom);
    const shrinkBy = Math.max(0, cover - pagerH);
    const next = {
      shrink: shrinkBy,
      boxH: Math.max(0, Math.round(box.clientHeight - (shrinkBy - prev.shrink))),
      boxW: Math.round(box.clientWidth),
      joyPager: cover > 0,
    };
    if (next.shrink !== prev.shrink || next.boxH !== prev.boxH || next.boxW !== prev.boxW || next.joyPager !== prev.joyPager) {
      layRef.current = next;
      setLay(next);
    }
  }, [bodyRef, wrapRef, boxRef], [phone, fit.h, fit.w, fit.joy, short, loading, !!setupNote]);

  // How the drives are laid out: tall cards when two rows of them fit, rows
  // of drives when only one would, one per row on a phone.
  const grid = useMemo(() => {
    const { boxH, boxW } = lay;
    if (!boxH || !boxW) return { kind: phone ? 'rows' : 'cards', cols: phone ? 1 : 4, rows: 2 };
    if (phone) {
      const rowMin = short ? 74 : 88;
      return { kind: 'rows', cols: 1, rows: Math.max(1, Math.floor((boxH + 8) / (rowMin + 8))), gap: 8 };
    }
    const gap = short ? 12 : 16;
    const cols = boxW >= 1040 ? 4 : boxW >= 760 ? 3 : 2;
    const cardMin = short ? 214 : 236;
    const fits = Math.floor((boxH + gap) / (cardMin + gap));
    if (fits >= 2) {
      // Not taller than a card looks good: about 0.8 of its width.
      const cardW = (boxW - gap * (cols - 1)) / cols;
      const ideal = Math.min(420, Math.max(cardMin, cardW * 0.8));
      const rows = Math.min(fits, Math.max(2, Math.round((boxH + gap) / (ideal + gap))));
      return { kind: 'cards', cols, rows };
    }
    const rcols = boxW >= 1240 ? 3 : boxW >= 700 ? 2 : 1;
    return { kind: 'rows', cols: rcols, rows: Math.max(1, Math.floor((boxH + 12) / (88 + 12))) };
  }, [lay, phone, short]);
  const per = Math.max(1, grid.cols * grid.rows);
  const withTile = grid.kind === 'cards' && canCreate && (filter === 'all' || filter === 'running') && !query.trim();
  const items = useMemo(() => (withTile ? [CREATE, ...shown] : shown), [withTile, shown]);

  useEffect(() => { setPage(1); }, [filter, query]);
  const lastPer = useRef(per);
  useEffect(() => {
    if (lastPer.current === per) return;
    const first = (page - 1) * lastPer.current;
    lastPer.current = per;
    setPage(Math.floor(first / per) + 1);
    // Only when `per` changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [per]);
  const paged = pageOf(items, page, per);
  const onPage = paged.rows.filter((x) => x !== CREATE);
  const firstAt = onPage.length ? shown.indexOf(onPage[0]) + 1 : 0;
  const rangeText = `${firstAt}–${firstAt ? firstAt + onPage.length - 1 : 0} of ${shown.length}${phone ? '' : ` ${shown.length === 1 ? 'drive' : 'drives'}`}`;

  // The More menu, without a line at either end or two lines together.
  const menuFor = (c, open, withMain) => [
    withMain && onSeeGifts && { label: 'Gifts', onClick: () => onSeeGifts(c.id) },
    withMain && { label: 'Edit', onClick: () => openForm(c) },
    withMain && { divider: true },
    c.is_published && { label: 'View on the website', href: campaignPath(c.slug) },
    c.is_published && { label: 'Copy the link', onClick: () => copyLink(c) },
    { divider: true },
    c.is_published && open && (c.is_featured
      ? { label: 'Stop featuring it', onClick: () => act(c, 'unfeature') }
      : { label: 'Feature it beside the News', onClick: () => act(c, 'feature') }),
    c.is_published
      ? { label: 'Hide from the website', onClick: () => act(c, 'hide') }
      : { label: 'Show on the website', onClick: () => act(c, 'publish') },
    { label: 'Delete', danger: true, onClick: () => setConfirm(c) },
  ].filter(Boolean).filter((it, i, all) => !it.divider || (i > 0 && i < all.length - 1 && !all[i - 1].divider));

  const facts = (c) => {
    const goal = Number(c.goal_amount) || 0;
    const raised = Number(c.raised) || 0;
    const pct = goal ? Math.round((raised / goal) * 100) : null;
    const open = campaignOpen(c);
    return { goal, raised, pct, open, img: c.image_url || c.images?.[0] || null, st: standing(c), ends: open ? (campaignEnds(c) || 'No end date') : c.ends_on ? 'Ended' : '' };
  };

  const card = (c) => {
    const { goal, raised, pct, open, img, st, ends } = facts(c);
    return (
      <article key={c.id} className={`gf-drive ${!c.is_published || !open ? 'is-off' : ''}`} aria-busy={busyId === c.id}>
        <div className="gf-cover">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={img ? sized(img, 720, 400) : JAR_IMAGE} className={img ? '' : 'is-jar'} alt="" loading="lazy" decoding="async" />
          <Pill tone={st.tone}>{st.label}</Pill>
        </div>
        <div className="gf-dbody">
          <h3 className="gf-ell" title={c.title}>{c.title}</h3>
          <span className="gd-meter" role="img" aria-label={pct != null ? `${pct}% of the goal` : 'No goal set'}><span style={{ width: `${pct != null ? Math.min(100, pct) : 0}%` }}></span></span>
          <div className="gd-mrow">
            <span><b>{peso(raised)}</b>{goal ? ` of ${peso(goal)}` : ' raised'}</span>
            {pct != null && <b>{pct}%</b>}
          </div>
          <div className="gd-mrow">
            <span>{plural(Number(c.gifts) || 0, 'gift')}</span>
            <span>{ends}</span>
          </div>
          <div className="gf-dacts">
            {onSeeGifts && <button type="button" className="gd-btn" onClick={() => onSeeGifts(c.id)}>Gifts</button>}
            <button type="button" className="gd-btn" onClick={() => openForm(c)} disabled={busyId === c.id}>Edit</button>
            <ManageMenu label="More" disabled={busyId === c.id} items={menuFor(c, open, false)} />
          </div>
        </div>
      </article>
    );
  };

  const row = (c) => {
    const { goal, raised, pct, open, img, st, ends } = facts(c);
    return (
      <article key={c.id} className={`gf-drow ${!c.is_published || !open ? 'is-off' : ''}`} aria-busy={busyId === c.id}>
        <span className="gf-dthumb" aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={img ? sized(img, 128, 128) : JAR_IMAGE} className={img ? '' : 'is-jar'} alt="" loading="lazy" decoding="async" />
        </span>
        <div className="gf-drow-main">
          <div className="gf-drow-top"><h3 className="gf-ell" title={c.title}>{c.title}</h3><Pill tone={st.tone}>{st.label}</Pill></div>
          <span className="gd-meter" role="img" aria-label={pct != null ? `${pct}% of the goal` : 'No goal set'}><span style={{ width: `${pct != null ? Math.min(100, pct) : 0}%` }}></span></span>
          <div className="gf-drow-meta">
            <span><b>{peso(raised)}</b>{goal ? ` of ${peso(goal)} · ${pct}%` : ' raised, no goal'}{phone ? '' : ` · ${plural(Number(c.gifts) || 0, 'gift')}`}</span>
            <span>{ends}</span>
          </div>
        </div>
        <div className="gf-drow-acts">
          {!phone && onSeeGifts && <button type="button" className="gd-btn" onClick={() => onSeeGifts(c.id)}>Gifts</button>}
          {!phone && <button type="button" className="gd-btn" onClick={() => openForm(c)} disabled={busyId === c.id}>Edit</button>}
          <ManageMenu
            label={phone ? <><IconDots /><span className="gf-sr">More for {c.title}</span></> : 'More'}
            disabled={busyId === c.id}
            items={menuFor(c, open, phone)}
          />
        </div>
      </article>
    );
  };

  const soon = counts.soon;
  const soonFacts = soon ? facts(soon) : null;

  return (
    <div ref={fitRef} className="gd gf" data-mode={phone ? 'phone' : 'grid'} data-short={short ? '' : undefined}>
      <header className="gf-head">
        <div className="gf-head-text">
          <h2 className="gf-title">Donation drives</h2>
          <p className="gf-sub gf-ell">Each drive gets its own page and a jar that fills toward the goal.</p>
        </div>
        <div className="gf-head-act">
          <a className="gd-btn gf-ext" href={visitorView('/donation')} target="_blank" rel="noopener noreferrer"><IconExternal /><span className="gf-btn-text">View the giving page</span></a>
          <button type="button" className="gd-btn is-primary" onClick={() => openForm()} disabled={!canCreate}>
            <IconPlus /><span className="gf-btn-long">Create a drive</span><span className="gf-btn-short">Create</span>
          </button>
        </div>
      </header>

      {setupNote && <div className="gf-notes"><div className="gf-note is-warn" role="note">{setupNote}</div></div>}

      {!setupNote && (
        <section className="gf-sum is-four" aria-label="Summary">
          <div className="gf-cell">
            <div className="gf-k"><span>Taking gifts now</span></div>
            <div className="gf-v">{counts.running}{phone && counts.featured > 0 && <span className="gf-v-note"> · {counts.featured} featured</span>}</div>
            <div className="gf-s gf-dsub"><span>{counts.featured} featured on the website</span></div>
          </div>
          <div className="gf-cell">
            <div className="gf-k"><span>Raised by all drives</span></div>
            <div className="gf-v">{peso(counts.raised)}</div>
            <div className="gf-s gf-dsub"><span>{plural(counts.gifts, 'gift')}</span>{onSeeGifts && <button type="button" className="gd-link" onClick={() => onSeeGifts('drives')}>See gifts</button>}</div>
          </div>
          <div className={`gf-cell ${soon ? 'is-hot' : ''}`}>
            <div className="gf-k"><span>Ending soon{soon && (phone || short) ? ` · ${campaignEnds(soon)?.replace(/^Ends /, '')}` : ''}</span></div>
            <div className={`gf-v ${soon ? 'is-name' : ''}`} title={soon?.title}>{soon ? soon.title : '—'}</div>
            <div className="gf-s gf-dsub"><span>{soon ? `${campaignEnds(soon)}${soonFacts.pct != null ? ` · ${soonFacts.pct}% of its goal` : ` · ${peso(soonFacts.raised)} raised`}` : 'No open drive has an end date'}</span></div>
          </div>
          <div className="gf-cell">
            <div className="gf-k"><span>Ended or hidden</span></div>
            <div className="gf-v">{counts.ended + counts.hidden}</div>
            <div className="gf-s gf-dsub"><span>{counts.ended} ended · {counts.hidden} hidden</span></div>
          </div>
        </section>
      )}

      {phone ? (
        <>
          <div className="gf-ptabs" role="group" aria-label="Show">
            {TABS.map((t) => (
              <button key={t.key} type="button" className="gf-ptab" aria-pressed={filter === t.key} onClick={() => setFilter(t.key)}>
                {t.label}<em>{{ all: list.length, running: counts.running, ended: counts.ended, hidden: counts.hidden }[t.key]}</em>
              </button>
            ))}
          </div>
          <div className="gf-ptools">
            <label className="gf-search">
              <IconSearch />
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search drives" aria-label="Search drives" />
            </label>
          </div>
        </>
      ) : (
        <div className="gf-dbar">
          <div className="gf-tabs" role="group" aria-label="Show">
            {TABS.map((t) => (
              <button key={t.key} type="button" className="gf-tab" aria-pressed={filter === t.key} onClick={() => setFilter(t.key)}>
                {t.label}<em>{{ all: list.length, running: counts.running, ended: counts.ended, hidden: counts.hidden }[t.key]}</em>
              </button>
            ))}
          </div>
          <label className="gf-search">
            <IconSearch />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search drives" aria-label="Search drives" />
          </label>
        </div>
      )}

      <div className="gf-body" ref={bodyRef}>
        <div ref={wrapRef} className="gf-dwrap" style={lay.shrink > 0 ? { '--gf-card-h': `calc(100% - ${lay.shrink}px)` } : undefined}>
          <div ref={boxRef} className="gf-dbox">
            {loading ? (
              <div className="gf-dempty">Loading…</div>
            ) : items.length === 0 ? (
              <div className="gf-dempty">
                {list.length === 0 && !setupNote
                  ? <><strong>No donation drives yet</strong>Create one, and it is on the Donate page at once, with its jar.{canCreate && <button type="button" className="gd-btn is-primary" style={{ marginTop: 12 }} onClick={() => openForm()}>Create a drive</button>}</>
                  : !setupNote && <><strong>No drives here</strong>Try another tab, or clear the search.</>}
              </div>
            ) : (
              <div
                className={`gf-dgrid ${grid.kind === 'rows' ? 'is-rows' : ''}`}
                style={{ '--gf-dcols': grid.cols, '--gf-drows': grid.rows, ...(grid.gap ? { gap: grid.gap } : null) }}
              >
                {paged.rows.map((c) => (c === CREATE ? (
                  <button key={CREATE} type="button" className="gd-new gf-new" onClick={() => openForm()}>
                    <span className="gd-new-plus" aria-hidden="true">+</span>
                    <strong>Create a drive</strong>
                    <span>Photos, a goal and an end date.</span>
                  </button>
                ) : grid.kind === 'cards' ? card(c) : row(c)))}
              </div>
            )}
          </div>
          <FitPager
            ref={pagerRef}
            phone={phone}
            total={items.length}
            page={paged.page}
            per={per}
            onPage={setPage}
            joy={lay.joyPager}
            rangeText={rangeText}
          />
        </div>
      </div>

      <Toast notice={notice} onClose={() => setNotice(null)} />

      {form && (
        <Modal
          title={form.id ? 'Edit donation drive' : 'Create a donation drive'}
          subtitle={form.id ? form.title : 'It goes on the Donate page, with its jar, as soon as it is created.'}
          onClose={() => { if (!saving && !uploading) setForm(null); }}
          busy={saving || uploading}
          dirty={dirty}
          initialFocus={`#${FORM_ID}-title`}
          footer={(
            <>
              {formError && <p className="sm-foot-error" role="alert">{formError}</p>}
              <button type="button" className="sm-btn" onClick={() => setForm(null)} disabled={saving || uploading}>Cancel</button>
              <button type="button" className="sm-btn is-primary" onClick={save} disabled={saving || uploading}>
                {saving ? 'Saving…' : form.id ? 'Save changes' : form.is_published ? 'Create drive' : 'Save as hidden'}
              </button>
            </>
          )}
        >
          <div className="sm-form">
            <div className="sm-fields">
              <Field id={`${FORM_ID}-title`} label="Title" required>
                <input id={`${FORM_ID}-title`} className="sm-input" maxLength={120} value={form.title} onChange={(e) => set('title', e.target.value)} placeholder="e.g. Typhoon Relief for Bantayan" />
              </Field>
              <Field id={`${FORM_ID}-summary`} label="One line about it" below={<p className="sm-hint">On the card beside the News. {200 - form.summary.length} characters left.</p>}>
                <input id={`${FORM_ID}-summary`} className="sm-input" maxLength={200} value={form.summary} onChange={(e) => set('summary', e.target.value)} placeholder="e.g. Rice, water and roofing for 120 families" />
              </Field>
              <Field id={`${FORM_ID}-story`} label="The story" optional>
                <textarea id={`${FORM_ID}-story`} className="sm-input" rows={5} maxLength={5000} value={form.story} onChange={(e) => set('story', e.target.value)} placeholder="What it is for, who it helps, and how the gifts will be used" />
              </Field>

              <Field id={`${FORM_ID}-pic`} label={`Photos (${form.images.length} of ${MAX_PHOTOS})`} below={<p className="sm-hint">The first one is the cover. Add at least 5, so people can see the need.</p>}>
                <div className="gvm-photos">
                  {form.images.map((u, i) => (
                    <div key={u} className="gvm-photo">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={u} alt={`Photo ${i + 1}`} />
                      {i === 0 ? <span className="gvm-cover">Cover</span> : <button type="button" className="gvm-photo-btn is-cover" onClick={() => makeCover(u)}>Make cover</button>}
                      <button type="button" className="gvm-photo-btn is-x" onClick={() => removePhoto(u)} aria-label={`Remove photo ${i + 1}`}>×</button>
                    </div>
                  ))}
                  {form.images.length < MAX_PHOTOS && (
                    <label className="gvm-photo gvm-add">
                      <input id={`${FORM_ID}-pic`} type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={(e) => { upload(e.target.files); e.target.value = ''; }} disabled={uploading} />
                      <span>{uploading ? 'Uploading…' : '+ Add photos'}</span>
                    </label>
                  )}
                </div>
              </Field>

              <div className="sm-two">
                <Field id={`${FORM_ID}-goal`} label="Goal" below={<p className="sm-hint">The jar is full at the goal. Without one, each donation is a heart.</p>}>
                  <input id={`${FORM_ID}-goal`} className="sm-input" inputMode="decimal" value={form.goal_amount} onChange={(e) => set('goal_amount', e.target.value.replace(/[^\d.,]/g, ''))} placeholder="₱ 50,000" />
                </Field>
                <Field id={`${FORM_ID}-ends`} label="Ends on" optional>
                  <input id={`${FORM_ID}-ends`} type="date" className="sm-input" value={form.ends_on} onChange={(e) => set('ends_on', e.target.value)} />
                </Field>
              </div>

              <Switch
                checked={form.is_published}
                onChange={(v) => set('is_published', v)}
                title="Show on the website"
                text={form.is_published ? 'On the Donate page, with its own page and jar.' : 'Kept here, hidden, until you show it.'}
              />
              <Switch
                checked={form.is_featured}
                onChange={(v) => set('is_featured', v)}
                title="Feature it"
                text="Beside the News articles, in the Community Hub and on the home page, until it ends."
              />
            </div>

            <div className="sm-preview">
              <div className="sm-preview-head"><span className="sm-label">How it looks beside the News</span></div>
              <div className="gvm-card-preview">
                <GivingCard campaign={preview} variant="rail" preview />
              </div>
              <p className="sm-hint">The whole card is a link to the drive&apos;s page, with its jar.</p>
            </div>
          </div>
        </Modal>
      )}

      {confirm && (
        <Confirm
          title="Delete this donation drive?"
          text={`"${confirm.title}" is taken off the website.${confirm.gifts ? ` Its ${confirm.gifts} ${confirm.gifts === 1 ? 'gift stays' : 'gifts stay'} in Gifts, with its name on them.` : ''}`}
          confirmLabel="Delete"
          busy={busyId === confirm.id}
          onConfirm={remove}
          onCancel={() => { if (busyId !== confirm.id) setConfirm(null); }}
        />
      )}
    </div>
  );
}
