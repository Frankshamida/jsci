-- ============================================================
-- Reports & Logs (Reports, Audit Logs, Cloudinary Usage).
-- Run this in the Supabase SQL editor. Safe to re-run.
--
-- 1. cloudinary_usage_daily: one reading of the Cloudinary usage per day.
--    The Cloudinary Usage page saves it each time it reads the usage
--    (src/lib/cloudUsageServer.js) and draws the 30-day chart and the
--    "where this month is heading" forecast from it. Cloudinary itself only
--    gives today's figures, so the history starts the day this is run.
-- 2. An index so the Audit Logs page can read the newest days quickly.
--
-- Only the server reads and writes these (service-role key), so row level
-- security is on with no policies: the browser cannot read them.
-- ============================================================

create table if not exists public.cloudinary_usage_daily (
  day                     date primary key,            -- Manila date
  credits_used            numeric not null default 0,
  credits_limit           numeric not null default 25,
  storage_bytes           bigint  not null default 0,
  bandwidth_bytes         bigint  not null default 0,
  transformations         bigint  not null default 0,
  storage_credits         numeric not null default 0,
  bandwidth_credits       numeric not null default 0,
  transformation_credits  numeric not null default 0,
  assets                  integer not null default 0,
  saved_at                timestamptz not null default now()
);

alter table public.cloudinary_usage_daily enable row level security;

create index if not exists audit_logs_created_at_idx
  on public.audit_logs (created_at desc);
