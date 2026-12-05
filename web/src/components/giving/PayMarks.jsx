// The real logos of the ways to pay, drawn on small white chips. A logo's own
// colours are made for white, so the chips read the same on the light and the
// dark theme. Which wallets show comes from the server: what HitPay's page
// offers here (lib/payLogos walletBrandsFrom), so turning a method on or off
// in HITPAY_PAYMENT_METHODS changes the logos too.

import { DEFAULT_WALLET_BRANDS, brandsLabel, logoFor } from '@/lib/payLogos';
import { CardMark } from './CardMark';
import './payMarks.css';

export const QRPH_LOGO = '/payment-logos/qrph.svg';
// Only QR Ph's square sign, for round and very small spots.
export const QRPH_MARK = '/payment-logos/qrph-mark.svg';
export const CARD_BRANDS = ['visa', 'mastercard', 'amex', 'jcb'];
const CARD_NAMES = { visa: 'Visa', mastercard: 'Mastercard', amex: 'American Express', jcb: 'JCB' };

const walletKeys = (brands) => (Array.isArray(brands) && brands.length ? brands : DEFAULT_WALLET_BRANDS).filter((k) => logoFor(k));

/* eslint-disable @next/next/no-img-element */
export function BrandChip({ brand }) {
  const logo = logoFor(brand);
  if (!logo) return null;
  return <span className="pk-chip" title={logo.name}><img src={logo.src} alt="" draggable="false" /></span>;
}

// GCash, Maya, QR Ph ... in a row.
export function WalletMarks({ brands }) {
  const keys = walletKeys(brands);
  return (
    <span className="pk-marks" role="img" aria-label={brandsLabel(keys)}>
      {keys.map((k) => <BrandChip key={k} brand={k} />)}
    </span>
  );
}

// Visa, Mastercard, American Express, JCB in a row.
export function CardMarks({ brands = CARD_BRANDS }) {
  return (
    <span className="pk-marks" role="img" aria-label={brands.map((b) => CARD_NAMES[b] || b).join(', ')}>
      {brands.map((b) => <span key={b} className="pk-card" aria-hidden="true"><CardMark brand={b} size="sm" /></span>)}
    </span>
  );
}

// The picture for "pay in your app": QR Ph, the code every Philippine bank and
// e-wallet app scans. The big one also shows the apps it takes.
export function QrPhTile({ big = false, brands }) {
  const others = big ? walletKeys(brands).filter((k) => k !== 'qrph') : [];
  return (
    <span className={`pk-qrph${big ? ' is-big' : ''}`} aria-hidden="true">
      <img className="pk-qrph-logo" src={QRPH_LOGO} alt="" draggable="false" />
      {others.length > 0 && (
        <span className="pk-qrph-also">
          {others.map((k) => <img key={k} src={logoFor(k).src} alt="" draggable="false" />)}
        </span>
      )}
    </span>
  );
}

// QR Ph's sign alone, filling a round or square logo spot.
export function QrPhMark({ className = '' }) {
  return <img className={`pk-qrph-mark ${className}`} src={QRPH_MARK} alt="" draggable="false" />;
}
/* eslint-enable @next/next/no-img-element */
