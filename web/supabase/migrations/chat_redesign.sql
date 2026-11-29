-- ============================================================
-- Chat redesign: ministry group chats, Report to Super Admin,
-- the pastors' Care inbox, and replies / reactions / shared cards
-- on direct messages.
--
-- Run once in the Supabase SQL editor. Safe to run again.
-- Every table is read and written only by the server (service role);
-- RLS is on with no policies, like the rest of the app.
-- ============================================================

-- 1. Direct messages: a reply, a kind (text, a Community Hub post, a verse)
--    with its card details, and reactions ({ "💛": ["user-id", ...] }).
alter table public.messages add column if not exists reply_to uuid;
alter table public.messages add column if not exists kind text not null default 'text';
alter table public.messages add column if not exists meta jsonb;
alter table public.messages add column if not exists reactions jsonb not null default '{}'::jsonb;

-- 2. Ministry group chats. One group per ministry (group_key = the ministry's
--    name) plus 'pastors' for every Pastor. Who belongs is worked out from the
--    ministry list each time, so people join and leave with their ministry.
create table if not exists public.chat_group_messages (
  id uuid primary key default gen_random_uuid(),
  group_key text not null,
  sender_id uuid not null references public.users(id) on delete cascade,
  content text not null default '',
  kind text not null default 'text',          -- text | hub | verse | poll
  meta jsonb,                                  -- the card, or the poll: { q, opts: [..], votes: { userId: index } }
  reply_to uuid,
  reactions jsonb not null default '{}'::jsonb,
  is_pinned boolean not null default false,
  is_edited boolean not null default false,
  is_unsent boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists chat_group_messages_group_idx on public.chat_group_messages (group_key, created_at desc);
alter table public.chat_group_messages enable row level security;

-- When each person last read each group (for the unread counts).
create table if not exists public.chat_group_reads (
  user_id uuid not null references public.users(id) on delete cascade,
  group_key text not null,
  last_read_at timestamptz not null default now(),
  primary key (user_id, group_key)
);
alter table public.chat_group_reads enable row level security;

-- 3. Report to Super Admin. Only Super Admins can read these; the person
--    reported is never told who reported them.
create table if not exists public.chat_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.users(id) on delete cascade,
  kind text not null,                          -- hurt | member | broken | help
  details text not null default '',
  attached jsonb,                              -- { label, name, text, messageId, personId }
  status text not null default 'new',          -- new | done
  resolved_by uuid references public.users(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists chat_reports_status_idx on public.chat_reports (status, created_at desc);
alter table public.chat_reports enable row level security;

-- 4. The Care inbox. Joy adds a member when they write about wanting to die;
--    only accounts with the Pastor role can read these.
create table if not exists public.care_alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  text text not null default '',               -- what Joy noticed
  place text not null default '',              -- "Typed in a chat with Joshua · not sent"
  choices text[] not null default '{}',        -- what the member chose (Prayed with Joy, ...)
  status text not null default 'new',          -- new | mine | done
  taken_by uuid references public.users(id) on delete set null,
  notes jsonb not null default '[]'::jsonb,    -- [{ by, byName, at, text }]
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists care_alerts_status_idx on public.care_alerts (status, created_at desc);
create index if not exists care_alerts_user_idx on public.care_alerts (user_id, created_at desc);
alter table public.care_alerts enable row level security;
