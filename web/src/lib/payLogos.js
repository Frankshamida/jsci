// The real logo of the app or bank a payment went through, from its name:
// "GCash (HitPay)", "QR Ph (HitPay)", "BPI Savings", "BDO". The files are the
// brands' own marks, trimmed, in public/payment-logos. A name with none here
// (MariBank, a small bank) uses the logo uploaded with its Mode of Payment.

const LOGOS = [
  // Checked in this order: "QR Ph" before "Maya", as Maya users pay by QR Ph.
  { re: /\bqr\s?ph\b/i, src: '/payment-logos/qrph.svg', name: 'QR Ph' },
  { re: /\bg-?cash\b/i, src: '/payment-logos/gcash.svg', name: 'GCash' },
  { re: /\b(pay)?maya\b/i, src: '/payment-logos/maya.svg', name: 'Maya' },
  { re: /\binstapay\b/i, src: '/payment-logos/instapay.png', name: 'InstaPay' },
  { re: /\bbpi\b|bank of the philippine islands/i, src: '/payment-logos/bpi.svg', name: 'BPI' },
  { re: /\bbdo\b|banco de oro/i, src: '/payment-logos/bdo.svg', name: 'BDO' },
  { re: /\bland\s?bank\b/i, src: '/payment-logos/landbank.svg', name: 'Landbank' },
  { re: /\bunion\s?bank\b/i, src: '/payment-logos/unionbank.svg', name: 'UnionBank' },
  { re: /\bgo\s?tyme\b/i, src: '/payment-logos/gotyme.svg', name: 'GoTyme' },
  { re: /\bsecurity\s?bank\b/i, src: '/payment-logos/securitybank.png', name: 'Security Bank' },
  { re: /\bpaypal\b/i, src: '/payment-logos/paypal.svg', name: 'PayPal' },
];

// The same logos by key, for the marks drawn beside a way to pay.
export const LOGO_BY_KEY = Object.fromEntries(LOGOS.map((l) => [l.name.toLowerCase().replace(/\s+/g, ''), { src: l.src, name: l.name }]));
// 'gcash' | 'maya' | 'qrph' | 'instapay' | 'bpi' | ... -> { src, name } or null
export const logoFor = (key) => LOGO_BY_KEY[String(key || '').toLowerCase()] || null;

// What HitPay's page offers, as the logos to show: from HitPay's own method
// codes (HITPAY_PAYMENT_METHODS). Maya has no button of its own on HitPay:
// Maya users scan the QR Ph code, so QR Ph brings Maya with it. With no list
// (the sandbox), the three a Philippine account offers.
const WALLET_KEYS = { gcash: 'gcash', gcash_qr: 'gcash', maya: 'maya', paymaya: 'maya', qrph_netbank: 'qrph', upay_instapay: 'instapay' };
const WALLET_ORDER = ['gcash', 'maya', 'qrph', 'instapay'];
export const DEFAULT_WALLET_BRANDS = ['gcash', 'maya', 'qrph'];
export function walletBrandsFrom(methods) {
  const keys = new Set();
  (methods || []).forEach((m) => {
    const k = WALLET_KEYS[String(m || '').toLowerCase()];
    if (k) keys.add(k);
    if (k === 'qrph') keys.add('maya');
  });
  const out = WALLET_ORDER.filter((k) => keys.has(k));
  return out.length ? out : [...DEFAULT_WALLET_BRANDS];
}
// ['gcash', 'maya', 'qrph'] -> "GCash, Maya or QR Ph"
export function brandsLabel(keys) {
  const names = (keys || []).map((k) => logoFor(k)?.name).filter(Boolean);
  if (names.length <= 1) return names[0] || 'GCash, Maya or QR Ph';
  return `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}`;
}

// { src, name } for a payment method's name, or null.
export function brandLogo(methodName) {
  const name = String(methodName || '');
  if (!name) return null;
  const hit = LOGOS.find((l) => l.re.test(name));
  return hit ? { src: hit.src, name: hit.name } : null;
}

// An uploaded logo, only from our own site or over https.
export const safeLogoUrl = (url) => {
  const u = String(url || '').trim();
  return /^https:\/\/[^\s"'<>]+$/i.test(u) || /^\/[^/\s"'<>][^\s"'<>]*$/.test(u) ? u : '';
};
