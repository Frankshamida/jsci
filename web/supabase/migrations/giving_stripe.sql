-- Giving by card, through Stripe Checkout.
--
-- A card gift is written only once Stripe says it is paid (its webhook, or the
-- giver coming back to the receipt page), so an unfinished checkout leaves no
-- row. These two columns tie the gift to Stripe:
--   stripe_session_id      the Checkout Session (cs_...), one gift each
--   stripe_payment_intent  the payment (pi_...), how a refund finds its gift
--
-- Safe to run more than once. Run it in the Supabase SQL editor before
-- STRIPE_SECRET_KEY is set: until then the card choice stays hidden.

ALTER TABLE giving_gifts ADD COLUMN IF NOT EXISTS stripe_session_id TEXT;
ALTER TABLE giving_gifts ADD COLUMN IF NOT EXISTS stripe_payment_intent TEXT;

-- The webhook and the giver's return can arrive at the same moment: only one
-- of them writes the gift.
CREATE UNIQUE INDEX IF NOT EXISTS giving_gifts_stripe_session_key
  ON giving_gifts (stripe_session_id) WHERE stripe_session_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_giving_gifts_stripe_payment
  ON giving_gifts (stripe_payment_intent) WHERE stripe_payment_intent IS NOT NULL;

NOTIFY pgrst, 'reload schema';
