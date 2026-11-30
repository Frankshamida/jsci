-- ============================================================
-- Joy AI (Dashboard > Joy AI)
--   1. Who Joy may use each document for: everyone (the homepage too),
--      members (signed in), or leaders (Ministry Members, Pastors, Admins).
--   2. Questions Joy could not answer, without names, so an Admin can write
--      the answer once (kept 30 days).
--   3. One row per question Joy answered, with no words and no names: which
--      documents she used and whether she was unsure. The Overview's numbers.
--   4. Short notes a person asked Joy to remember (only when the Super Admin
--      switches that on), each one theirs to see and forget.
--
--   Read and written only by the server (service role key): RLS is on with
--   no policies.
--
-- Run it in the Supabase SQL editor. Safe to run more than once.
-- ============================================================

ALTER TABLE joy_knowledge_docs ADD COLUMN IF NOT EXISTS audience TEXT NOT NULL DEFAULT 'everyone';
ALTER TABLE joy_knowledge_docs DROP CONSTRAINT IF EXISTS joy_knowledge_docs_audience_check;
ALTER TABLE joy_knowledge_docs ADD CONSTRAINT joy_knowledge_docs_audience_check CHECK (audience IN ('everyone', 'members', 'leaders'));

CREATE TABLE IF NOT EXISTS joy_unanswered (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question       TEXT NOT NULL,
  question_key   TEXT NOT NULL,                 -- the question, simplified, to count repeats
  asked_count    INTEGER NOT NULL DEFAULT 1,
  place          TEXT,                          -- 'Homepage' or the dashboard page
  status         TEXT NOT NULL DEFAULT 'open',
  answer_doc_id  UUID REFERENCES joy_knowledge_docs(id) ON DELETE SET NULL,
  handled_by     UUID REFERENCES users(id) ON DELETE SET NULL,
  handled_at     TIMESTAMPTZ,
  first_asked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_asked_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT joy_unanswered_status_check CHECK (status IN ('open', 'answered', 'ignored'))
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_joy_unanswered_key ON joy_unanswered (question_key);
CREATE INDEX IF NOT EXISTS idx_joy_unanswered_status ON joy_unanswered (status, last_asked_at DESC);
ALTER TABLE joy_unanswered ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS joy_questions (
  id       BIGSERIAL PRIMARY KEY,
  asked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  place    TEXT NOT NULL DEFAULT 'home',        -- 'home' | 'dashboard'
  doc_ids  UUID[] NOT NULL DEFAULT '{}',
  unsure   BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX IF NOT EXISTS idx_joy_questions_at ON joy_questions (asked_at DESC);
ALTER TABLE joy_questions ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS joy_memories (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  note       TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_joy_memories_user ON joy_memories (user_id, created_at DESC);
ALTER TABLE joy_memories ENABLE ROW LEVEL SECURITY;

NOTIFY pgrst, 'reload schema';
