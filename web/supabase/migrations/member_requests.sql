-- ============================================================
-- Member requests
--   A Guest presses "Member Request" on their Home in the dashboard
--   (components/guest/GuestOverview). The Super Admin gets a notice in the
--   bell that opens User Management on that account, and the account's row
--   there shows "Member request" until it is given a member role.
--
--   member_requested_at  when the Guest last asked (NULL = never).
--
--   Written only by the server (/api/profile/member-request). Until this is
--   run, the request still sends the notice; the app reads it back from the
--   notices instead.
--
-- Run it in the Supabase SQL editor. Safe to run more than once.
-- ============================================================

ALTER TABLE users ADD COLUMN IF NOT EXISTS member_requested_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS users_member_requested_at_idx
  ON users (member_requested_at) WHERE member_requested_at IS NOT NULL;
