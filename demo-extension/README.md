# SanctuaryHub Demo Cards (Chrome / Edge extension)

A wallet of Stripe **test** cards for demoing card giving. Every card is in the name of **Frank Dweezel D. Gomez**.

## Load it

1. Open `chrome://extensions` in Chrome, or `edge://extensions` in Edge.
2. Turn on **Developer mode**.
3. Click **Load unpacked** and choose this folder (`demo-extension`).
4. Already loaded? Click the extension's **Reload** button instead.
5. Click the toolbar icon. The cards open in the side panel.

## Use it in a demo

1. Open SanctuaryHub, on the live site or on localhost. The panel has buttons for both.
2. Open the Give window, choose **Card**, and wait for Stripe's card boxes to appear.
3. In the panel, press **Fill** on a card.
   - It fills the card number, the expiry and the CVC in Stripe's card field.
   - It puts the name Frank Dweezel D. Gomez in the Give window.
4. Press **Pay** in the Give window.
5. Open **Gifts**. The gift shows the card's mark (Visa, Mastercard, Amex, …) and the TEST tag.

**Number**, **Expiry** and **CVC** copy each value, if you would rather type it. **Show numbers** reveals the full numbers.

## The cards

| Tab | Cards |
|---|---|
| Cards that pay | Visa, Mastercard, Visa Debit, Mastercard 2-series, Mastercard Debit, American Express, Discover, JCB, UnionPay, Diners Club |
| Declines & checks | Always declined, Insufficient funds, 3-D Secure (Stripe's bank check) |

These are Stripe's published test numbers (https://docs.stripe.com/testing).

## Do the cards need setting up in Stripe?

No. Test cards need nothing added to Stripe, and the name on them can be anything. They work wherever the site runs with test keys: `STRIPE_SECRET_KEY=sk_test_…` and `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_…`. That covers both localhost and the live site.

With live keys (`sk_live_…`), Stripe turns every test card down.

## Files

- `cards.js`: the cards, their numbers and the brand marks.
- `panel.html`, `panel.css` and `panel.js`: the side panel, and Fill. Fill types into Stripe's card frame (js.stripe.com) and into Stripe's own Checkout page.
- `background.js`: opens the panel when the toolbar icon is clicked.

The old Demo Guide (v1.1.0: module step demos and Fill login) is kept at `E:\SanctuaryHub-testing-progress\_old versions\demo-extension-guide-v1.1.0-backup-2026-12-04`.
