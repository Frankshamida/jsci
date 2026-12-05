'use client';

// Giving > Gifts and Donation drives fit the window, with no page scroll, on
// every computer and phone (givingFit.css). useDeskFit gives the page the
// height left under whatever is above it, says how wide the page is (which
// layout to use), and where Joy's button sits in the corner, so the page can
// keep every button it draws out from under her.
//
// useMeasure re-runs a measuring function whenever the elements it watches
// change size, at most once a frame.

import { useEffect, useLayoutEffect, useRef, useState } from 'react';

const useIso = typeof window === 'undefined' ? useEffect : useLayoutEffect;

// Below this the page stops shrinking and the window scrolls instead: a very
// short window, or a phone with its keyboard open.
const MIN_H = 430;

const same = (a, b) => a.w === b.w && a.h === b.h
  && (a.joy === b.joy || (a.joy && b.joy && a.joy.top === b.joy.top && a.joy.left === b.joy.left && a.joy.right === b.joy.right));

export function useDeskFit() {
  const ref = useRef(null);
  const [fit, setFit] = useState({ w: 0, h: 0, joy: null });
  const last = useRef(fit);

  useIso(() => {
    const root = ref.current;
    if (!root) return undefined;
    const host = root.closest('.content-section');
    host?.classList.add('gva-host');
    let raf = 0;

    const measure = () => {
      raf = 0;
      if (!root.isConnected) return;
      const r = root.getBoundingClientRect();
      const cs = host ? getComputedStyle(host) : null;
      // The section slides in from 16px lower; measure where it settles.
      const shift = cs ? parseFloat(cs.top) || 0 : 0;
      const pad = cs ? parseFloat(cs.paddingBottom) || 0 : 0;
      const top = r.top + window.scrollY - shift;
      const h = Math.max(MIN_H, Math.floor(window.innerHeight - top - pad));
      if (root.style.height !== `${h}px`) root.style.height = `${h}px`;

      // Joy's button, while it rests in its corner. While her window is open
      // or she is busy, the last place is kept, so nothing moves under her.
      let { joy } = last.current;
      const jg = document.querySelector('.jg');
      if (!jg) joy = null;
      else if (!jg.classList.contains('open') && !document.body.classList.contains('joy-busy')) {
        const b = jg.querySelector('.jg-launcher');
        const jr = b && b.offsetParent !== null ? b.getBoundingClientRect() : null;
        joy = jr && jr.width > 0 && jr.top < window.innerHeight
          ? { top: Math.round(jr.top), left: Math.round(jr.left), right: Math.round(jr.right) }
          : null;
      }
      const next = { w: Math.round(r.width), h, joy };
      if (!same(next, last.current)) { last.current = next; setFit(next); }
    };
    const soon = () => { if (!raf) raf = requestAnimationFrame(measure); };

    measure();
    window.addEventListener('resize', soon);
    host?.addEventListener('animationend', soon);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(soon) : null;
    ro?.observe(root);
    // Joy arrives once her settings load, and the sidebar can fold: a light
    // look once a second catches both.
    const timer = setInterval(soon, 1000);
    return () => {
      window.removeEventListener('resize', soon);
      host?.removeEventListener('animationend', soon);
      ro?.disconnect();
      clearInterval(timer);
      if (raf) cancelAnimationFrame(raf);
      host?.classList.remove('gva-host');
    };
  }, []);

  return [ref, fit];
}

// How many pixels of a box's bottom Joy's button covers, if she is over it.
export function joyCover(rect, joy, bottom = rect?.bottom) {
  if (!rect || !joy || joy.left >= rect.right || joy.right <= rect.left) return 0;
  return Math.max(0, Math.round(bottom - joy.top + 8));
}

export function useMeasure(measure, refs, deps) {
  const fn = useRef(measure);
  fn.current = measure;
  useIso(() => {
    let raf = 0;
    const run = () => { raf = 0; fn.current(); };
    run();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => { if (!raf) raf = requestAnimationFrame(run); }) : null;
    refs.forEach((r) => { if (r.current) ro?.observe(r.current); });
    return () => { ro?.disconnect(); if (raf) cancelAnimationFrame(raf); };
    // The caller lists what should re-subscribe it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
