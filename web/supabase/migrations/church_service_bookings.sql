-- ============================================================
-- Church services: Book a Pastor
--   Anyone sees the 37 services on /church-services (lib/churchServicesData).
--   A signed-in guest or member books one: picks the place, the date and
--   time, and a pastor (or "any available pastor"), and answers the
--   service's questions. The pastor answers in Dashboard > Bookings:
--     accept, and say what to give - an amount, a love offering, a donation
--     to the church, or free;  suggest a new time;  or decline.
--   An amount is paid by card (Stripe), GCash / bank QR (a receipt the
--   office checks) or at the church office. The pastor marks it done after.
--   Everyone concerned hears about each step in the bell and by email.
--
--   service_bookings           one booking, from request to done
--   pastor_availability        a pastor's usual week and booking rules
--   pastor_availability_days   days a pastor marked differently
--   pastor_time_away           a pastor's trips and leave (dates only)
--
--   Read and written only by the server (/api/bookings/*, with the service
--   role key): RLS is on with no policies.
--
-- Run it in the Supabase SQL editor. Safe to run more than once.
-- ============================================================

CREATE TABLE IF NOT EXISTS service_bookings (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ref                TEXT NOT NULL UNIQUE,                 -- BK-7F3K2, on receipts and emails
  service_slug       TEXT NOT NULL,
  service_name       TEXT NOT NULL,
  category           TEXT NOT NULL,
  requester_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  requester_name     TEXT NOT NULL,
  requester_email    TEXT,
  requester_phone    TEXT,
  pastor_id          UUID REFERENCES users(id) ON DELETE SET NULL,   -- NULL: any available pastor, the office assigns one
  pastor_name        TEXT,
  venue_kind         TEXT NOT NULL DEFAULT 'church',
  venue_place        TEXT,
  start_at           TIMESTAMPTZ NOT NULL,
  minutes            INTEGER NOT NULL DEFAULT 60,
  details            JSONB NOT NULL DEFAULT '{}'::jsonb,   -- answers to the service's questions
  note               TEXT,                                  -- "Anything the pastor should know"
  status             TEXT NOT NULL DEFAULT 'pending',
  proposed_start_at  TIMESTAMPTZ,                           -- the pastor's new time, while status = new_time
  give_kind          TEXT,                                  -- amount | love | donation | free
  amount             NUMERIC(12,2),                         -- what the pastor asked (give_kind = amount)
  suggested_amount   NUMERIC(12,2),                         -- an optional figure for a love offering or donation
  pay_by             DATE,
  pastor_note        TEXT,
  decline_reason     TEXT,
  needs_reassign     BOOLEAN NOT NULL DEFAULT FALSE,        -- declined: the office should find another pastor
  payment_way        TEXT,                                  -- card | qr | office (what the requester chose)
  payment_status     TEXT NOT NULL DEFAULT 'none',          -- none | unpaid | review | paid
  paid_amount        NUMERIC(12,2),
  paid_at            TIMESTAMPTZ,
  payment_method     TEXT,                                  -- "Card", "GCash", "Cash at the office"
  payment_ref        TEXT,                                  -- Stripe payment intent, or the office's note
  proof_url          TEXT,                                  -- the receipt picture for a QR payment
  stripe_session_id  TEXT,
  receipt_no         TEXT,
  reminders          JSONB NOT NULL DEFAULT '{}'::jsonb,    -- which reminders went out
  history            JSONB NOT NULL DEFAULT '[]'::jsonb,    -- [{ at, what, by }]
  answered_at        TIMESTAMPTZ,
  completed_at       TIMESTAMPTZ,
  cancelled_at       TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT service_bookings_status_check CHECK (status IN ('pending', 'new_time', 'awaiting_payment', 'confirmed', 'completed', 'declined', 'cancelled')),
  CONSTRAINT service_bookings_venue_check CHECK (venue_kind IN ('church', 'venue')),
  CONSTRAINT service_bookings_give_check CHECK (give_kind IS NULL OR give_kind IN ('amount', 'love', 'donation', 'free')),
  CONSTRAINT service_bookings_way_check CHECK (payment_way IS NULL OR payment_way IN ('card', 'qr', 'office')),
  CONSTRAINT service_bookings_pay_check CHECK (payment_status IN ('none', 'unpaid', 'review', 'paid')),
  CONSTRAINT service_bookings_minutes_check CHECK (minutes BETWEEN 15 AND 600),
  CONSTRAINT service_bookings_amount_check CHECK (amount IS NULL OR amount >= 0)
);

CREATE INDEX IF NOT EXISTS idx_service_bookings_pastor ON service_bookings (pastor_id, start_at);
CREATE INDEX IF NOT EXISTS idx_service_bookings_requester ON service_bookings (requester_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_service_bookings_status ON service_bookings (status, start_at);
CREATE INDEX IF NOT EXISTS idx_service_bookings_session ON service_bookings (stripe_session_id) WHERE stripe_session_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS pastor_availability (
  pastor_id   UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  weekly      JSONB NOT NULL DEFAULT '{}'::jsonb,   -- {"0": {"s": "some", "from": "13:00", "to": "17:00"}, "1": {"s": "off"}, ...}
  rules       JSONB NOT NULL DEFAULT '{}'::jsonb,   -- {"windowMonths": 6, "noticeDays": 3, "maxPerDay": 3, "bufferMin": 60}
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS pastor_availability_days (
  pastor_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day         DATE NOT NULL,
  status      TEXT NOT NULL,
  from_time   TEXT,
  to_time     TEXT,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (pastor_id, day),
  CONSTRAINT pastor_availability_days_status_check CHECK (status IN ('open', 'some', 'off'))
);

CREATE TABLE IF NOT EXISTS pastor_time_away (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pastor_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  start_date  DATE NOT NULL,
  end_date    DATE NOT NULL,
  reason      TEXT,                                 -- seen by the pastor and the office only
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT pastor_time_away_dates_check CHECK (end_date >= start_date)
);

CREATE INDEX IF NOT EXISTS idx_pastor_time_away ON pastor_time_away (pastor_id, start_date);

-- Server only: RLS on, no policies.
ALTER TABLE service_bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE pastor_availability ENABLE ROW LEVEL SECURITY;
ALTER TABLE pastor_availability_days ENABLE ROW LEVEL SECURITY;
ALTER TABLE pastor_time_away ENABLE ROW LEVEL SECURITY;
