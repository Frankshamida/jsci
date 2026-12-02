-- ============================================================
-- Attendance desk (Dashboard > Attendance, components/attendance).
-- Safe to run more than once.
--
-- 1. schedules.call_time: when the lineup's team is expected ("HH:MM", like
--    practice_time). The serving team is Late after it (plus the grace
--    minutes); a lineup without one is called 90 minutes before the service.
-- 2. The check-in columns the Ministry app 1.3 migration added, in case this
--    database never ran it: how a mark was made and when the person arrived.
-- 3. An index for reading one day's marks.
-- ============================================================

ALTER TABLE schedules ADD COLUMN IF NOT EXISTS call_time TEXT DEFAULT NULL;

ALTER TABLE attendance ADD COLUMN IF NOT EXISTS session_type TEXT;        -- 'Sunday Service' | 'Practice' | 'Bible Study' | ...
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS checked_in_at TIMESTAMPTZ;
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS source TEXT;              -- 'gps' | 'rfid' | 'qr' | 'manual'

CREATE INDEX IF NOT EXISTS idx_attendance_event_date ON attendance(event_date);

NOTIFY pgrst, 'reload schema';
