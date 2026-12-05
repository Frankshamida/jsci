-- ============================================================
-- Church services: the first pastor to accept is assigned
--   Nobody picks a pastor any more. A request goes to every pastor who is
--   free at that time; the first to accept takes it, and the others see it
--   as taken. A pastor who taps "Not for me" stops seeing it. If nobody
--   accepts within 24 hours (or the day is under 48 hours away, or every
--   pastor asked passed), the church office is told and assigns one.
--
--   asked_pastors   the pastors the request went to
--   passed_pastors  the ones who said "Not for me"
--   opened_at       when it went out to them (again, after a decline)
--
-- Run it in the Supabase SQL editor AFTER church_service_bookings.sql.
-- Safe to run more than once.
-- ============================================================

ALTER TABLE service_bookings ADD COLUMN IF NOT EXISTS asked_pastors  UUID[] NOT NULL DEFAULT '{}';
ALTER TABLE service_bookings ADD COLUMN IF NOT EXISTS passed_pastors UUID[] NOT NULL DEFAULT '{}';
ALTER TABLE service_bookings ADD COLUMN IF NOT EXISTS opened_at      TIMESTAMPTZ;

-- "Open requests for me": the pastor's id inside asked_pastors.
CREATE INDEX IF NOT EXISTS idx_service_bookings_asked ON service_bookings USING GIN (asked_pastors);
CREATE INDEX IF NOT EXISTS idx_service_bookings_open ON service_bookings (status, start_at) WHERE pastor_id IS NULL;

-- Requests sent before this change to "any available pastor" stay with the
-- church office, as they were.
UPDATE service_bookings SET needs_reassign = TRUE
 WHERE status = 'pending' AND pastor_id IS NULL AND cardinality(asked_pastors) = 0 AND needs_reassign = FALSE;
