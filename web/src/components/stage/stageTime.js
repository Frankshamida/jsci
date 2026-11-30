'use client';

// When the next Sunday Service goes live, for the service stage
// (components/stage): the public /sunday-service and Dashboard > Live.
// SUNDAY_TIME ("9:00 AM") is the start; the service runs about three hours.
// The Philippines is UTC+8 all year.

import { useEffect, useState } from 'react';
import { SUNDAY_TIME } from '@/lib/sundayService';

const DAY = 24 * 60 * 60 * 1000;
const MANILA = 8 * 60 * 60 * 1000;

function sundayHour() {
  const m = String(SUNDAY_TIME).match(/^(\d{1,2})(?::(\d{2}))?\s*([AP]M)?/i);
  if (!m) return { h: 9, min: 0 };
  let h = Number(m[1]) % 12;
  if (/pm/i.test(m[3] || '')) h += 12;
  return { h, min: Number(m[2] || 0) };
}

// { at, today, started }: `started` while this morning's service should be on
// (after the start, for three hours) but has not been put live yet.
export function nextSunday(now) {
  const { h, min } = sundayHour();
  const local = new Date(now + MANILA); // read with getUTC* = Manila time
  const ahead = (7 - local.getUTCDay()) % 7;
  let at = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + ahead, h, min) - MANILA;
  if (at <= now && now - at < 3 * 60 * 60 * 1000) return { at, today: true, started: true };
  if (at <= now) at += 7 * DAY;
  return { at, today: at - now < DAY && new Date(at + MANILA).getUTCDay() === local.getUTCDay(), started: false };
}

export function untilParts(ms) {
  const mins = Math.max(0, Math.ceil(ms / 60000));
  return { d: Math.floor(mins / 1440), h: Math.floor((mins % 1440) / 60), m: mins % 60 };
}

export const longDay = (at) => new Date(at).toLocaleDateString('en-US', { timeZone: 'Asia/Manila', weekday: 'long', month: 'long', day: 'numeric' });

// "in 6d 14h", "in 3h 20m", "in 12m"
export function untilText(ms) {
  const { d, h, m } = untilParts(ms);
  if (d > 0) return `in ${d}d ${h}h`;
  if (h > 0) return `in ${h}h ${m}m`;
  return `in ${m}m`;
}

// The time, every half minute while `active` (null before the first tick, so
// the server's render and the browser's first one agree).
export function useNow(active = true) {
  const [now, setNow] = useState(null);
  useEffect(() => {
    if (!active) return undefined;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, [active]);
  return now;
}
