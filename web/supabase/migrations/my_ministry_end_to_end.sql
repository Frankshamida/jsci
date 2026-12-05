-- ============================================================
-- My Ministry, end to end (Sundays, My Schedule, Lineup Planner,
-- Songs & Lyrics, Meetings)
-- Run this in the Supabase SQL editor. Safe to re-run. The app works before
-- it is run (it just skips what needs these columns), so the order with the
-- deploy does not matter, but run it soon after: Media on the lineup, the
-- song check memory and "Parts I want to learn" all need it.
-- ============================================================

-- 1. Media on the lineup: { "Lyrics": ["Gab Chua"], "Media Live": [...], "Technical": [...] }
alter table schedules add column if not exists media jsonb not null default '{}'::jsonb;

-- 2. When an excuse was decided (the Requests tab sorts by it).
alter table lineup_excuses add column if not exists decided_at timestamptz;

-- 3. Parts a member wants to learn, for Joy's rotation tips (My Schedule).
--    Part names: 'Song Leader', 'Backup Singer', 'Keyboard', 'Guitarist',
--    'Bass', 'Drummer', 'Dancer', 'Lyrics', 'Media Live', 'Technical'.
alter table users add column if not exists paw_learn text[] not null default '{}';

-- 4. The worship-song check, remembered per video / track / title so a song
--    is never checked twice. verdict: 'ok' (worship song), 'no' (not for
--    worship), 'unsure' (could not tell). An 'unsure' one can be OK'd by a
--    Schedule Plotter or an admin (ok_by).
create table if not exists paw_song_checks (
  key text primary key,                 -- 'yt:<id>', 'sp:<id>' or 't:<title - artist>'
  title text,
  artist text,
  verdict text not null check (verdict in ('ok', 'no', 'unsure')),
  reason text,
  source text,                          -- 'artist', 'library', 'ai', 'manual'
  ok_by text,
  asked_by text,                        -- the Song Leader who asked for an OK
  asked_at timestamptz,
  checked_at timestamptz not null default now()
);
alter table paw_song_checks add column if not exists asked_by text;
alter table paw_song_checks add column if not exists asked_at timestamptz;
alter table paw_song_checks enable row level security;

-- 4b. The bell: the notice types the app writes. The first rule only took
--     info / success / warning / danger, so 'lineup' and 'substitute' notices
--     failed without a word and the bell stayed empty (same as notification_types.sql).
alter table notifications drop constraint if exists notifications_type_check;
alter table notifications add constraint notifications_type_check
  check (type in ('info', 'success', 'warning', 'danger', 'lineup', 'substitute', 'praise-worship'));

-- 5. One lineup per date. Only made when the table has no two lineups on one
--    date already; otherwise it says which dates to fix first.
do $$
declare dup text;
begin
  select string_agg(d::text, ', ') into dup from (
    select schedule_date as d from schedules group by schedule_date having count(*) > 1
  ) x;
  if dup is null then
    create unique index if not exists schedules_one_per_date on schedules (schedule_date);
  else
    raise notice 'Two lineups share these dates, so the one-per-date rule was not added: %. Remove the extra ones and run this again.', dup;
  end if;
end $$;

-- 6. One open excuse per person per date.
do $$
begin
  if not exists (
    select 1 from lineup_excuses where status in ('Pending', 'Approved')
    group by user_id, excuse_date having count(*) > 1
  ) then
    create unique index if not exists lineup_excuses_one_open
      on lineup_excuses (user_id, excuse_date) where status in ('Pending', 'Approved');
  else
    raise notice 'Someone has two open excuses on one date, so the one-open-excuse rule was not added.';
  end if;
end $$;

-- 7. Faster month reads.
create index if not exists lineup_excuses_date on lineup_excuses (excuse_date);
create index if not exists lineup_substitutes_date on lineup_substitutes (schedule_date);
create index if not exists notifications_user_created on notifications (user_id, created_at desc);
