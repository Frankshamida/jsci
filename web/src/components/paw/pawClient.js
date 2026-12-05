'use client';

// My Ministry pages (components/paw): talking to /api/paw/*, the month cache,
// and small date helpers. Every call names the signed-in account (actorId);
// what it may do is decided on the server.

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSmartPoll } from '@/lib/pollingConfig';

export function signedInId() {
  try {
    return JSON.parse(sessionStorage.getItem('userData') || localStorage.getItem('userData') || '{}').id || '';
  } catch {
    return '';
  }
}

export async function pawCall(path, { method = 'GET', body, actorId } = {}) {
  const id = actorId || signedInId();
  const withId = method === 'GET' || method === 'DELETE';
  const url = withId ? `${path}${path.includes('?') ? '&' : '?'}actorId=${encodeURIComponent(id)}` : path;
  let res;
  try {
    res = await fetch(url, {
      method,
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'x-actor-id': id },
      body: withId ? undefined : JSON.stringify({ ...(body || {}), actorId: id }),
    });
  } catch {
    throw new Error('We can\'t reach the server. Check your connection and try again.');
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.success === false) {
    const err = new Error(json.message || 'Something went wrong. Please try again.');
    err.status = res.status;
    err.data = json.data;
    throw err;
  }
  return json;
}

// ---- dates (lineup dates are plain YYYY-MM-DD) ----
const asDate = (ymd) => new Date(`${ymd}T00:00:00Z`);
export const fmt = (ymd, opts) => (ymd ? asDate(ymd).toLocaleDateString('en-US', { timeZone: 'UTC', ...opts }) : '');
export const longDay = (ymd) => fmt(ymd, { weekday: 'long', month: 'long', day: 'numeric' });
export const shortDay = (ymd) => fmt(ymd, { weekday: 'short', month: 'short', day: 'numeric' });
export const dayNum = (ymd) => Number(String(ymd).slice(8, 10));
export const monthLabel = (ym) => fmt(`${ym}-01`, { month: 'long', year: 'numeric' });
export const addMonths = (ym, n) => {
  const d = asDate(`${ym}-01`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 7);
};
export const daysBetween = (from, to) => Math.round((asDate(to) - asDate(from)) / 86400000);
export const thisMonth = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit' }).format(new Date()).slice(0, 7);
export const addDaysTo = (ymd, n) => {
  const d = asDate(ymd);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
/** "18:00" -> "6:00 PM"; anything else as it is. */
export const clock = (t) => {
  const m = String(t || '').match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (!m) return String(t || '');
  const h = Number(m[1]);
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`;
};
export const nk = (n) => String(n || '').trim().replace(/\s+/g, ' ').toLowerCase();
export const firstName = (n) => String(n || '').trim().split(' ')[0];
export const initials = (n) => String(n || '').replace(/^Ptr\.\s*/, '').split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

export const GROUPS = [
  { key: 'sing', label: 'Singers', icon: 'fa-microphone' },
  { key: 'band', label: 'Musicians', icon: 'fa-guitar' },
  { key: 'dance', label: 'Dancers', icon: 'fa-person-running' },
  { key: 'media', label: 'Media', icon: 'fa-display' },
];
export const PART_LABEL = {
  'Song Leader': 'Song Leader', 'Backup Singer': 'Backup', Keyboard: 'Keyboard', Guitarist: 'Guitar', Bass: 'Bass', Drummer: 'Drums',
  Dancer: 'Dancer', Lyrics: 'Lyrics', 'Media Live': 'Live', Technical: 'Technical',
};

// ---- the month, shared by Sundays, My Schedule and the Lineup Planner ----
// Kept per month for this tab, so moving between the pages shows it at once
// while a fresh copy loads behind.
const cache = new Map();
const listeners = new Set();
/** After a change anywhere: every open page reloads its month. */
export function pawChanged() {
  cache.clear();
  listeners.forEach((fn) => fn());
}

export function usePawMonth(month, { enabled = true } = {}) {
  const [state, setState] = useState(() => ({ data: cache.get(month) || null, error: '', loading: !cache.get(month) }));
  const seq = useRef(0);
  const load = useCallback(async () => {
    if (!month) return;
    const n = ++seq.current;
    try {
      const json = await pawCall(`/api/paw/month?month=${month}`);
      cache.set(month, json.data);
      if (n === seq.current) setState({ data: json.data, error: '', loading: false });
    } catch (err) {
      if (n === seq.current) setState((s) => ({ data: s.data, error: err.message, loading: false }));
      throw err;
    }
  }, [month]);

  useEffect(() => {
    if (!enabled) return undefined;
    const cached = cache.get(month);
    setState({ data: cached || null, error: '', loading: !cached });
    load().catch(() => {});
    const fn = () => { load().catch(() => {}); };
    listeners.add(fn);
    return () => { listeners.delete(fn); };
  }, [month, enabled, load]);

  // Fresh every 30 seconds while the page is open and the tab is in view.
  useSmartPoll(load, 30000, { enabled: enabled && !!month, immediate: false });
  return { ...state, reload: load };
}
