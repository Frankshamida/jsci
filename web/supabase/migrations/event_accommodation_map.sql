-- ============================================================
-- Where attendees stay: the hotel, its address, and its pin on the map
-- Run this in the Supabase SQL editor. Safe to re-run.
--
-- The event form's Accommodation tab (Create / Edit Event, Registration step)
-- takes the hotel's name, its address and a pin dropped on the map, next to
-- the accommodation price. The name and address columns came first, in
-- event_accommodation_hotel.sql; they are added here again (harmless if they
-- exist) so this one file is all a database needs.
--
-- Until this is run the event still saves; only the accommodation details are
-- skipped, and the admin is told to run it.
-- ============================================================

alter table public.events
  add column if not exists accommodation_hotel text,
  add column if not exists accommodation_address text,
  add column if not exists accommodation_latitude double precision,
  add column if not exists accommodation_longitude double precision;

comment on column public.events.accommodation_hotel is
  'Name of the hotel or place the attendees check in to. Null = the event venue.';
comment on column public.events.accommodation_address is
  'Address of that hotel, shown to attendees while registering and on their Extras page.';
comment on column public.events.accommodation_latitude is
  'Map pin of the hotel (WGS84). Null = no pin; the address is searched instead.';
comment on column public.events.accommodation_longitude is
  'Map pin of the hotel (WGS84). Null = no pin; the address is searched instead.';

-- PostgREST reads the new columns straight away.
notify pgrst, 'reload schema';
