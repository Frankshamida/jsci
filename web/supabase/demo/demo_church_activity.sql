-- ============================================================
-- DEMO DATA: four months of church life, Aug 1, 2026 to today
--
-- Run it once in the Supabase SQL editor (paste all of it, Run). The main
-- part is one block: all of it happens or none of it. Running it again adds
-- only what is still missing.
--
-- 1. ROLES. Every Guest account becomes a Ministry Member and Verified, so
--    the Praise & Worship pickers (Monthly Planner, lineups, substitutes)
--    have many more people to choose from:
--      Song Leader (also Backup Singer), Backup Singer, Musician (Keyboard,
--      Guitar, Bass or Drums) or Dancer, spread evenly.
--    A Guest who asked for a ministry keeps it: Ashers -> Usher, Dancers ->
--    Dancer, Media -> Media (Lyrics).
--    Dancers saved under the old ministry name "Dancers" are moved to
--    Praise And Worship, as User Management saves them, so the pickers
--    list them too.
--    Left alone: the Demo accounts (@example.com), accounts named like the
--    church or a test/admin/demo account, and any name two accounts share
--    (lineups match people by full name, so a shared name matches nobody).
--
-- 2. LINEUPS. A Sunday lineup for every past Sunday that has none: Song
--    Leader, 3 Backup Singers, one per instrument, up to 3 dancers, 2 slow
--    and 3 fast songs, practice the Saturday before at 3:00 PM. Nothing for
--    today or later: a lineup ahead is a real assignment.
--    With them, what the team does: excuses (most approved, one turned
--    down), a substitute who covered for someone, two approved date swaps
--    and one declined.
--
-- 3. ATTENDANCE for every Ministry Member, Church Member and Pastor (not
--    the Demo accounts or one named like a test/admin/demo account):
--      Sunday Service    9:00 AM  (the serving team arrives by 7:30)
--      Bible Study       Friday 7:00 PM
--      Practice          Saturday 3:00 PM, for that Sunday's team
--    Present, or Late after 5 minutes. A serving team member who did not
--    come is Absent; one with an approved excuse is Excused. Check-ins are
--    by hand (marked by the Admin), and from October also by the Ministry
--    app's GPS.
--    A realistic mix, the same every time: most people are faithful; two
--    Ministry Members stopped coming about five weeks ago (Joyful Cares
--    asks for a follow-up), one comes less since two months ago, one now
--    and then.
--
-- 4. MEETINGS. A Praise & Worship meeting every month and a Media huddle
--    every other month, all Completed, with RSVPs from their members.
--
-- 5. GIVING, from the same people:
--      Tithes     most members every month on payday (the 15th and/or the
--                 end of the month), each their own amount, online or in
--                 cash at church
--      Offering   envelopes at the Sunday services they came to, the loose
--                 offering from the plate every Sunday, and some online
--      Donation   four donation drives (Youth Camp Scholarships, New Sound
--                 System, Typhoon Relief, Christmas Outreach), from about
--                 half the church and some friends without an account
--    Cash is recorded by the Admin as treasurer; online gifts go through
--    the church's own payment methods and were confirmed by the Admin.
--    The last two days' online gifts are still Pending, so Giving has
--    some to confirm; a few Failed and Refunded.
--    The drives are NOT published (no public page, nobody can send real
--    money to them); they show in Dashboard > Giving and the reports.
--    No email address is kept on these gifts, so no receipt email can
--    ever go out for them.
--
-- Nothing already there is changed: a day someone already has a mark, or a
-- Sunday that already has a lineup, stays as it is. No notifications or
-- emails are sent.
--
-- Everything it adds is listed in demo_data_rows, and every role it changes
-- is saved in demo_data_roles, so demo_church_activity_remove.sql takes it
-- all away again and gives the Guests back their old role.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.demo_data_rows (
  batch    text NOT NULL,
  tbl      text NOT NULL,
  row_id   uuid NOT NULL,
  added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tbl, row_id)
);
CREATE TABLE IF NOT EXISTS public.demo_data_roles (
  batch        text NOT NULL,
  user_id      uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  old_role     text,
  old_ministry text,
  old_sub_role text,
  old_status   text,
  new_role     text,
  new_ministry text,
  new_sub_role text,
  new_status   text,
  changed_at   timestamptz NOT NULL DEFAULT now()
);
-- Not readable through the website's API.
ALTER TABLE public.demo_data_rows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.demo_data_roles ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  tag CONSTANT text := 'demo-2026-12';
  church_lat CONSTANT float8 := 10.319767311613345;
  church_lng CONSTANT float8 := 123.8992883502071;
  -- The parts new Praise & Worship people get, in turn.
  slots CONSTANT text[] := ARRAY[
    'Song Leaders, Backup Singer', 'Backup Singer', 'Instrumentalist, Keyboard', 'Dancer',
    'Backup Singer', 'Instrumentalist, Guitarist', 'Backup Singer', 'Instrumentalist, Drummer',
    'Dancer', 'Song Leaders, Backup Singer', 'Backup Singer', 'Instrumentalist, Bass',
    'Backup Singer', 'Dancer', 'Instrumentalist, Keyboard', 'Backup Singer',
    'Song Leaders, Backup Singer', 'Instrumentalist, Guitarist', 'Dancer', 'Backup Singer',
    'Instrumentalist, Bass', 'Backup Singer', 'Instrumentalist, Drummer', 'Dancer'];
  instruments CONSTANT text[] := ARRAY['Keyboard', 'Guitarist', 'Bass', 'Drummer'];
  slow_titles CONSTANT text[] := ARRAY['Goodness of God', 'Way Maker', 'Living Hope', 'Build My Life', 'What a Beautiful Name',
    'Great Are You Lord', 'Holy Spirit', 'King of Kings', 'The Blessing', '10,000 Reasons', 'Here I Am to Worship',
    'Amazing Grace (My Chains Are Gone)', 'Who You Say I Am', 'O Come to the Altar'];
  fast_titles CONSTANT text[] := ARRAY['This Is Amazing Grace', 'Raise a Hallelujah', 'Glorious Day', 'Happy Day', 'Shout to the Lord',
    'Graves into Gardens', 'Forever', 'Champion', 'Days of Elijah', 'Our God', 'Mighty to Save', 'Celebrate Jesus',
    'Blessed Be Your Name', 'Indescribable', 'Trading My Sorrows', 'Open Heaven (River Wild)'];
  excuse_reasons CONSTANT text[] := ARRAY['Overtime at work, I cannot get off in time.', 'Family emergency in the province, I have to travel.',
    'Sick with fever since Friday.', 'Out of town for my cousin''s wedding.'];
  sub_reasons CONSTANT text[] := ARRAY['I have an exam on Monday and need the whole weekend to review.', 'My mother is in the hospital this weekend.',
    'Company outing out of town.', 'I lost my voice this week.'];
  swap_reasons CONSTANT text[] := ARRAY['Can we trade Sundays? I will be in Bohol that weekend.', 'Trade with me? I have a family lunch that day.',
    'Could you take my Sunday? I can take yours the week after.'];
  -- Giving.
  receipt_chars CONSTANT text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   -- as lib/givingServer.js (no 0/O, 1/I)
  tithe_amounts CONSTANT int[] := ARRAY[300, 500, 500, 800, 1000, 1000, 1200, 1500, 2000, 2000, 2500, 3000, 4000, 5000];
  offering_amounts CONSTANT int[] := ARRAY[20, 50, 50, 100, 100, 100, 150, 200, 200, 300, 500, 1000];
  online_offerings CONSTANT int[] := ARRAY[100, 200, 300, 500, 500, 1000];
  donation_amounts CONSTANT int[] := ARRAY[200, 300, 500, 500, 1000, 1000, 1000, 1500, 2000, 2000, 3000, 5000, 10000];
  donation_notes CONSTANT text[] := ARRAY['Praying for every family this reaches.', 'God bless this work!', 'In thanksgiving for God''s faithfulness.',
    'Small, but from the heart.', 'For His glory.', 'From our family to yours.'];
  outside_first CONSTANT text[] := ARRAY['Maria', 'Jose', 'Ana', 'Ramon', 'Rosario', 'Danilo', 'Teresita', 'Arnel', 'Lorna', 'Edgardo', 'Marites', 'Rogelio'];
  outside_last CONSTANT text[] := ARRAY['Villarin', 'Cabahug', 'Ybañez', 'Alcantara', 'Labra', 'Ompad', 'Pacaña', 'Sanchez', 'Tabada', 'Gonzaga'];

  today date := (now() AT TIME ZONE 'Asia/Manila')::date;
  first_day date;
  drift_after date;
  slip_after date;
  gps_from date;
  marker uuid;
  plotter text;
  host uuid;
  host_name text;

  leaders text[];
  singers text[];
  dancers text[];
  players text[];
  steps date[];
  n_sundays int;
  i int;
  k int;
  d date;
  tok text;
  pick text;
  lead text;
  used text[];
  backups text[];
  band jsonb;
  dance text[];
  slow jsonb;
  fast jsonb;
  req text;
  subst text;
  who text;
  verdict text;
  sched_id uuid;
  sched_code text;
  plotted_at timestamptz;
  rid uuid;
  cur record;
  prev record;
  treasurer text;
  m_ids uuid[];
  m_names text[];
  m_cats text[];
  cash_id uuid;
  cash_name text;

  made_roles int := 0;
  made_lineups int := 0;
  made_excuses int := 0;
  made_subs int := 0;
  made_swaps int := 0;
  made_marks int := 0;
  made_meetings int := 0;
  made_rsvps int := 0;
  made_drives int := 0;
  made_gifts int := 0;
BEGIN
  first_day := date_trunc('month', today - interval '4 months')::date;   -- Aug 1 when run in December
  drift_after := today - 36;      -- two stopped coming about five weeks ago
  slip_after := today - 63;       -- one comes less since about two months ago
  gps_from := (date_trunc('month', first_day) + interval '2 months')::date;  -- the Ministry app's GPS check-in

  -- ==========================================================
  -- 1. Roles: the Guests become Ministry Members.
  -- ==========================================================
  CREATE TEMP TABLE dd_new ON COMMIT DROP AS
  SELECT u.id,
         lower(coalesce(u.ministry, '')) AS asked,
         u.role, u.ministry, u.sub_role, u.status,
         row_number() OVER (ORDER BY md5(u.id::text || tag)) AS rn
    FROM users u
   WHERE u.is_active IS NOT FALSE
     AND coalesce(u.role, 'Guest') = 'Guest'
     AND coalesce(cardinality(u.additional_roles), 0) = 0
     AND coalesce(u.email, '') NOT ILIKE '%@example.com'
     AND trim(coalesce(u.firstname, '')) <> ''
     AND trim(coalesce(u.firstname, '') || ' ' || coalesce(u.lastname, '')) !~* '(church|joyful sound|jsci|sanctuary|\mtest\M|\mdemo\M|\madmin\M)'
     AND NOT EXISTS (
           SELECT 1 FROM users v
            WHERE v.id <> u.id AND v.is_active IS NOT FALSE
              AND lower(trim(coalesce(v.firstname, '') || ' ' || coalesce(v.lastname, '')))
                = lower(trim(coalesce(u.firstname, '') || ' ' || coalesce(u.lastname, ''))));

  ALTER TABLE dd_new ADD COLUMN new_ministry text, ADD COLUMN new_sub_role text;
  UPDATE dd_new SET
    new_ministry = CASE WHEN asked ~ '(asher|usher)' THEN 'Ashers'
                        WHEN asked = 'media' THEN 'Media'
                        ELSE 'Praise And Worship' END,
    new_sub_role = CASE WHEN asked ~ '(asher|usher)' THEN 'Usher'
                        WHEN asked = 'media' THEN 'Lyrics'
                        WHEN asked ~ 'danc' THEN 'Dancer'
                        ELSE slots[(rn - 1) % array_length(slots, 1) + 1] END;

  INSERT INTO demo_data_roles (batch, user_id, old_role, old_ministry, old_sub_role, old_status,
                               new_role, new_ministry, new_sub_role, new_status)
  SELECT tag, n.id, n.role, n.ministry, n.sub_role, n.status, 'Ministry Member', n.new_ministry, n.new_sub_role, 'Verified'
    FROM dd_new n
  ON CONFLICT (user_id) DO NOTHING;

  UPDATE users u
     SET role = 'Ministry Member', ministry = n.new_ministry, sub_role = n.new_sub_role, status = 'Verified'
    FROM dd_new n
   WHERE u.id = n.id;
  GET DIAGNOSTICS made_roles = ROW_COUNT;

  -- Dancers saved under the old ministry name "Dancers" are not in the
  -- Praise & Worship pickers. User Management saves them as Praise And
  -- Worship dancers; do that now.
  INSERT INTO demo_data_roles (batch, user_id, old_role, old_ministry, old_sub_role, old_status,
                               new_role, new_ministry, new_sub_role, new_status)
  SELECT tag, u.id, u.role, u.ministry, u.sub_role, u.status, u.role, 'Praise And Worship', u.sub_role, u.status
    FROM users u
   WHERE u.is_active IS NOT FALSE AND u.ministry = 'Dancers' AND u.sub_role ILIKE '%Dancer%'
     AND 'Ministry Member' = ANY (ARRAY[u.role] || coalesce(u.additional_roles, '{}'))
  ON CONFLICT (user_id) DO NOTHING;
  UPDATE users u SET ministry = 'Praise And Worship'
    FROM demo_data_roles r
   WHERE r.user_id = u.id AND r.batch = tag AND u.ministry = 'Dancers' AND r.new_ministry = 'Praise And Worship';
  GET DIAGNOSTICS k = ROW_COUNT;
  made_roles := made_roles + k;

  -- ==========================================================
  -- Who: everyone who comes to church, one account per name.
  -- ==========================================================
  CREATE TEMP TABLE dd_people ON COMMIT DROP AS
  WITH accts AS (
    SELECT u.id, trim(coalesce(u.firstname, '') || ' ' || coalesce(u.lastname, '')) AS name,
           u.created_at, u.ministry, u.sub_role, u.status, u.profile_picture,
           CASE WHEN 'Pastor' = ANY (ARRAY[u.role] || coalesce(u.additional_roles, '{}')) THEN 'pastor'
                WHEN 'Ministry Member' = ANY (ARRAY[u.role] || coalesce(u.additional_roles, '{}')) THEN 'ministry'
                WHEN 'Church Member' = ANY (ARRAY[u.role] || coalesce(u.additional_roles, '{}')) THEN 'member' END AS kind
      FROM users u
     WHERE u.is_active IS NOT FALSE
       AND coalesce(u.email, '') NOT ILIKE '%@example.com'
       AND trim(coalesce(u.firstname, '') || ' ' || coalesce(u.lastname, '')) !~* '(church|joyful sound|jsci|sanctuary|\mtest\M|\mdemo\M|\madmin\M)')
  SELECT ac.*,
         row_number() OVER (PARTITION BY lower(ac.name)
                            ORDER BY CASE ac.kind WHEN 'pastor' THEN 0 WHEN 'ministry' THEN 1 ELSE 2 END, ac.created_at DESC) AS dup,
         row_number() OVER (PARTITION BY ac.kind ORDER BY md5(ac.id::text || tag)) AS rk,
         'faithful'::text AS profile
    FROM accts ac
   WHERE ac.kind IS NOT NULL AND ac.name <> '';
  -- One account per person: the newest of a pastor's accounts, and so on.
  DELETE FROM dd_people WHERE dup > 1;
  UPDATE dd_people SET profile = CASE
      WHEN kind = 'ministry' AND rk IN (1, 2) THEN 'drifting'
      WHEN kind = 'ministry' AND rk = 3 THEN 'slipping'
      WHEN kind = 'ministry' AND rk = 4 THEN 'occasional'
      WHEN kind = 'member' AND rk = 1 THEN 'occasional'
      ELSE 'faithful' END;

  -- Who marks the hand-made check-ins: the Admin.
  SELECT u.id INTO marker FROM users u
   WHERE u.role = 'Admin' AND u.is_active IS NOT FALSE AND coalesce(u.email, '') NOT ILIKE '%@example.com'
   ORDER BY u.created_at LIMIT 1;
  -- Who plots the lineups: a Schedule Plotter, or a pastor.
  SELECT name INTO plotter FROM dd_people WHERE sub_role ILIKE '%Schedule Plotter%' ORDER BY created_at LIMIT 1;
  -- Who sets the meetings: Dr. Weldon Pior, or another pastor.
  SELECT u.id, trim(u.firstname || ' ' || u.lastname) INTO host, host_name FROM users u
   WHERE lower(u.email) = 'pstr@weldonpior.com';
  IF host IS NULL THEN
    SELECT id, name INTO host, host_name FROM dd_people WHERE kind = 'pastor' ORDER BY created_at LIMIT 1;
  END IF;
  plotter := coalesce(plotter, host_name, 'Praise and Worship');

  -- ==========================================================
  -- 2. The lineups, and what the team does around them.
  -- ==========================================================
  -- Who can be put on a lineup: as the Monthly Planner lists them, and only
  -- a name that matches exactly one account.
  CREATE TEMP TABLE dd_team ON COMMIT DROP AS
  SELECT p.id, p.name, p.profile_picture,
         ',' || regexp_replace(coalesce(p.sub_role, ''), '\s*,\s*', ',', 'g') || ',' AS toks,
         md5(p.id::text || tag) AS ord
    FROM dd_people p
   WHERE p.status = 'Verified'
     AND (p.ministry = 'Praise And Worship' OR (p.ministry = 'Dancers' AND p.sub_role ILIKE '%Dancer%'))
     AND (SELECT count(*) FROM users v
           WHERE v.is_active IS NOT FALSE
             AND lower(trim(coalesce(v.firstname, '') || ' ' || coalesce(v.lastname, ''))) = lower(p.name)) = 1;

  SELECT array_agg(name ORDER BY ord) INTO leaders FROM dd_team WHERE toks ILIKE '%,Song Leaders,%';
  SELECT array_agg(name ORDER BY ord) INTO singers FROM dd_team WHERE toks ILIKE '%,Backup Singer,%';
  SELECT array_agg(name ORDER BY ord) INTO dancers FROM dd_team WHERE toks ILIKE '%Dancer%';
  IF leaders IS NULL THEN leaders := singers; END IF;

  SELECT array_agg(s::date ORDER BY s) INTO steps
    FROM generate_series(first_day, today - 1, interval '1 day') s
   WHERE extract(dow FROM s) = 0;
  n_sundays := coalesce(array_length(steps, 1), 0);

  CREATE TEMP TABLE dd_lineup (day date PRIMARY KEY, idx int, backups text[], names text[]) ON COMMIT DROP;

  FOR i IN 1 .. n_sundays LOOP
    d := steps[i];
    CONTINUE WHEN leaders IS NULL;
    CONTINUE WHEN EXISTS (SELECT 1 FROM schedules s WHERE s.schedule_date = d);

    lead := leaders[(i - 1) % array_length(leaders, 1) + 1];
    used := ARRAY[lead];

    -- Three backup singers, in turn.
    backups := '{}';
    k := 0;
    WHILE coalesce(array_length(backups, 1), 0) < 3 AND k < coalesce(array_length(singers, 1), 0) LOOP
      pick := singers[((i - 1) * 3 + k) % array_length(singers, 1) + 1];
      IF NOT pick = ANY (used) THEN
        backups := backups || pick;
        used := used || pick;
      END IF;
      k := k + 1;
    END LOOP;

    -- One player per instrument, in turn. One person, one part.
    band := '{}'::jsonb;
    FOREACH tok IN ARRAY instruments LOOP
      SELECT array_agg(name ORDER BY ord) INTO players FROM dd_team WHERE toks ILIKE '%,' || tok || ',%';
      IF players IS NOT NULL THEN
        FOR k IN 0 .. array_length(players, 1) - 1 LOOP
          pick := players[(i - 1 + k) % array_length(players, 1) + 1];
          IF NOT pick = ANY (used) THEN
            band := band || jsonb_build_object(tok, jsonb_build_array(pick));
            used := used || pick;
            EXIT;
          END IF;
        END LOOP;
      END IF;
    END LOOP;

    -- Up to three dancers, in turn.
    dance := '{}';
    IF dancers IS NOT NULL THEN
      FOR k IN 0 .. array_length(dancers, 1) - 1 LOOP
        EXIT WHEN coalesce(array_length(dance, 1), 0) >= 3;
        pick := dancers[((i - 1) * 3 + k) % array_length(dancers, 1) + 1];
        IF NOT pick = ANY (used) THEN
          dance := dance || pick;
          used := used || pick;
        END IF;
      END LOOP;
    END IF;

    -- Every fourth Sunday a backup singer asked for a substitute and
    -- somebody took it: the lineup shows the one who sang.
    req := NULL;
    subst := NULL;
    IF i % 4 = 2 AND coalesce(array_length(backups, 1), 0) = 3 THEN
      FOR k IN 0 .. coalesce(array_length(singers, 1), 0) - 1 LOOP
        pick := singers[(i * 5 + k) % array_length(singers, 1) + 1];
        IF NOT pick = ANY (used) THEN subst := pick; EXIT; END IF;
      END LOOP;
      IF subst IS NOT NULL THEN
        req := backups[3];
        backups[3] := subst;
        used := array_remove(used, req) || subst;
      END IF;
    END IF;

    SELECT jsonb_agg(jsonb_build_object('title', slow_titles[((i - 1) * 2 + g) % array_length(slow_titles, 1) + 1], 'link', '', 'instructions', '') ORDER BY g)
      INTO slow FROM generate_series(0, 1) g;
    SELECT jsonb_agg(jsonb_build_object('title', fast_titles[((i - 1) * 3 + g) % array_length(fast_titles, 1) + 1], 'link', '', 'instructions', '') ORDER BY g)
      INTO fast FROM generate_series(0, 2) g;

    -- Plotted near the end of the month before.
    plotted_at := ((date_trunc('month', d) - interval '4 days')::date + time '20:00') AT TIME ZONE 'Asia/Manila';
    INSERT INTO schedules (song_leader, backup_singers, schedule_date, practice_date, practice_time,
                           slow_songs, fast_songs, submitted_by, status, musicians, dancers, created_at, updated_at)
    VALUES (lead, to_jsonb(backups), d, d - 1, '15:00', slow, fast, plotter, 'Active', band, dance, plotted_at, plotted_at)
    RETURNING id, schedule_id INTO sched_id, sched_code;
    INSERT INTO demo_data_rows (batch, tbl, row_id) VALUES (tag, 'schedules', sched_id);
    INSERT INTO dd_lineup VALUES (d, i, backups, used);
    made_lineups := made_lineups + 1;

    -- The substitute request, accepted.
    IF req IS NOT NULL THEN
      rid := NULL;
      INSERT INTO lineup_substitutes (requester_id, requester_name, requester_profile_picture, schedule_id, schedule_date, reason, status,
                                      substitute_id, substitute_name, substitute_profile_picture, reviewed_by,
                                      thank_you_sent, thank_you_message, role_type, created_at, updated_at)
      SELECT r.id, r.name, r.profile_picture, coalesce(sched_code, sched_id::text), d, sub_reasons[(i % array_length(sub_reasons, 1)) + 1], 'Accepted',
             s.id, s.name, s.profile_picture, plotter,
             true, 'Thank you for covering for me!', 'Backup Singer',
             (d - 6 + time '20:15') AT TIME ZONE 'Asia/Manila', (d - 5 + time '09:40') AT TIME ZONE 'Asia/Manila'
        FROM dd_team r, dd_team s
       WHERE r.name = req AND s.name = subst
      ON CONFLICT DO NOTHING
      RETURNING id INTO rid;
      IF rid IS NOT NULL THEN
        INSERT INTO demo_data_rows (batch, tbl, row_id) VALUES (tag, 'lineup_substitutes', rid);
        made_subs := made_subs + 1;
      END IF;
    END IF;

    -- Every third Sunday somebody on the team sends an excuse: approved,
    -- except one the plotter turned down (that person came).
    IF i % 3 = 1 THEN
      who := CASE WHEN i % 2 = 1 OR coalesce(array_length(dance, 1), 0) = 0 THEN backups[1] ELSE dance[1] END;
      verdict := CASE WHEN i % 9 = 7 THEN 'Rejected' ELSE 'Approved' END;
      IF who IS NOT NULL THEN
        rid := NULL;
        INSERT INTO lineup_excuses (user_id, user_name, excuse_date, reason, status, role_type, admin_note, reviewed_by,
                                    profile_picture, created_at, updated_at)
        SELECT t.id, t.name, d, excuse_reasons[(i % array_length(excuse_reasons, 1)) + 1], verdict,
               CASE WHEN who = ANY (dance) THEN 'Dancer' ELSE 'Backup Singer' END,
               CASE WHEN verdict = 'Rejected' THEN 'We are short on singers this Sunday. Please come if you can.' END,
               plotter, t.profile_picture,
               (d - 3 + time '19:30') AT TIME ZONE 'Asia/Manila', (d - 2 + time '08:10') AT TIME ZONE 'Asia/Manila'
          FROM dd_team t
         WHERE t.name = who
        ON CONFLICT DO NOTHING
        RETURNING id INTO rid;
        IF rid IS NOT NULL THEN
          INSERT INTO demo_data_rows (batch, tbl, row_id) VALUES (tag, 'lineup_excuses', rid);
          made_excuses := made_excuses + 1;
        END IF;
      END IF;
    END IF;
  END LOOP;

  -- Date swaps between two Sundays in a row, both made here. Two approved
  -- (the lineups already show the trade), one the partner declined.
  FOR cur IN SELECT l.*, row_number() OVER (ORDER BY l.day) AS nth FROM dd_lineup l ORDER BY l.day LOOP
    CONTINUE WHEN cur.nth NOT IN (5, 9, 12);
    SELECT * INTO prev FROM dd_lineup WHERE day = cur.day - 7;
    CONTINUE WHEN prev.day IS NULL;
    -- x sings on the earlier Sunday only, y on the later one only.
    SELECT n INTO req FROM unnest(prev.backups) n WHERE NOT n = ANY (cur.names) LIMIT 1;    -- x
    SELECT n INTO subst FROM unnest(cur.backups) n WHERE NOT n = ANY (prev.names) LIMIT 1;  -- y
    CONTINUE WHEN req IS NULL OR subst IS NULL;
    rid := NULL;
    IF cur.nth = 9 THEN
      -- x asked y to trade; y could not. Nothing changed.
      INSERT INTO lineup_swaps (requester_id, requester_name, requester_date, partner_id, partner_name, partner_date,
                                part, role_type, reason, status, partner_note, responded_at, created_at, updated_at)
      SELECT x.id, x.name, prev.day, y.id, y.name, cur.day, 'Backup Singer', 'Backup Singer',
             swap_reasons[2], 'Declined', 'Sorry, I can''t that day.',
             (prev.day - 8 + time '12:20') AT TIME ZONE 'Asia/Manila',
             (prev.day - 9 + time '21:05') AT TIME ZONE 'Asia/Manila', (prev.day - 8 + time '12:20') AT TIME ZONE 'Asia/Manila'
        FROM dd_team x, dd_team y WHERE x.name = req AND y.name = subst
      RETURNING id INTO rid;
    ELSE
      -- y was down for the earlier Sunday and x for the later one; they
      -- traded, so now x sings first and y second.
      INSERT INTO lineup_swaps (requester_id, requester_name, requester_date, partner_id, partner_name, partner_date,
                                part, role_type, reason, status, partner_note, reviewed_by, responded_at, reviewed_at, created_at, updated_at)
      SELECT y.id, y.name, prev.day, x.id, x.name, cur.day, 'Backup Singer', 'Backup Singer',
             swap_reasons[CASE WHEN cur.nth = 5 THEN 1 ELSE 3 END], 'Approved', 'Sure, no problem!', plotter,
             (prev.day - 8 + time '12:20') AT TIME ZONE 'Asia/Manila', (prev.day - 7 + time '18:45') AT TIME ZONE 'Asia/Manila',
             (prev.day - 9 + time '21:05') AT TIME ZONE 'Asia/Manila', (prev.day - 7 + time '18:45') AT TIME ZONE 'Asia/Manila'
        FROM dd_team x, dd_team y WHERE x.name = req AND y.name = subst
      RETURNING id INTO rid;
    END IF;
    IF rid IS NOT NULL THEN
      INSERT INTO demo_data_rows (batch, tbl, row_id) VALUES (tag, 'lineup_swaps', rid);
      made_swaps := made_swaps + 1;
    END IF;
  END LOOP;

  -- ==========================================================
  -- 3. Attendance.
  -- ==========================================================
  -- Every lineup in the period (made here or before): who serves, and on
  -- which practice day.
  CREATE TEMP TABLE dd_duty ON COMMIT DROP AS
  SELECT s.schedule_date AS day, s.practice_date, lower(trim(x.n)) AS key
    FROM schedules s
    CROSS JOIN LATERAL (
      SELECT s.song_leader AS n
      UNION ALL
      SELECT CASE WHEN jsonb_typeof(e) = 'string' THEN e #>> '{}' ELSE e ->> 'name' END
        FROM jsonb_array_elements(CASE WHEN jsonb_typeof(s.backup_singers) = 'array' THEN s.backup_singers ELSE '[]'::jsonb END) e
      UNION ALL
      SELECT m.n FROM jsonb_each(CASE WHEN jsonb_typeof(s.musicians) = 'object' THEN s.musicians ELSE '{}'::jsonb END) kv,
             LATERAL jsonb_array_elements_text(CASE WHEN jsonb_typeof(kv.value) = 'array' THEN kv.value ELSE '[]'::jsonb END) m(n)
      UNION ALL
      SELECT unnest(coalesce(s.dancers, '{}'))
    ) x
   WHERE s.schedule_date >= first_day AND s.schedule_date < today
     AND coalesce(s.status, 'Active') = 'Active'
     AND coalesce(trim(x.n), '') <> '';

  -- Approved excuses: Excused that Sunday, and no practice the day before.
  CREATE TEMP TABLE dd_excused ON COMMIT DROP AS
  SELECT DISTINCT e.user_id, e.excuse_date AS day FROM lineup_excuses e
   WHERE e.status = 'Approved' AND e.excuse_date >= first_day AND e.excuse_date < today;

  CREATE TEMP TABLE dd_marks ON COMMIT DROP AS
  WITH base AS (
    SELECT p.id AS user_id, p.kind, p.profile, s::date AS day, extract(dow FROM s)::int AS dow,
           abs(hashtext(p.id::text || s::date::text)) % 100 AS roll,
           abs(hashtext(s::date::text || p.id::text || 'arrive')) % 100 AS roll2,
           EXISTS (SELECT 1 FROM dd_duty t WHERE t.day = s::date AND t.key = lower(p.name)) AS serving,
           EXISTS (SELECT 1 FROM dd_duty t WHERE t.practice_date = s::date AND t.key = lower(p.name)) AS practising,
           EXISTS (SELECT 1 FROM dd_excused x WHERE x.user_id = p.id AND x.day IN (s::date, s::date + 1)) AS excused
      FROM dd_people p
     CROSS JOIN generate_series(first_day, today - 1, interval '1 day') s
     WHERE extract(dow FROM s) IN (0, 5, 6)),
  came AS (
    SELECT bs.*,
      CASE
        -- Sunday Service
        WHEN dow = 0 THEN
          CASE profile
            WHEN 'faithful' THEN roll < CASE WHEN serving THEN 98 WHEN kind = 'pastor' THEN 96 WHEN kind = 'ministry' THEN 91 ELSE 86 END
            WHEN 'occasional' THEN roll < CASE WHEN serving THEN 75 ELSE 50 END
            WHEN 'drifting' THEN day <= drift_after AND roll < 90
            WHEN 'slipping' THEN CASE WHEN day <= slip_after THEN roll < 92 ELSE roll < 40 END
          END
        -- Bible Study
        WHEN dow = 5 THEN
          CASE profile
            WHEN 'faithful' THEN roll < CASE kind WHEN 'pastor' THEN 85 WHEN 'ministry' THEN 45 ELSE 40 END
            WHEN 'occasional' THEN roll < 20
            WHEN 'drifting' THEN day <= drift_after AND roll < 40
            WHEN 'slipping' THEN roll < CASE WHEN day <= slip_after THEN 45 ELSE 10 END
          END
        -- Practice, for that Sunday's team
        ELSE
          practising AND CASE profile
            WHEN 'faithful' THEN roll < 90
            WHEN 'occasional' THEN roll < 65
            WHEN 'drifting' THEN day <= drift_after AND roll < 85
            WHEN 'slipping' THEN roll < 70
          END
      END AS here
      FROM base bs),
  marked AS (
    SELECT c.*,
      CASE dow WHEN 0 THEN 'Sunday Service' WHEN 5 THEN 'Bible Study' ELSE 'Practice' END AS session,
      CASE
        WHEN dow = 0 AND excused THEN 'Excused'
        WHEN dow = 6 AND excused THEN NULL
        WHEN here THEN 'Here'
        WHEN (dow = 0 AND serving) OR (dow = 6 AND practising) THEN 'Absent'
      END AS mark,
      -- Minutes after midnight they arrived; on time up to 5 minutes after
      -- the start (the serving team's start is its 7:30 call time).
      CASE
        WHEN dow = 0 AND serving THEN CASE WHEN roll2 < 92 THEN 420 + roll2 % 33 ELSE 456 + roll2 % 15 END
        WHEN dow = 0 THEN CASE WHEN roll2 < 88 THEN 505 + roll2 % 38 ELSE 546 + roll2 % 12 END
        WHEN dow = 5 THEN CASE WHEN roll2 < 85 THEN 1120 + roll2 % 24 ELSE 1146 + roll2 % 20 END
        ELSE CASE WHEN roll2 < 85 THEN 880 + roll2 % 24 ELSE 906 + roll2 % 25 END
      END AS arrive,
      CASE
        WHEN dow = 0 AND serving THEN 455
        WHEN dow = 0 THEN 545
        WHEN dow = 5 THEN 1145
        ELSE 905
      END AS late_after
      FROM came c)
  SELECT m.user_id, m.day, m.session,
         CASE WHEN m.mark = 'Here' THEN CASE WHEN m.arrive > m.late_after THEN 'Late' ELSE 'Present' END ELSE m.mark END AS status,
         CASE WHEN m.mark = 'Here' THEN (m.day + make_interval(mins => m.arrive)) AT TIME ZONE 'Asia/Manila' END AS checked_in_at,
         CASE WHEN m.mark = 'Here' AND m.kind <> 'member' AND m.day >= gps_from AND m.roll2 % 10 < 6 THEN 'gps' ELSE 'manual' END AS source
    FROM marked m
   WHERE m.mark IS NOT NULL;

  WITH ins AS (
    INSERT INTO attendance (user_id, event_date, status, marked_by, created_at, updated_at,
                            session_type, checked_in_at, latitude, longitude, distance_m, source)
    SELECT mk.user_id, mk.day, mk.status,
           CASE WHEN mk.source = 'manual' THEN marker END,
           coalesce(mk.checked_in_at, (mk.day + time '12:30') AT TIME ZONE 'Asia/Manila'),
           coalesce(mk.checked_in_at, (mk.day + time '12:30') AT TIME ZONE 'Asia/Manila'),
           mk.session, mk.checked_in_at,
           CASE WHEN mk.source = 'gps' THEN church_lat + ((abs(hashtext(mk.user_id::text || mk.day::text || 'lat')) % 61) - 30) / 200000.0 END,
           CASE WHEN mk.source = 'gps' THEN church_lng + ((abs(hashtext(mk.user_id::text || mk.day::text || 'lng')) % 61) - 30) / 200000.0 END,
           CASE WHEN mk.source = 'gps' THEN 4 + abs(hashtext(mk.user_id::text || mk.day::text || 'm')) % 38 END,
           mk.source
      FROM dd_marks mk
     WHERE NOT EXISTS (SELECT 1 FROM attendance x WHERE x.user_id = mk.user_id AND x.event_date = mk.day)
    RETURNING id)
  INSERT INTO demo_data_rows (batch, tbl, row_id) SELECT tag, 'attendance', id FROM ins;
  GET DIAGNOSTICS made_marks = ROW_COUNT;

  -- ==========================================================
  -- 4. Ministry meetings, with RSVPs.
  -- ==========================================================
  CREATE TEMP TABLE dd_meet (id uuid, ministry text, meeting_date timestamptz) ON COMMIT DROP;
  WITH months AS (
    SELECT m::date AS month, row_number() OVER (ORDER BY m) AS nth
      FROM generate_series(first_day, date_trunc('month', today - interval '1 month'), interval '1 month') m),
  planned AS (
    -- Praise & Worship: the first Thursday of the month, 7:00 PM.
    SELECT 'Praise And Worship' AS ministry, mo.month,
           'Worship Team Meeting: ' || to_char(mo.month, 'FMMonth') AS title,
           'Lineups and songs for ' || to_char(mo.month, 'FMMonth') || ', the practice schedule, and prayer for the team.' AS description,
           ((mo.month + ((4 - extract(dow FROM mo.month)::int + 7) % 7)) + time '19:00') AT TIME ZONE 'Asia/Manila' AS starts,
           'Church sanctuary' AS location
      FROM months mo
    UNION ALL
    -- Media: every other month, the second Saturday, 1:00 PM.
    SELECT 'Media', mo.month,
           'Media Team Huddle: ' || to_char(mo.month, 'FMMonth'),
           'Slides, cameras and the live stream for ' || to_char(mo.month, 'FMMonth') || '''s services.',
           ((mo.month + ((6 - extract(dow FROM mo.month)::int + 7) % 7) + 7) + time '13:00') AT TIME ZONE 'Asia/Manila',
           'Media booth'
      FROM months mo WHERE mo.nth % 2 = 1),
  ins AS (
    INSERT INTO ministry_meetings (id, title, description, ministry, meeting_date, location, created_by, created_by_name, status, created_at, updated_at)
    SELECT md5(tag || p.ministry || p.month::text)::uuid, p.title, p.description, p.ministry, p.starts, p.location,
           host, host_name, 'Completed', p.starts - interval '9 days', p.starts + interval '2 hours'
      FROM planned p
     WHERE p.starts < now()
    ON CONFLICT (id) DO NOTHING
    RETURNING id, ministry, meeting_date)
  INSERT INTO dd_meet SELECT id, ministry, meeting_date FROM ins;
  INSERT INTO demo_data_rows (batch, tbl, row_id) SELECT tag, 'ministry_meetings', id FROM dd_meet;
  SELECT count(*) INTO made_meetings FROM dd_meet;

  WITH ins AS (
    INSERT INTO meeting_rsvps (meeting_id, user_id, status, created_at)
    SELECT mt.id, p.id,
           CASE WHEN r.roll < 76 THEN 'Going' WHEN r.roll < 86 THEN 'Maybe' ELSE 'Not Going' END,
           mt.meeting_date - make_interval(hours => 20 + r.roll * 2)
      FROM dd_meet mt
      JOIN dd_people p ON p.kind = 'ministry' AND p.ministry ILIKE '%' || mt.ministry || '%'
      CROSS JOIN LATERAL (SELECT abs(hashtext(p.id::text || mt.id::text)) % 100 AS roll) r
     WHERE r.roll < 93                                   -- a few never answer
       AND NOT (p.profile = 'drifting' AND mt.meeting_date > drift_after)
    ON CONFLICT (meeting_id, user_id) DO NOTHING
    RETURNING id)
  INSERT INTO demo_data_rows (batch, tbl, row_id) SELECT tag, 'meeting_rsvps', id FROM ins;
  GET DIAGNOSTICS made_rsvps = ROW_COUNT;

  -- ==========================================================
  -- 5. Giving: tithes, offerings and donation drives.
  -- ==========================================================
  IF to_regclass('public.giving_gifts') IS NULL OR to_regclass('public.giving_campaigns') IS NULL THEN
    RAISE NOTICE 'Giving skipped: run migrations/giving.sql first.';
  ELSIF EXISTS (SELECT 1 FROM demo_data_rows WHERE batch = tag AND tbl = 'giving_gifts') THEN
    RAISE NOTICE 'Giving skipped: the demo gifts are already there.';
  ELSE
    -- The treasurer who records cash and confirms transfers: the Admin.
    SELECT trim(u.firstname || ' ' || u.lastname) INTO treasurer FROM users u WHERE u.id = marker;
    treasurer := coalesce(treasurer, 'Church Treasurer');

    -- How people give: the church's own payment methods (Mode of Payment).
    SELECT array_agg(pm.id ORDER BY pm.sort_order NULLS LAST, pm.name), array_agg(pm.name ORDER BY pm.sort_order NULLS LAST, pm.name),
           array_agg(pm.category ORDER BY pm.sort_order NULLS LAST, pm.name)
      INTO m_ids, m_names, m_cats
      FROM payment_methods pm WHERE pm.is_active IS NOT FALSE AND pm.category <> 'cash';
    SELECT pm.id, pm.name INTO cash_id, cash_name
      FROM payment_methods pm WHERE pm.is_active IS NOT FALSE AND pm.category = 'cash'
     ORDER BY pm.sort_order NULLS LAST, pm.name LIMIT 1;
    IF m_names IS NULL THEN
      m_ids := ARRAY[NULL::uuid];
      m_names := ARRAY['GCash'];
      m_cats := ARRAY['online'];
    END IF;
    cash_name := coalesce(cash_name, 'Cash');

    -- Four donation drives. NOT published: they show in Dashboard > Giving
    -- and the reports, but not on the website, so nobody sends real money
    -- to a drive that is not real. Publish one in Giving to show it.
    CREATE TEMP TABLE dd_drive (id uuid, title text, opened date, ends date) ON COMMIT DROP;
    WITH drives(n, slug, title, summary, story, goal, opened, ends) AS (VALUES
      (1, 'youth-camp-scholarships-2026', 'Youth Camp Scholarships',
       'Help a young person join Youth Camp: ₱1,500 covers one camper''s food, transport and lodging.',
       'Every year some of our youth cannot join camp because their family cannot afford it. Your gift sends one of them to three days of worship, the Word and friendship.',
       60000::numeric, first_day, first_day + 59),
      (2, 'sound-system-2026', 'New Sound System for the Sanctuary',
       'New speakers, a mixer and microphones, so everyone can hear the Word and worship clearly.',
       'Our speakers are more than ten years old, and on full Sundays the back rows cannot hear. A new sound system, mixer and wireless microphones will serve every service, every event and our live stream for years to come.',
       250000::numeric, first_day + 9, (date_trunc('month', today) + interval '1 month - 1 day')::date),
      (3, 'typhoon-relief-2026', 'Typhoon Relief for Our Families',
       'Food packs, drinking water and roofing for church families whose homes the typhoon damaged.',
       'The typhoon left several of our church families without a roof and without food for the week. Every peso goes to food packs, water and roofing materials, given out by our ushers and youth.',
       100000::numeric, first_day + 52, first_day + 91),
      (4, 'christmas-outreach-2026', 'Christmas Outreach 2026',
       'Food packs for 200 families and gifts for their children, given out on December 12.',
       'This Christmas we want to bring joy to 200 families in our community: a food pack for every home, a gift for every child, and a short program and prayer together.',
       150000::numeric, first_day + 75, first_day + 133)),
    ins AS (
      INSERT INTO giving_campaigns (id, slug, title, summary, story, goal_amount, ends_on, is_published, is_featured,
                                    created_by, created_by_name, created_at, updated_at, images)
      SELECT md5(tag || '-drive-' || dv.n)::uuid, dv.slug, dv.title, dv.summary, dv.story, dv.goal, dv.ends, false, false,
             marker, treasurer, (dv.opened + time '09:00') AT TIME ZONE 'Asia/Manila', (dv.opened + time '09:00') AT TIME ZONE 'Asia/Manila', '{}'
        FROM drives dv
       WHERE dv.opened < today
      ON CONFLICT DO NOTHING
      RETURNING id, title, (created_at AT TIME ZONE 'Asia/Manila')::date AS opened, ends_on)
    INSERT INTO dd_drive SELECT id, title, opened, ends_on FROM ins;
    INSERT INTO demo_data_rows (batch, tbl, row_id) SELECT tag, 'giving_campaigns', id FROM dd_drive;
    SELECT count(*) INTO made_drives FROM dd_drive;

    CREATE TEMP TABLE dd_gift (fund text, user_id uuid, donor_name text, anon boolean, amount numeric,
                               campaign_id uuid, campaign_title text, given_at timestamptz, cash boolean, message text) ON COMMIT DROP;

    -- Tithes: most members, every month, on payday (the 15th and/or the
    -- end of the month). Each keeps their own amount; some give it in cash
    -- at church instead (moved to the Sunday after, below).
    INSERT INTO dd_gift
    SELECT 'Tithes', p.id, p.name, false,
           CASE WHEN hw.twice THEN tithe_amounts[hw.tier] / 2 ELSE tithe_amounts[hw.tier] END,
           NULL, NULL,
           (mo::date + CASE WHEN pt.n = 1 THEN 14 ELSE 27 END + abs(hashtext(p.id::text || mo::text || pt.n)) % 3
              + make_interval(mins => 420 + abs(hashtext(mo::text || p.id::text || pt.n)) % 900)) AT TIME ZONE 'Asia/Manila',
           hw.cash, NULL
      FROM dd_people p
      CROSS JOIN generate_series(first_day, today - 1, interval '1 month') mo
      CROSS JOIN (VALUES (1), (2)) pt(n)
      CROSS JOIN LATERAL (SELECT abs(hashtext(p.id::text || 'tithe-amount')) % array_length(tithe_amounts, 1) + 1 AS tier,
                                 abs(hashtext(p.id::text || 'twice')) % 2 = 0 AS twice,
                                 abs(hashtext(p.id::text || 'month-end')) % 2 = 0 AS month_end,
                                 abs(hashtext(p.id::text || 'cash')) % 10 < 3 AS cash) hw
     WHERE abs(hashtext(p.id::text || 'tither')) % 100 < CASE p.kind WHEN 'pastor' THEN 100 WHEN 'ministry' THEN 72 ELSE 65 END
       AND (hw.twice OR pt.n = CASE WHEN hw.month_end THEN 2 ELSE 1 END);

    -- Offerings in the envelope at a Sunday service they came to.
    INSERT INTO dd_gift
    SELECT 'Offering', p.id, p.name, false,
           offering_amounts[abs(hashtext(p.id::text || a.event_date::text || 'offering')) % array_length(offering_amounts, 1) + 1],
           NULL, NULL,
           (a.event_date + time '11:10' + make_interval(mins => abs(hashtext(a.event_date::text || p.id::text)) % 40)) AT TIME ZONE 'Asia/Manila',
           true, NULL
      FROM attendance a JOIN dd_people p ON p.id = a.user_id
     WHERE a.event_date >= first_day AND a.event_date < today AND extract(dow FROM a.event_date) = 0
       AND a.status IN ('Present', 'Late')
       AND abs(hashtext(p.id::text || a.event_date::text || 'gives')) % 100 < 30;

    -- The loose offering from the plate, counted after each Sunday service.
    INSERT INTO dd_gift
    SELECT 'Offering', NULL, 'Loose offering', true,
           2000 + abs(hashtext(s::date::text || 'loose')) % 46 * 100,
           NULL, NULL, (s::date + time '11:45') AT TIME ZONE 'Asia/Manila', true,
           'Loose offering, Sunday service ' || to_char(s, 'Mon DD')
      FROM generate_series(first_day, today - 1, interval '1 day') s
     WHERE extract(dow FROM s) = 0;

    -- Offerings sent online now and then.
    INSERT INTO dd_gift
    SELECT 'Offering', p.id, p.name, false,
           online_offerings[abs(hashtext(p.id::text || mo::text || 'online')) % array_length(online_offerings, 1) + 1],
           NULL, NULL,
           (mo::date + abs(hashtext(mo::text || p.id::text || 'day')) % 28
              + make_interval(mins => 480 + abs(hashtext(p.id::text || mo::text || 'time')) % 840)) AT TIME ZONE 'Asia/Manila',
           false, NULL
      FROM dd_people p
      CROSS JOIN generate_series(first_day, today - 1, interval '1 month') mo
     WHERE abs(hashtext(p.id::text || mo::text || 'online-offering')) % 100 < 18;

    -- Donations to the drives while they were open: about half the church
    -- gives, some twice, a few anonymously; and some friends of the church
    -- without an account.
    INSERT INTO dd_gift
    SELECT 'Donation', p.id, p.name, abs(hashtext(p.id::text || dr.id::text || 'anon')) % 10 = 0,
           donation_amounts[abs(hashtext(p.id::text || dr.id::text || 'amount' || g.n)) % array_length(donation_amounts, 1) + 1],
           dr.id, dr.title,
           (dr.opened + abs(hashtext(p.id::text || dr.id::text || g.n)) % greatest(least(dr.ends, today - 1) - dr.opened + 1, 1)
              + make_interval(mins => 420 + abs(hashtext(dr.id::text || p.id::text || g.n)) % 900)) AT TIME ZONE 'Asia/Manila',
           abs(hashtext(p.id::text || dr.id::text || 'cash' || g.n)) % 10 < 2,
           CASE WHEN abs(hashtext(p.id::text || dr.id::text || 'note')) % 4 = 0
                THEN donation_notes[abs(hashtext(dr.id::text || p.id::text || 'note')) % array_length(donation_notes, 1) + 1] END
      FROM dd_drive dr
      CROSS JOIN dd_people p
      CROSS JOIN generate_series(1, 2) g(n)
     WHERE abs(hashtext(p.id::text || dr.id::text || 'gives')) % 100 < 48
       AND (g.n = 1 OR abs(hashtext(p.id::text || dr.id::text || 'again')) % 100 < 20);

    INSERT INTO dd_gift
    SELECT 'Donation', NULL,
           outside_first[abs(hashtext(dr.id::text || g.n || 'first')) % array_length(outside_first, 1) + 1] || ' '
             || outside_last[abs(hashtext(dr.id::text || g.n || 'last')) % array_length(outside_last, 1) + 1],
           g.n % 4 = 0,
           donation_amounts[abs(hashtext(dr.id::text || g.n || 'amount')) % array_length(donation_amounts, 1) + 1],
           dr.id, dr.title,
           (dr.opened + abs(hashtext(dr.id::text || g.n || 'day')) % greatest(least(dr.ends, today - 1) - dr.opened + 1, 1)
              + make_interval(mins => 420 + abs(hashtext(g.n || dr.id::text || 'time')) % 900)) AT TIME ZONE 'Asia/Manila',
           false,
           CASE WHEN g.n % 3 = 0 THEN donation_notes[g.n % array_length(donation_notes, 1) + 1] END
      FROM dd_drive dr
      CROSS JOIN generate_series(1, 7) g(n);

    -- Cash is given at church: on the Sunday after (if that has come, and
    -- the drive was still open).
    UPDATE dd_gift gg
       SET given_at = (nx.sunday + time '11:20' + make_interval(mins => abs(hashtext(coalesce(gg.user_id::text, '') || nx.sunday::text)) % 30))
                      AT TIME ZONE 'Asia/Manila'
      FROM (SELECT g2.ctid AS row_ref,
                   (g2.given_at AT TIME ZONE 'Asia/Manila')::date
                     + (7 - extract(dow FROM g2.given_at AT TIME ZONE 'Asia/Manila')::int) % 7 AS sunday
              FROM dd_gift g2 WHERE g2.cash AND g2.fund IN ('Tithes', 'Donation')) nx
     WHERE gg.ctid = nx.row_ref
       AND nx.sunday < today
       AND (gg.campaign_id IS NULL OR nx.sunday <= (SELECT dr.ends FROM dd_drive dr WHERE dr.id = gg.campaign_id));
    -- When that Sunday has not come yet (or the drive had closed), they sent it online.
    UPDATE dd_gift SET cash = false
     WHERE cash AND fund IN ('Tithes', 'Donation') AND extract(dow FROM given_at AT TIME ZONE 'Asia/Manila') <> 0;
    -- Nothing for today or later.
    DELETE FROM dd_gift WHERE given_at >= (today::timestamp AT TIME ZONE 'Asia/Manila');

    -- Saved like the website saves them. Cash: recorded by the treasurer,
    -- confirmed at once. Online: confirmed a few hours later; the last two
    -- days' still wait for the treasurer (Pending); now and then one could
    -- not be found (Failed) or was sent twice and returned (Refunded).
    -- No email address is kept, so no receipt is ever emailed for them.
    WITH numbered AS (
      SELECT gg.*, row_number() OVER (ORDER BY gg.given_at, gg.donor_name, gg.amount) AS n,
             abs(hashtext(coalesce(gg.user_id::text, gg.donor_name, '') || gg.given_at::text || gg.fund)) % 1000 AS roll,
             abs(hashtext(coalesce(gg.user_id::text, gg.donor_name, '') || 'method')) % array_length(m_names, 1) + 1 AS mi
        FROM dd_gift gg),
    shaped AS (
      SELECT nb.*,
             CASE WHEN nb.cash THEN 'successful'
                  WHEN nb.given_at >= ((today - 2)::timestamp AT TIME ZONE 'Asia/Manila') THEN 'pending'
                  WHEN nb.roll % 41 = 7 THEN 'failed'
                  WHEN nb.fund = 'Donation' AND nb.roll % 29 = 11 THEN 'refunded'
                  ELSE 'successful' END AS status,
             ((nb.n * 7919 + 12345) % 1048576)::int AS code,   -- a different 4-letter tail for every gift
             md5(nb.n::text || coalesce(nb.user_id::text, nb.donor_name, '') || nb.given_at::text || clock_timestamp()::text) AS h1,
             md5(clock_timestamp()::text || nb.given_at::text || nb.n::text || random()::text) AS h2
        FROM numbered nb),
    ins AS (
      INSERT INTO giving_gifts (receipt_no, token, user_id, donor_name, donor_email, is_anonymous, amount, fund, campaign_id, campaign_title,
                                method_id, method_name, method_category, reference_no, message, status, status_note, source, given_at,
                                confirmed_at, confirmed_by, confirmed_by_name, refunded_at, recorded_by, recorded_by_name, created_at, updated_at)
      SELECT 'G-' || to_char(sh.given_at AT TIME ZONE 'Asia/Manila', 'YYMMDD') || '-'
               || substr(receipt_chars, (sh.code >> 15) % 32 + 1, 1) || substr(receipt_chars, (sh.code >> 10) % 32 + 1, 1)
               || substr(receipt_chars, (sh.code >> 5) % 32 + 1, 1) || substr(receipt_chars, sh.code % 32 + 1, 1),
             translate(rtrim(encode(decode(sh.h1 || sh.h2, 'hex'), 'base64'), '='), '+/', '-_'),
             sh.user_id, sh.donor_name, NULL, sh.anon, sh.amount, sh.fund, sh.campaign_id, sh.campaign_title,
             CASE WHEN sh.cash THEN cash_id ELSE m_ids[sh.mi] END,
             CASE WHEN sh.cash THEN cash_name ELSE m_names[sh.mi] END,
             CASE WHEN sh.cash THEN 'cash' ELSE m_cats[sh.mi] END,
             CASE WHEN sh.cash THEN NULL
                  WHEN m_cats[sh.mi] = 'bank' THEN translate(substr(sh.h1, 1, 12), 'abcdef', '135792')
                  ELSE upper(substr(sh.h2, 1, 12)) END,
             sh.message, sh.status,
             CASE sh.status WHEN 'failed' THEN 'We could not find this transfer in our account. Please send the receipt again.'
                            WHEN 'refunded' THEN 'Sent twice by mistake; the extra one was returned.' END,
             CASE WHEN sh.cash THEN 'admin' ELSE 'online' END,
             sh.given_at,
             CASE WHEN sh.status IN ('successful', 'refunded')
                  THEN CASE WHEN sh.cash THEN sh.given_at ELSE least(sh.given_at + make_interval(hours => 2 + sh.roll % 28), now()) END END,
             CASE WHEN sh.status IN ('successful', 'refunded') THEN marker END,
             CASE WHEN sh.status IN ('successful', 'refunded') THEN treasurer END,
             CASE WHEN sh.status = 'refunded' THEN least(sh.given_at + interval '3 days', now()) END,
             CASE WHEN sh.cash THEN marker END,
             CASE WHEN sh.cash THEN treasurer END,
             sh.given_at,
             CASE WHEN sh.status = 'refunded' THEN least(sh.given_at + interval '3 days', now())
                  WHEN sh.status = 'pending' THEN sh.given_at
                  ELSE least(sh.given_at + make_interval(hours => 2 + sh.roll % 28), now()) END
        FROM shaped sh
      ON CONFLICT DO NOTHING
      RETURNING id)
    INSERT INTO demo_data_rows (batch, tbl, row_id) SELECT tag, 'giving_gifts', id FROM ins;
    GET DIAGNOSTICS made_gifts = ROW_COUNT;
  END IF;

  RAISE NOTICE 'Demo data % (% to %): % roles given, % lineups, % excuses, % substitutes, % swaps, % attendance marks, % meetings, % RSVPs, % donation drives, % gifts.',
    tag, first_day, today - 1, made_roles, made_lineups, made_excuses, made_subs, made_swaps, made_marks, made_meetings, made_rsvps,
    made_drives, made_gifts;
END $$;

-- ============================================================
-- What it did (the SQL editor shows this table).
-- ============================================================
SELECT what, detail, count FROM (
  SELECT 1 AS ord, CASE WHEN r.old_role = 'Ministry Member' THEN 'Moved to Praise And Worship' ELSE 'New Ministry Member' END AS what,
         trim(u.firstname || ' ' || u.lastname) || ': ' || r.new_ministry || ' / ' || r.new_sub_role AS detail, NULL::bigint AS count
    FROM demo_data_roles r JOIN users u ON u.id = r.user_id
   WHERE r.batch = 'demo-2026-12'
  UNION ALL
  SELECT 2, 'Attendance, ' || to_char(a.event_date, 'YYYY-MM'), coalesce(a.session_type, '?') || ' - ' || a.status, count(*)
    FROM attendance a JOIN demo_data_rows d ON d.tbl = 'attendance' AND d.row_id = a.id AND d.batch = 'demo-2026-12'
   GROUP BY 2, 3
  UNION ALL
  SELECT 3, 'Giving, ' || to_char(g.given_at AT TIME ZONE 'Asia/Manila', 'YYYY-MM'),
         g.fund || ' - ' || g.status || ' - ₱' || to_char(sum(g.amount), 'FM999,999,990'), count(*)
    FROM giving_gifts g JOIN demo_data_rows d ON d.tbl = 'giving_gifts' AND d.row_id = g.id AND d.batch = 'demo-2026-12'
   GROUP BY 2, g.fund, g.status
  UNION ALL
  SELECT 4, 'Added', d.tbl, count(*) FROM demo_data_rows d WHERE d.batch = 'demo-2026-12' GROUP BY d.tbl
) t
ORDER BY ord, what, detail;
