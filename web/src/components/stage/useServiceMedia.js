'use client';

// The service on screen, for a signed-in account: a Sunday Service's player
// (/api/live-streams/watch) or a Midweek / Special video's Facebook link
// (/api/service-videos/watch). Asked once per service, while `active`.
//
// Gives null while asking, then one of
//   { src, link }               to play here (Sunday) or open on Facebook
//   { note }                    it cannot be had ("no longer on the website")
//   { blocked, status }         the account may not watch: 401 gone, 403 deactivated

import { useCallback, useEffect, useRef, useState } from 'react';

export function useServiceMedia(uid, item, active = true) {
  const [got, setGot] = useState({}); // key -> result
  const itemRef = useRef(item);
  itemRef.current = item;
  const key = item?.key || null;
  const have = key ? got[key] : null;

  useEffect(() => {
    const it = itemRef.current;
    if (!active || !uid || !it || have) return undefined;
    let cancelled = false;
    (async () => {
      const res = await fetch(it.plays ? '/api/live-streams/watch' : '/api/service-videos/watch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: uid, id: it.id }),
      });
      const data = await res.json().catch(() => null);
      if (cancelled) return;
      let result;
      if (res.status === 401 || res.status === 403) result = { blocked: data?.message || 'Please sign in again.', status: res.status };
      else if (!res.ok) result = { note: data?.message || 'This service cannot be opened right now. Please try again later.' };
      else result = { src: data?.src || null, link: data?.link || data?.video_url || null };
      setGot((g) => ({ ...g, [it.key]: result }));
    })().catch(() => { /* asked again when the service is opened again */ });
    return () => { cancelled = true; };
  }, [active, uid, key, have]);

  return have || null;
}

// Which services this account has watched on this browser: { key: time }.
// Kept with the account's id; the Midweek page's older "opened" list counts too.
const WATCHED_KEY = (uid) => `liveWatched:${uid}`;
const OLD_OPENED_KEY = (uid) => `watchOpened:${uid}`;

export function useWatched(uid) {
  const [watched, setWatched] = useState({});
  useEffect(() => {
    if (!uid) { setWatched({}); return; }
    try {
      const now = JSON.parse(localStorage.getItem(WATCHED_KEY(uid)) || '{}') || {};
      const old = JSON.parse(localStorage.getItem(OLD_OPENED_KEY(uid)) || '{}') || {};
      Object.entries(old).forEach(([id, at]) => { if (!now[`v:${id}`]) now[`v:${id}`] = at; });
      setWatched(now);
    } catch { setWatched({}); }
  }, [uid]);
  const mark = useCallback((key) => {
    if (!uid || !key) return;
    setWatched((all) => {
      if (all[key]) return all;
      const next = { ...all, [key]: Date.now() };
      try {
        const kept = Object.fromEntries(Object.entries(next).sort((a, b) => b[1] - a[1]).slice(0, 200));
        localStorage.setItem(WATCHED_KEY(uid), JSON.stringify(kept));
      } catch { /* not kept */ }
      return next;
    });
  }, [uid]);
  return [watched, mark];
}
