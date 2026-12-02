'use client';

// One rule for every brand lockup on the site - the navbar, the footer, the
// home page hero, the sign-in and sign-up panels and the dashboard sidebar:
// the small line under the name ("AI CHURCH PLATFORM" under "SanctuaryHub",
// "INTERNATIONAL" under "Joyful Sound Church") is exactly as wide as the name.
//
// Letter-spacing tuned by hand in CSS can only be right for one font, one
// size and one wording, so it drifted from place to place. This measures the
// two lines as they are drawn and spaces the small line's letters to match:
// with N letters, the N-1 gaps between them share the difference. The space
// letter-spacing also puts after the last letter is taken back with a
// negative right margin, so a centred line stays centred. If the small line
// is already wider than the name with no spacing at all, its type is made
// smaller instead.
//
//   const { nameRef, subRef } = useBrandFit(name, sub);
//   <div ref={nameRef}>{name}<span ref={subRef}>{sub}</span></div>
//
// The name element's OWN text is the name (its child elements are skipped),
// so the small line can sit inside it, as in the navbar, or beside it, as in
// the hero. The CSS letter-spacing stays as the look before this runs.

import { useLayoutEffect, useRef } from 'react';

// Width of an element's own text: its text nodes, not its child elements.
function ownTextWidth(el) {
  const range = document.createRange();
  let width = 0;
  el.childNodes.forEach((node) => {
    if (node.nodeType === 3 && node.textContent.trim()) {
      range.selectNodeContents(node);
      width += range.getBoundingClientRect().width;
    }
  });
  range.detach?.();
  return width;
}

export default function useBrandFit(name, sub) {
  const nameRef = useRef(null);
  const subRef = useRef(null);

  useLayoutEffect(() => {
    const nameEl = nameRef.current;
    const subEl = subRef.current;
    if (!nameEl || !subEl) return undefined;

    const fit = () => {
      subEl.style.letterSpacing = '0px';
      subEl.style.marginRight = '0px';
      subEl.style.fontSize = '';
      const nameWidth = ownTextWidth(nameEl);
      const subWidth = ownTextWidth(subEl);
      const letters = Array.from(subEl.textContent.trim()).length;
      if (!nameWidth || !subWidth || letters < 2) {
        subEl.style.letterSpacing = '';
        subEl.style.marginRight = '';
        return;
      }
      if (subWidth >= nameWidth) {
        const size = parseFloat(getComputedStyle(subEl).fontSize) * (nameWidth / subWidth);
        subEl.style.fontSize = `${size.toFixed(2)}px`;
        return;
      }
      // Measured widths include any transform still running on the lockup (the
      // sign-in panel fades in with a slight zoom); letter-spacing is set in
      // untransformed pixels, so take the zoom back out.
      const zoom = subEl.offsetWidth ? subEl.getBoundingClientRect().width / subEl.offsetWidth : 1;
      const gap = (nameWidth - subWidth) / (letters - 1) / (zoom || 1);
      subEl.style.letterSpacing = `${gap.toFixed(2)}px`;
      subEl.style.marginRight = `${(-gap).toFixed(2)}px`;
    };

    fit();
    // Again once the web font has loaded, and whenever the name changes size
    // (its type follows the window width in the hero and the navbar).
    let alive = true;
    document.fonts?.ready?.then(() => { if (alive) fit(); });
    const watch = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null;
    watch?.observe(nameEl);
    return () => { alive = false; watch?.disconnect(); };
  }, [name, sub]);

  return { nameRef, subRef };
}
