-- ============================================================
-- Takes away what demo_church_activity.sql added, and nothing else:
--   - every row listed in demo_data_rows (attendance, lineups, excuses,
--     substitutes, swaps, meetings and their RSVPs, gifts and the four
--     donation drives)
--   - the roles it gave: each of those accounts goes back to its old role,
--     ministry, positions and status. An account someone has changed by
--     hand since is left as it is, and listed below.
-- Run it in the Supabase SQL editor.
-- ============================================================

BEGIN;

DELETE FROM meeting_rsvps WHERE id IN (SELECT row_id FROM demo_data_rows WHERE batch = 'demo-2026-12' AND tbl = 'meeting_rsvps');
DELETE FROM ministry_meetings WHERE id IN (SELECT row_id FROM demo_data_rows WHERE batch = 'demo-2026-12' AND tbl = 'ministry_meetings');
DELETE FROM lineup_swaps WHERE id IN (SELECT row_id FROM demo_data_rows WHERE batch = 'demo-2026-12' AND tbl = 'lineup_swaps');
DELETE FROM lineup_substitutes WHERE id IN (SELECT row_id FROM demo_data_rows WHERE batch = 'demo-2026-12' AND tbl = 'lineup_substitutes');
DELETE FROM lineup_excuses WHERE id IN (SELECT row_id FROM demo_data_rows WHERE batch = 'demo-2026-12' AND tbl = 'lineup_excuses');
DELETE FROM attendance WHERE id IN (SELECT row_id FROM demo_data_rows WHERE batch = 'demo-2026-12' AND tbl = 'attendance');
DELETE FROM schedules WHERE id IN (SELECT row_id FROM demo_data_rows WHERE batch = 'demo-2026-12' AND tbl = 'schedules');
DO $$
BEGIN
  IF to_regclass('public.giving_gifts') IS NOT NULL THEN
    DELETE FROM giving_gifts WHERE id IN (SELECT row_id FROM demo_data_rows WHERE batch = 'demo-2026-12' AND tbl = 'giving_gifts');
    DELETE FROM giving_campaigns WHERE id IN (SELECT row_id FROM demo_data_rows WHERE batch = 'demo-2026-12' AND tbl = 'giving_campaigns');
  END IF;
END $$;
DELETE FROM demo_data_rows WHERE batch = 'demo-2026-12';

-- The old roles, where nobody has changed the account since.
WITH back AS (
  UPDATE users u
     SET role = coalesce(r.old_role, 'Guest'), ministry = r.old_ministry, sub_role = r.old_sub_role, status = r.old_status
    FROM demo_data_roles r
   WHERE r.batch = 'demo-2026-12' AND r.user_id = u.id
     AND u.role IS NOT DISTINCT FROM r.new_role
     AND u.ministry IS NOT DISTINCT FROM r.new_ministry
     AND u.sub_role IS NOT DISTINCT FROM r.new_sub_role
  RETURNING u.id)
DELETE FROM demo_data_roles WHERE user_id IN (SELECT id FROM back);

COMMIT;

-- Check: everything 0, and no accounts left over. Any account listed was
-- changed by hand after the demo data was added: set its role in User
-- Management if it should go back too.
SELECT 'rows still listed' AS what, NULL AS account, count(*) AS count FROM demo_data_rows WHERE batch = 'demo-2026-12'
UNION ALL
SELECT 'changed by hand since, not put back', trim(u.firstname || ' ' || u.lastname) || ' (' || u.role || ')', NULL
  FROM demo_data_roles r JOIN users u ON u.id = r.user_id WHERE r.batch = 'demo-2026-12';
