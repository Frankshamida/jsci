// SanctuaryHub Demo Cards - the cards. Every number here is one of Stripe's
// published TEST cards (https://docs.stripe.com/testing): they work in any
// Stripe sandbox, on the live site and on localhost alike, as long as the
// site runs with test keys (sk_test_ / pk_test_). Nothing has to be added to
// Stripe for them. Expiry: any future date. CVC: any 3 digits (4 for Amex).
// With live keys (sk_live_) Stripe turns every one of them down.
(function (global) {
  const HOLDER = 'Frank Dweezel D. Gomez';

  // kind: 'brand' (pays) or 'case' (shows what happens when a payment fails or
  // needs the bank's check). face: the card's colours.
  const CARDS = [
    { id: 'visa', brand: 'visa', name: 'Visa', type: 'Credit', number: '4242424242424242', exp: '12/34', cvc: '123', kind: 'brand', face: ['#1a1f71', '#2d3fb0'] },
    { id: 'mastercard', brand: 'mastercard', name: 'Mastercard', type: 'Credit', number: '5555555555554444', exp: '09/33', cvc: '456', kind: 'brand', face: ['#17171f', '#3b3b4d'] },
    { id: 'visa-debit', brand: 'visa', name: 'Visa', type: 'Debit', number: '4000056655665556', exp: '07/32', cvc: '789', kind: 'brand', face: ['#0d4a6b', '#1a7a9e'] },
    { id: 'mastercard-2', brand: 'mastercard', name: 'Mastercard', type: '2-series credit', number: '2223003122003222', exp: '03/35', cvc: '321', kind: 'brand', face: ['#3a1d0e', '#8a3f12'] },
    { id: 'mastercard-debit', brand: 'mastercard', name: 'Mastercard', type: 'Debit', number: '5200828282828210', exp: '11/31', cvc: '654', kind: 'brand', face: ['#26303c', '#4a5a6c'] },
    { id: 'amex', brand: 'amex', name: 'American Express', type: 'Credit', number: '378282246310005', exp: '06/34', cvc: '1234', kind: 'brand', face: ['#0b5c8a', '#2e8fc9'] },
    { id: 'discover', brand: 'discover', name: 'Discover', type: 'Credit', number: '6011111111111117', exp: '10/33', cvc: '987', kind: 'brand', face: ['#2a2420', '#7a4a1e'] },
    { id: 'jcb', brand: 'jcb', name: 'JCB', type: 'Credit', number: '3566002020360505', exp: '01/36', cvc: '246', kind: 'brand', face: ['#0e3a6e', '#1f6a4a'] },
    { id: 'unionpay', brand: 'unionpay', name: 'UnionPay', type: 'Credit', number: '6200000000000005', exp: '04/34', cvc: '135', kind: 'brand', face: ['#0b3554', '#0f6f78'] },
    { id: 'diners', brand: 'diners', name: 'Diners Club', type: 'Credit', number: '3056930009020004', exp: '02/33', cvc: '975', kind: 'brand', face: ['#1c2f45', '#3e5c80'] },
    { id: 'declined', brand: 'visa', name: 'Visa', type: 'Always declined', number: '4000000000000002', exp: '12/34', cvc: '111', kind: 'case', tag: 'Declined', face: ['#4a1414', '#8f2a2a'], note: 'Stripe turns it down: no gift is made, and the giver can try another card.' },
    { id: 'no-funds', brand: 'visa', name: 'Visa', type: 'Insufficient funds', number: '4000000000009995', exp: '12/34', cvc: '222', kind: 'case', tag: 'No funds', face: ['#4a3410', '#8a6418'], note: 'Declined for insufficient funds.' },
    { id: '3ds', brand: 'visa', name: 'Visa', type: 'Asks for 3-D Secure', number: '4000002500003155', exp: '12/34', cvc: '333', kind: 'case', tag: '3-D Secure', face: ['#1d2a44', '#3a4f80'], note: 'Stripe shows its bank check: press Complete to pay, Fail to see it declined.' },
  ];

  // 4-4-4-4, or 4-6-5 (Amex) and 4-6-4 (Diners, 14 digits).
  function groups(card) {
    const n = card.number;
    if (card.brand === 'amex') return [n.slice(0, 4), n.slice(4, 10), n.slice(10)];
    if (n.length === 14) return [n.slice(0, 4), n.slice(4, 10), n.slice(10)];
    return n.match(/.{1,4}/g);
  }
  const shown = (card) => groups(card).join(' ');
  const masked = (card) => {
    const g = groups(card);
    return g.map((part, i) => (i === g.length - 1 ? part.replace(/.(?=.{4})/g, '•') : '•'.repeat(part.length))).join(' ');
  };

  // The brands' marks (40 x 26), drawn the same way as on SanctuaryHub's
  // Gifts page.
  const T = 'font-family="Arial, Helvetica, sans-serif" text-anchor="middle"';
  const BASE = (fill = '#ffffff', stroke = '#d6d8e1') => `<rect x="0.5" y="0.5" width="39" height="25" rx="4" fill="${fill}" stroke="${stroke}"/>`;
  const MARKS = {
    visa: `${BASE()}<text x="20" y="17.4" fill="#1A1F71" ${T} font-size="11.5" font-weight="900" font-style="italic" letter-spacing="0.3">VISA</text>`,
    mastercard: `${BASE()}<circle cx="15.5" cy="13" r="8" fill="#EB001B"/><circle cx="24.5" cy="13" r="8" fill="#F79E1B"/><path d="M20 6.386 A8 8 0 0 1 20 19.614 A8 8 0 0 1 20 6.386 Z" fill="#FF5F00"/>`,
    amex: `${BASE('#1F72CD', '#1a62b0')}<text x="20" y="16.8" fill="#ffffff" ${T} font-size="9.6" font-weight="900" letter-spacing="0.6">AMEX</text>`,
    discover: `${BASE()}<circle cx="20" cy="9" r="3.6" fill="#F58220"/><text x="20" y="20.4" fill="#231F20" ${T} font-size="6.6" font-weight="800" letter-spacing="0.2">DISCOVER</text>`,
    jcb: `${BASE()}<rect x="6.6" y="5" width="8.4" height="16" rx="2.6" fill="#0E4C96"/><rect x="15.8" y="5" width="8.4" height="16" rx="2.6" fill="#E21836"/><rect x="25" y="5" width="8.4" height="16" rx="2.6" fill="#00A04A"/><text x="10.8" y="16" fill="#fff" ${T} font-size="8" font-weight="800">J</text><text x="20" y="16" fill="#fff" ${T} font-size="8" font-weight="800">C</text><text x="29.2" y="16" fill="#fff" ${T} font-size="8" font-weight="800">B</text>`,
    unionpay: `${BASE()}<polygon points="9,5 18,5 15,21 6,21" fill="#E21836"/><polygon points="17,5 26,5 23,21 14,21" fill="#00447C"/><polygon points="25,5 34,5 31,21 22,21" fill="#007B84"/><text x="20" y="15.4" fill="#fff" ${T} font-size="5.4" font-weight="800">UnionPay</text>`,
    diners: `${BASE()}<circle cx="20" cy="13" r="7.6" fill="#0079BE"/><circle cx="20" cy="13" r="5.4" fill="#ffffff"/><rect x="18.9" y="8.2" width="2.2" height="9.6" fill="#0079BE"/>`,
  };
  const mark = (brand, w = 44, label = '') => `<svg class="mark" width="${w}" height="${Math.round(w * 0.65)}" viewBox="0 0 40 26" role="img" aria-label="${label || brand}">${MARKS[brand] || ''}</svg>`;

  global.SHCards = { HOLDER, CARDS, shown, masked, mark };
})(typeof self !== 'undefined' ? self : globalThis);
