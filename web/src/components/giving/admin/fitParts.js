'use client';

// Parts the fitted Giving pages share (givingFit.css): the pager, the message
// that shows over the page after an action, and the small icons.

import { forwardRef, useEffect } from 'react';
import { Notice } from '@/components/social/kit';

const svg = { width: 15, height: 15, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };
export const IconPlus = () => <svg {...svg} strokeWidth={2.4}><path d="M12 5v14M5 12h14" /></svg>;
export const IconExternal = () => <svg {...svg}><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></svg>;
export const IconSearch = () => <svg {...svg}><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>;
export const IconFilter = () => <svg {...svg} width={16} height={16}><path d="M4 6h16M7 12h10M10 18h4" /></svg>;
export const IconDots = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="12" cy="19" r="1.8" /></svg>;

// Page numbers: the first, the last, and the ones beside the page you are on.
function pageNums(page, pages) {
  const nums = [];
  for (let p = 1; p <= pages; p += 1) {
    if (p === 1 || p === pages || Math.abs(p - page) <= 1) nums.push(p);
    else if (nums[nums.length - 1] !== 'gap') nums.push('gap');
  }
  return nums;
}

// The pager. On a computer: the range and "Rows" on the left, the pages in
// the middle; on a phone: ‹ 2 / 6 › and the range. `joy`: Joy sits over its
// right end, so it keeps its buttons to her left.
export const FitPager = forwardRef(function FitPager({
  phone = false, total, page, per, onPage, rowsChoice = 'fit', fitN, onRows, joy = false, noun = 'gifts', rangeText,
}, ref) {
  const pages = Math.max(1, Math.ceil(total / per));
  const from = total ? (page - 1) * per + 1 : 0;
  const to = Math.min(total, page * per);
  const range = rangeText || `${from}–${to} of ${total.toLocaleString('en-US')}${noun && !phone ? ` ${noun}` : ''}`;
  if (phone) {
    return (
      <nav ref={ref} className={`gf-pager ${joy ? 'is-joy' : ''}`} aria-label="Pages">
        <button type="button" className="gf-ppg" onClick={() => onPage(page - 1)} disabled={page <= 1} aria-label="Previous page">‹</button>
        <span className="gf-pnum" aria-current="page" aria-label={`Page ${page} of ${pages}`}>{page} / {pages}</span>
        <button type="button" className="gf-ppg" onClick={() => onPage(page + 1)} disabled={page >= pages} aria-label="Next page">›</button>
        <span className="gf-range">{range}</span>
      </nav>
    );
  }
  return (
    <nav ref={ref} className={`gf-pager ${joy ? 'is-joy' : ''}`} aria-label="Pages">
      <span className="gf-range">{range}</span>
      {onRows && (
        <label className="gf-per">Rows
          <select value={String(rowsChoice)} onChange={(e) => onRows(e.target.value === 'fit' ? 'fit' : Number(e.target.value))} aria-label="Rows on a page">
            <option value="fit">Fit the screen ({fitN})</option>
            <option value="25">25</option>
            <option value="50">50</option>
          </select>
        </label>
      )}
      <div className="gf-pages">
        <button type="button" className="gd-pg" onClick={() => onPage(page - 1)} disabled={page <= 1} aria-label="Previous page">‹</button>
        {pageNums(page, pages).map((p, i) => (p === 'gap'
          ? <span key={`g${i}`} aria-hidden="true">…</span>
          : <button key={p} type="button" className="gd-pg" onClick={() => onPage(p)} aria-current={p === page ? 'page' : undefined}>{p}</button>))}
        <button type="button" className="gd-pg" onClick={() => onPage(page + 1)} disabled={page >= pages} aria-label="Next page">›</button>
      </div>
    </nav>
  );
});

// What an action did, over the bottom of the page so nothing below it moves.
// A good one goes by itself after a few seconds; a warning or an error stays
// until it is closed.
export function Toast({ notice, onClose }) {
  useEffect(() => {
    if (!notice || notice.type !== 'ok') return undefined;
    const t = setTimeout(onClose, 6000);
    return () => clearTimeout(t);
    // A new message starts its own few seconds.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notice]);
  if (!notice) return null;
  return <div className="gf-toast"><Notice notice={notice} onClose={onClose} /></div>;
}
