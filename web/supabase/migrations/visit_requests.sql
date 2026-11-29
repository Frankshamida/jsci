-- ============================================================
-- First-time visitors
--   "Plan Your First Visit" on the homepage: a visitor saves a seat at a
--   gathering (their name, which gathering, how many, a mobile number or
--   email, whether children are coming), or asks the church office a
--   question. The office (Admins) and the Head Usher see each one in
--   Dashboard > First-time Visitors and mark it contacted or welcomed.
--
--   ip_hash is a one-way hash of the sender's address, only to stop one
--   address sending dozens of requests; the address itself is not kept.
--
--   Read and written only by the server (/api/visit-requests, with the
--   service role key): RLS is on with no policies.
--
-- Run it in the Supabase SQL editor. Safe to run more than once.
-- ============================================================

CREATE TABLE IF NOT EXISTS visit_requests (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind             TEXT NOT NULL,
  name             TEXT NOT NULL,
  contact          TEXT NOT NULL,
  service_name     TEXT,
  service_date     DATE,
  service_time     TEXT,
  people           INTEGER NOT NULL DEFAULT 1,
  with_kids        BOOLEAN NOT NULL DEFAULT FALSE,
  question         TEXT,
  status           TEXT NOT NULL DEFAULT 'new',
  staff_note       TEXT,
  handled_by       UUID,
  handled_by_name  TEXT,
  handled_at       TIMESTAMPTZ,
  ip_hash          TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT visit_requests_kind_check CHECK (kind IN ('seat', 'question')),
  CONSTRAINT visit_requests_status_check CHECK (status IN ('new', 'contacted', 'welcomed', 'closed')),
  CONSTRAINT visit_requests_people_check CHECK (people BETWEEN 1 AND 12),
  CONSTRAINT visit_requests_name_check CHECK (length(trim(name)) > 0)
);

CREATE INDEX IF NOT EXISTS idx_visit_requests_status ON visit_requests (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_visit_requests_date ON visit_requests (service_date);
CREATE INDEX IF NOT EXISTS idx_visit_requests_ip ON visit_requests (ip_hash, created_at);

-- Server only: RLS on, no policies.
ALTER TABLE visit_requests ENABLE ROW LEVEL SECURITY;
