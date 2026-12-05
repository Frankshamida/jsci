-- Paying for events by card, through Stripe (lib/eventStripe.js).
--
-- 1. Card is a fourth kind of payment method beside bank, online and cash.
--    payment_methods.category is plain text (see payment_method_cash.sql),
--    so nothing about the table changes: this only adds the one card entry,
--    switched on, so it can be ticked on an event straight away. Rename it
--    or hide it on the Payment methods page.
-- 2. A registration paid by card keeps the Stripe checkout, the payment and
--    the card's last 4 digits. Until this runs, card payment still works:
--    the payment's id is kept as the reference, which is enough to refund.
--
-- Safe to run more than once.

insert into public.payment_methods (category, name, logo_color, notes, is_active, sort_order)
select 'card', 'Credit / Debit Card', '#635bff',
       'Visa, Mastercard and other cards. You are marked paid as soon as it goes through.',
       true, 90
where not exists (select 1 from public.payment_methods where category = 'card');

alter table public.event_registrations add column if not exists stripe_session_id text;
alter table public.event_registrations add column if not exists stripe_payment_intent text;
alter table public.event_registrations add column if not exists card_last4 text;

create index if not exists event_registrations_stripe_pi_idx
  on public.event_registrations (stripe_payment_intent)
  where stripe_payment_intent is not null;

comment on column public.event_registrations.stripe_payment_intent is
  'Paid by card: the Stripe payment (pi_...). Every row of a group paid together carries the same one.';

notify pgrst, 'reload schema';
