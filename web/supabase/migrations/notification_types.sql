-- Notification types the app uses but the original rule rejects.
-- migration_v2.sql only allowed 'info', 'success', 'warning', 'danger', so every insert of
--   'lineup'         (Song Leader assigned / lineup updated: api/schedules, api/praise-worship)
--   'substitute'     (substitute requests and answers: api/lineup/substitutes)
--   'praise-worship' (read by the Praise & Worship > Notifications tab: api/praise-worship)
-- failed silently, and the Praise & Worship Notifications tab always showed "No notifications yet".
-- Run once in the Supabase SQL editor. Safe to run again.

ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_type_check;

ALTER TABLE notifications ADD CONSTRAINT notifications_type_check
  CHECK (type IN ('info', 'success', 'warning', 'danger', 'lineup', 'substitute', 'praise-worship'));
