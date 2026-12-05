'use client';

// How a gift came in, drawn the same way everywhere (cardMark.css):
//
//   CardMark     the mark of a card's brand (Visa, Mastercard, Amex, Discover,
//                JCB, UnionPay, Diners Club), or a plain card when the brand
//                is not known. Takes Stripe's brand ("mastercard") or the
//                saved method name ("Mastercard card").
//   ChannelChip  Card / QR scan / In person
//   PayTile      the small picture at the start of "Paid through": the card's
//                mark, a QR tile in the payment method's colour, or cash
//   CardFace     the card itself, drawn in a gift's details
//
// A gift paid by card through Stripe carries its Checkout Session id; one
// whose id starts cs_test_ was a practice payment with a Stripe test card.

import './cardMark.css';

export const BRAND_NAMES = {
  visa: 'Visa', mastercard: 'Mastercard', amex: 'American Express', discover: 'Discover',
  jcb: 'JCB', unionpay: 'UnionPay', diners: 'Diners Club', card: 'Card',
};

export function cardBrand(value) {
  const v = String(value || '').toLowerCase();
  if (v.includes('master')) return 'mastercard';
  if (v.includes('visa')) return 'visa';
  if (v.includes('amex') || v.includes('american')) return 'amex';
  if (v.includes('discover')) return 'discover';
  if (v.includes('jcb')) return 'jcb';
  if (v.includes('union')) return 'unionpay';
  if (v.includes('diners')) return 'diners';
  return 'card';
}

// 'card': paid by card through Stripe. 'qr': sent from GCash, Maya or a bank,
// mostly by scanning the church's QR (or found there first by the treasurer).
// 'person': cash, or a card at church, recorded by staff.
export function giftChannel(g) {
  if (g?.stripe_session_id || g?.stripe_payment_intent) return 'card';
  if (g?.method_id) return 'qr';
  if (g?.source === 'admin') return 'person';
  return /cash/i.test(g?.method_name || '') ? 'person' : 'qr';
}

export const isTestCardGift = (g) => /^cs_test_/.test(String(g?.stripe_session_id || ''));

// The payment in the Stripe Dashboard (test payments live under /test).
export function stripePaymentUrl(g) {
  if (!g?.stripe_payment_intent) return null;
  return `https://dashboard.stripe.com/${isTestCardGift(g) ? 'test/' : ''}payments/${encodeURIComponent(g.stripe_payment_intent)}`;
}

// "•••• •••• •••• 4444"; American Express is 4-6-5.
export const maskedCard = (brand, last4) => (cardBrand(brand) === 'amex'
  ? `•••• •••••• •${last4 || '0000'}`
  : `•••• •••• •••• ${last4 || '0000'}`);

const SIZES = { sm: [32, 21], md: [44, 29], lg: [64, 42], xl: [88, 57] };
const TXT = { fontFamily: 'Arial, Helvetica, sans-serif', textAnchor: 'middle' };
const Base = ({ fill = '#ffffff', stroke = 'var(--gc-mark-line, #d6d8e1)' }) => (
  <rect x="0.5" y="0.5" width="39" height="25" rx="4" fill={fill} stroke={stroke} />
);

const MARKS = {
  visa: (
    <>
      <Base />
      <text x="20" y="17.4" fill="#1A1F71" style={{ ...TXT, fontSize: 11.5, fontWeight: 900, fontStyle: 'italic', letterSpacing: 0.3 }}>VISA</text>
    </>
  ),
  mastercard: (
    <>
      <Base />
      <circle cx="15.5" cy="13" r="8" fill="#EB001B" />
      <circle cx="24.5" cy="13" r="8" fill="#F79E1B" />
      <path d="M20 6.386 A8 8 0 0 1 20 19.614 A8 8 0 0 1 20 6.386 Z" fill="#FF5F00" />
    </>
  ),
  amex: (
    <>
      <Base fill="#1F72CD" stroke="#1a62b0" />
      <text x="20" y="16.8" fill="#ffffff" style={{ ...TXT, fontSize: 9.6, fontWeight: 900, letterSpacing: 0.6 }}>AMEX</text>
    </>
  ),
  discover: (
    <>
      <Base />
      <circle cx="20" cy="9" r="3.6" fill="#F58220" />
      <text x="20" y="20.4" fill="#231F20" style={{ ...TXT, fontSize: 6.6, fontWeight: 800, letterSpacing: 0.2 }}>DISCOVER</text>
    </>
  ),
  jcb: (
    <>
      <Base />
      <rect x="6.6" y="5" width="8.4" height="16" rx="2.6" fill="#0E4C96" />
      <rect x="15.8" y="5" width="8.4" height="16" rx="2.6" fill="#E21836" />
      <rect x="25" y="5" width="8.4" height="16" rx="2.6" fill="#00A04A" />
      <text x="10.8" y="16" fill="#ffffff" style={{ ...TXT, fontSize: 8, fontWeight: 800 }}>J</text>
      <text x="20" y="16" fill="#ffffff" style={{ ...TXT, fontSize: 8, fontWeight: 800 }}>C</text>
      <text x="29.2" y="16" fill="#ffffff" style={{ ...TXT, fontSize: 8, fontWeight: 800 }}>B</text>
    </>
  ),
  unionpay: (
    <>
      <Base />
      <polygon points="9,5 18,5 15,21 6,21" fill="#E21836" />
      <polygon points="17,5 26,5 23,21 14,21" fill="#00447C" />
      <polygon points="25,5 34,5 31,21 22,21" fill="#007B84" />
      <text x="20" y="15.4" fill="#ffffff" style={{ ...TXT, fontSize: 5.4, fontWeight: 800 }}>UnionPay</text>
    </>
  ),
  diners: (
    <>
      <Base />
      <circle cx="20" cy="13" r="7.6" fill="#0079BE" />
      <circle cx="20" cy="13" r="5.4" fill="#ffffff" />
      <rect x="18.9" y="8.2" width="2.2" height="9.6" fill="#0079BE" />
    </>
  ),
  card: (
    <>
      <Base fill="var(--gc-plain-bg, #f1f2f6)" />
      <rect x="9" y="6.5" width="22" height="13" rx="2" fill="none" stroke="var(--gc-plain-ink, #60636f)" strokeWidth="1.4" />
      <rect x="9" y="9.6" width="22" height="2.4" fill="var(--gc-plain-ink, #60636f)" />
      <rect x="12" y="14.6" width="6" height="2" rx="0.8" fill="var(--gc-plain-ink, #60636f)" />
    </>
  ),
};

export function CardMark({ brand, size = 'md', className = '', title }) {
  const b = cardBrand(brand);
  const [w, h] = SIZES[size] || SIZES.md;
  return (
    <svg className={`gc-mark ${className}`} width={w} height={h} viewBox="0 0 40 26" role="img" aria-label={title || BRAND_NAMES[b]} focusable="false">
      {MARKS[b]}
    </svg>
  );
}

// ---- Icons (stroke, text-coloured) ----
const Icon = ({ size = 16, children }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{children}</svg>
);
export const IconCard = ({ size }) => <Icon size={size}><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M2 10h20M6 15h4" /></Icon>;
export const IconQr = ({ size }) => <Icon size={size}><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4M20 17v3" /></Icon>;
export const IconCash = ({ size }) => <Icon size={size}><rect x="2" y="6" width="20" height="12" rx="2" /><circle cx="12" cy="12" r="2.5" /><path d="M6 12h.01M18 12h.01" /></Icon>;
export const IconPerson = ({ size }) => <Icon size={size}><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" /></Icon>;
export const IconShield = ({ size }) => <Icon size={size}><path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z" /><path d="M8.5 12l2.5 2.5 4.5-5" /></Icon>;

export const CHANNELS = [
  { key: 'card', label: 'Card', Icon: IconCard },
  { key: 'qr', label: 'QR scan', Icon: IconQr },
  { key: 'person', label: 'In person', Icon: IconPerson },
];
const CHANNEL = Object.fromEntries(CHANNELS.map((c) => [c.key, c]));

export function ChannelChip({ channel }) {
  const c = CHANNEL[channel] || CHANNEL.qr;
  return <span className={`gc-chip is-${c.key}`}><c.Icon size={12} />{c.label}</span>;
}

export const TestTag = () => <span className="gc-test" title="A practice payment with a Stripe test card: no real money moved">TEST</span>;

// The picture at the start of "Paid through".
export function PayTile({ gift, color, big = false }) {
  const channel = giftChannel(gift);
  if (channel === 'card') return <CardMark brand={gift.method_name} size={big ? 'lg' : 'md'} />;
  if (channel === 'person' && /card/i.test(gift.method_name || '')) return <CardMark brand="card" size={big ? 'lg' : 'md'} />;
  if (channel === 'person') return <span className={`gc-tile is-cash ${big ? 'is-big' : ''}`}><IconCash size={big ? 30 : 18} /></span>;
  return (
    <span className={`gc-tile is-qr ${big ? 'is-big' : ''}`} style={color ? { background: color } : undefined}>
      <IconQr size={big ? 32 : 17} />
    </span>
  );
}

// The card a gift was paid with, as a card.
export function CardFace({ brand, last4, name, test = false }) {
  const b = cardBrand(brand);
  return (
    <div className={`gc-face is-${b}`} role="img" aria-label={`${BRAND_NAMES[b]} card ending in ${last4 || 'unknown'}${name ? `, given by ${name}` : ''}`}>
      <div className="gc-face-top">
        <span className="gc-face-brand">{b === 'card' ? 'Card' : BRAND_NAMES[b]}</span>
        {test && <span className="gc-face-test">TEST MODE</span>}
      </div>
      <span className="gc-face-chip" aria-hidden="true"></span>
      <div className="gc-face-num" aria-hidden="true">{maskedCard(b, last4)}</div>
      <div className="gc-face-foot" aria-hidden="true">
        <div className="gc-face-name">
          <small>GIVER</small>
          <span>{name || 'Anonymous'}</span>
        </div>
        <CardMark brand={b} size="lg" />
      </div>
    </div>
  );
}
