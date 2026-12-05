-- ============================================================
-- Only ONE Super Admin account. Any number of Admins.
-- Run this in the Supabase SQL editor. Safe to re-run.
--
-- The app no longer offers or accepts Super Admin as a role to give
-- (GIVABLE_ROLES in src/lib/permissions.js). This makes the database hold
-- to the same rule, whatever writes to it:
--   * at most one account has role = 'Super Admin'
--   * Super Admin is never an added role (users.additional_roles)
--
-- Before running: there must already be only one Super Admin. The check below
-- stops with a list of them if there are more; change the extra ones to Admin
-- (or remove test accounts) first.
--
-- A new person takes over the Super Admin by resetting that SAME account to
-- their name, email and password (scripts/reset-staff-account.mjs). Its id
-- stays, so everything it has done stays with it.
-- ============================================================

do $$
declare
  supers text;
begin
  select string_agg(coalesce(email, id::text), ', ' order by created_at)
    into supers
    from users
   where role = 'Super Admin' or 'Super Admin' = any (additional_roles);
  if (select count(*) from users where role = 'Super Admin' or 'Super Admin' = any (additional_roles)) > 1 then
    raise exception 'More than one Super Admin: %. Keep one and change the others to Admin, then run this again.', supers;
  end if;
end $$;

-- At most one row may have role = 'Super Admin'.
create unique index if not exists users_one_super_admin
  on users ((role))
  where role = 'Super Admin';

-- Super Admin can no longer be an added role.
alter table users drop constraint if exists users_additional_roles_check;
alter table users add constraint users_additional_roles_check
  check (additional_roles <@ array['Church Member', 'Ministry Member', 'Pastor', 'Admin']);

-- ---- To undo ----
-- drop index if exists users_one_super_admin;
-- alter table users drop constraint if exists users_additional_roles_check;
-- alter table users add constraint users_additional_roles_check
--   check (additional_roles <@ array['Church Member', 'Ministry Member', 'Pastor', 'Admin', 'Super Admin']);
