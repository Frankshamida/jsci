-- Event Pass (src/lib/eventPass.js)
--
-- Every registration gets a private pass token. Its QR opens /pass/<token>,
-- and its first eight characters are the code printed on the pass
-- (JSC-7F3K-2P9Q), typed with a last name when the pass is lost.
--
-- Safe to run more than once. Until it is run, registrations save as before,
-- just without a pass.

ALTER TABLE event_registrations ADD COLUMN IF NOT EXISTS pass_token TEXT;

-- The registrations already on the books get one too. The subquery mentions
-- the row (r.id) so Postgres draws a new token for every row instead of one
-- for all of them.
UPDATE event_registrations r
SET pass_token = (
  SELECT string_agg(substr('23456789ABCDEFGHJKMNPQRSTVWXYZ', 1 + floor(random() * 30)::int, 1), '')
  FROM generate_series(1, 16) g
  WHERE r.id IS NOT NULL
)
WHERE r.pass_token IS NULL;

-- One pass, one registration. Also what the code lookup (a range on the first
-- eight characters) reads.
CREATE UNIQUE INDEX IF NOT EXISTS event_registrations_pass_token_key
  ON event_registrations (pass_token);

NOTIFY pgrst, 'reload schema';
