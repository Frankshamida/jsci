-- ============================================================
-- Bible Reader (Dashboard > Resources > Bible Reader)
--   1. bible_marks          a member's highlights, notes and bookmarks,
--                           one row per verse
--   2. bible_reading_log    chapters a member has marked as read
--   3. bible_reading_days   the days they read, for the streak
--   4. bible_progress       where they left off (book, chapter, version)
--
--   Read and written only by the server (/api/bible/me, service role key):
--   RLS is on with no policies.
--
-- Run it in the Supabase SQL editor. Safe to run more than once.
-- ============================================================

CREATE TABLE IF NOT EXISTS bible_marks (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  book        TEXT NOT NULL,
  chapter     INTEGER NOT NULL,
  verse       INTEGER NOT NULL,
  color       TEXT,                               -- y | g | b | p, or none
  note        TEXT,
  bookmarked  BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT bible_marks_color_check CHECK (color IS NULL OR color IN ('y', 'g', 'b', 'p')),
  CONSTRAINT bible_marks_one_per_verse UNIQUE (user_id, book, chapter, verse)
);
CREATE INDEX IF NOT EXISTS idx_bible_marks_chapter ON bible_marks (user_id, book, chapter);
ALTER TABLE bible_marks ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS bible_reading_log (
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  book        TEXT NOT NULL,
  chapter     INTEGER NOT NULL,
  read_on     DATE NOT NULL,                      -- the Manila day it was marked
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, book, chapter)
);
ALTER TABLE bible_reading_log ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS bible_reading_days (
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day         DATE NOT NULL,
  chapters    INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (user_id, day)
);
ALTER TABLE bible_reading_days ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS bible_progress (
  user_id     UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  book        TEXT NOT NULL,
  chapter     INTEGER NOT NULL,
  version     TEXT NOT NULL DEFAULT 'KJV',
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE bible_progress ENABLE ROW LEVEL SECURITY;

NOTIFY pgrst, 'reload schema';
