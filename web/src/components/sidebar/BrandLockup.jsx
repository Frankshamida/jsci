'use client';

// The name and the small line under it in the sidebar ("SanctuaryHub" over
// "AI CHURCH PLATFORM", or the church's name over "INTERNATIONAL"), drawn the
// same width by the rule every lockup on the site follows (useBrandFit): the
// small line's letters are spaced to match the name. Styles: .brand-text,
// .brand-name, .brand-sub in dashboard.css.

import useBrandFit from '@/components/useBrandFit';

export default function BrandLockup({ name, sub, isPlatform = false }) {
  const { nameRef, subRef } = useBrandFit(name, sub);
  return (
    <div className={`brand-text ${isPlatform ? 'is-platform' : ''}`}>
      <span ref={nameRef} className="brand-name">{name}</span>
      <span ref={subRef} className="brand-sub">{sub}</span>
    </div>
  );
}
