-- ============================================================
-- Community Hub redesign (Dashboard > Community Hub, components/hub)
--
--   1. community_posts        a post type (Post, Verse, Prayer request,
--                             Testimony, Announcement, Event), the verse it
--                             shares, "post without my name", the event an
--                             Events post is about, and Joy's one-line
--                             summary of a long comment thread
--   2. post_prayers           "I'm praying" on a prayer request
--   3. community_post_reports a post sent to the admins to look at: by a
--                             member ("Report to the admins"), or by Joy when
--                             the writer posted past the kindness check
--   4. users.hub_last_seen_at the last visit to the hub, kept on the server
--                             so "new" is right on every device
--   5. birthday_greetings     is_public: a wish sent from the hub's
--                             "Celebrating today" card shows on the card;
--                             the private birthday messages stay private
--   6. birthday_reactions     Love, Fire and Praise on a birthday
--
--   Read and written only by the server (service role key): RLS is on with
--   no policies, as everywhere since security_rls_lockdown.sql.
--
-- Until this is run the hub still works: plain posts, reactions, comments
-- and photos as before. The new parts switch on when it is.
-- Run it in the Supabase SQL editor. Safe to run more than once.
-- ============================================================

-- ---- 1. community_posts ----
ALTER TABLE community_posts ADD COLUMN IF NOT EXISTS post_type TEXT NOT NULL DEFAULT 'post';
ALTER TABLE community_posts ADD COLUMN IF NOT EXISTS verse_ref TEXT;
ALTER TABLE community_posts ADD COLUMN IF NOT EXISTS verse_text TEXT;
ALTER TABLE community_posts ADD COLUMN IF NOT EXISTS is_anonymous BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE community_posts ADD COLUMN IF NOT EXISTS event_id UUID REFERENCES events (id) ON DELETE SET NULL;
ALTER TABLE community_posts ADD COLUMN IF NOT EXISTS joy_summary TEXT;
ALTER TABLE community_posts ADD COLUMN IF NOT EXISTS joy_summary_count INTEGER;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'community_posts_post_type_check') THEN
    ALTER TABLE community_posts ADD CONSTRAINT community_posts_post_type_check
      CHECK (post_type IN ('post', 'verse', 'prayer', 'testimony', 'announcement', 'event'));
  END IF;
END $$;

-- One Events post per event, however often the feed is opened.
CREATE UNIQUE INDEX IF NOT EXISTS community_posts_event_once
  ON community_posts (event_id) WHERE event_id IS NOT NULL;

-- ---- 2. post_prayers ----
CREATE TABLE IF NOT EXISTS post_prayers (
  post_id     UUID NOT NULL REFERENCES community_posts (id) ON DELETE CASCADE,
  user_id     UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (post_id, user_id)
);
ALTER TABLE post_prayers ENABLE ROW LEVEL SECURITY;

-- ---- 3. community_post_reports ----
CREATE TABLE IF NOT EXISTS community_post_reports (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id      UUID NOT NULL REFERENCES community_posts (id) ON DELETE CASCADE,
  reporter_id  UUID REFERENCES users (id) ON DELETE SET NULL,
  source       TEXT NOT NULL DEFAULT 'member' CHECK (source IN ('member', 'joy')),
  reason       TEXT,                                  -- phone | harsh | a member's words
  status       TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'kept', 'asked', 'removed')),
  resolved_by  UUID REFERENCES users (id) ON DELETE SET NULL,
  resolved_at  TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS community_post_reports_once
  ON community_post_reports (post_id, reporter_id, source);
CREATE INDEX IF NOT EXISTS community_post_reports_open
  ON community_post_reports (status, created_at DESC);
ALTER TABLE community_post_reports ENABLE ROW LEVEL SECURITY;

-- ---- 4. users.hub_last_seen_at ----
ALTER TABLE users ADD COLUMN IF NOT EXISTS hub_last_seen_at TIMESTAMPTZ;

-- ---- 5. birthday_greetings.is_public ----
ALTER TABLE birthday_greetings ADD COLUMN IF NOT EXISTS is_public BOOLEAN NOT NULL DEFAULT FALSE;

-- ---- 6. birthday_reactions ----
CREATE TABLE IF NOT EXISTS birthday_reactions (
  celebrant_id   UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  user_id        UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  year           INTEGER NOT NULL,                    -- the birthday's year, Manila time
  reaction_type  TEXT NOT NULL CHECK (reaction_type IN ('heart', 'fire', 'praise')),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (celebrant_id, user_id, year)
);
ALTER TABLE birthday_reactions ENABLE ROW LEVEL SECURITY;
