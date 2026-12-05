'use client';

// The logo beside "Paid through": the app or bank's own logo (GCash, Maya,
// QR Ph, BPI, BDO ...), else the logo uploaded with that Mode of Payment,
// else the card's brand, else a cash or QR tile. The method's name is written
// beside it, so the picture itself is not read out.

import { useState } from 'react';
import { brandLogo, safeLogoUrl } from '@/lib/payLogos';
import { CardMark, IconCash, IconQr } from './CardMark';

const isCash = (g) => g?.method_category === 'cash' || /\bcash\b/i.test(String(g?.method_name || ''));

export default function PayLogo({ gift }) {
  const [broken, setBroken] = useState('');
  const brand = brandLogo(gift?.method_name);
  const own = safeLogoUrl(gift?.method_logo);
  const src = brand?.src || own;
  const label = brand?.name || gift?.method_name || 'Payment';

  if (src && broken !== src) {
    return (
      <span className={`gp-logo${brand ? '' : ' is-own'}`} title={label}>
        <img src={src} alt="" loading="lazy" decoding="async" onError={() => setBroken(src)} />
      </span>
    );
  }
  if (gift?.card_last4 || gift?.method_category === 'card') {
    return <span className="gp-logo is-card" title={label}><CardMark brand={gift.method_name} size="sm" /></span>;
  }
  if (isCash(gift)) return <span className="gp-logo is-tile is-cash" title={label}><IconCash size={16} /></span>;
  return (
    <span className="gp-logo is-tile is-qr" title={label} style={gift?.method_color ? { background: gift.method_color } : undefined}>
      <IconQr size={16} />
    </span>
  );
}
