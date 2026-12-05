-- GCash, Maya and QR Ph through HitPay (lib/hitpay.js).
--
-- 1. hitpay_checkouts: one row per HitPay checkout this site opens - what it is
--    for (a gift, an event registration, a service booking) under a random
--    token of our own. The return page and the webhook find the payment here,
--    then ask HitPay itself whether it was paid. Server only: RLS is on and
--    there are no policies, so only the service role reads or writes it.
-- 2. Where a payment lands, it keeps HitPay's payment id (how a refund finds it).
-- 3. One "GCash · Maya · QR Ph" payment method, switched on, so an event can
--    tick it like Cash or Card. Rename it or hide it on Mode of Payment.
-- 4. A booking may now be paid by "wallet".
--
-- Safe to run more than once.

create table if not exists public.hitpay_checkouts (
  token        text primary key,
  request_id   text not null unique,
  kind         text not null check (kind in ('give', 'event', 'booking')),
  target       text not null,
  amount       numeric(12, 2) not null check (amount > 0),
  currency     text not null default 'PHP',
  payload      jsonb not null default '{}'::jsonb,
  status       text not null default 'open' check (status in ('open', 'processing', 'paid', 'expired', 'failed', 'refunded')),
  payment_id   text,
  payment_type text,
  test         boolean not null default false,
  settled_at   timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists hitpay_checkouts_target_idx on public.hitpay_checkouts (kind, target);
alter table public.hitpay_checkouts enable row level security;
comment on table public.hitpay_checkouts is
  'HitPay checkouts opened by the site (lib/hitpay.js). Server only. The money rows (giving_gifts, event_registrations, service_bookings) are written from HitPay''s own answer, never from this table alone.';

-- Gifts: written once paid, like card gifts; one gift per HitPay request.
alter table public.giving_gifts add column if not exists hitpay_request_id text;
alter table public.giving_gifts add column if not exists hitpay_payment_id text;
create unique index if not exists giving_gifts_hitpay_request_key
  on public.giving_gifts (hitpay_request_id) where hitpay_request_id is not null;

-- Event registrations: every row of a group paid together carries the same payment.
alter table public.event_registrations add column if not exists hitpay_request_id text;
alter table public.event_registrations add column if not exists hitpay_payment_id text;
create index if not exists event_registrations_hitpay_payment_idx
  on public.event_registrations (hitpay_payment_id) where hitpay_payment_id is not null;

-- Service bookings.
alter table public.service_bookings add column if not exists hitpay_request_id text;
alter table public.service_bookings add column if not exists hitpay_payment_id text;
alter table public.service_bookings drop constraint if exists service_bookings_way_check;
alter table public.service_bookings add constraint service_bookings_way_check
  check (payment_way is null or payment_way in ('card', 'qr', 'office', 'wallet'));

insert into public.payment_methods (category, name, logo_color, notes, is_active, sort_order)
select 'hitpay', 'GCash · Maya · QR Ph', '#0a5cff',
       'Pay with GCash, Maya or any bank app that scans QR Ph. You are marked paid as soon as it goes through.',
       true, 85
where not exists (select 1 from public.payment_methods where category = 'hitpay');

notify pgrst, 'reload schema';
