-- Data the mobile e2e run adds to the freshly seeded staffsync_e2e database (never the dev one), via run.sh.
SET app.bypass_rls = 'on';

-- Karim (site manager) gets an e-mail address, so his sign-in code goes to Mailpit too.
UPDATE users SET email = 'karim.mbarga@example.com' WHERE phone = '+2250511223344' AND email IS NULL;

-- Joseph's shift at Bonanjo Tower today runs from 30 minutes ago for 4 hours, whatever the time of the run, so the
-- check-in flow never depends on the wall clock (the seeded shifts are 08:00-17:00 Africa/Douala). Today's seeded
-- shift is moved if there is one (and a not-yet-used "absent" record for it dropped); otherwise one is added, a copy
-- of his next shift.
DO $$
DECLARE
  joseph uuid := (SELECT e.id FROM employees e JOIN users u ON u.id = e.user_id WHERE u.phone = '+237695681690');
  day_start timestamptz := date_trunc('day', now() AT TIME ZONE 'Africa/Douala') AT TIME ZONE 'Africa/Douala';
  st timestamptz := greatest(now() - interval '30 minutes', day_start + interval '1 minute');
  today_shift uuid;
BEGIN
  SELECT id INTO today_shift FROM shifts
   WHERE employee_id = joseph AND starts_at >= day_start AND starts_at < day_start + interval '1 day'
   ORDER BY starts_at LIMIT 1;
  IF today_shift IS NOT NULL THEN
    DELETE FROM attendance_records WHERE shift_id = today_shift AND check_in_at IS NULL;
    UPDATE shifts SET starts_at = st, ends_at = st + interval '4 hours', status = 'scheduled' WHERE id = today_shift;
  ELSE
    INSERT INTO shifts (company_id, id, employee_id, site_id, schedule_id, starts_at, ends_at, grace_min,
                        early_leave_tol_min, break_min, is_intervention, status, exception, updated_by_admin)
    SELECT company_id, gen_random_uuid(), employee_id, site_id, schedule_id, st, st + interval '4 hours', grace_min,
           early_leave_tol_min, break_min, is_intervention, 'scheduled', exception, updated_by_admin
      FROM shifts WHERE employee_id = joseph AND starts_at >= day_start ORDER BY starts_at LIMIT 1;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'e2e data: Joseph has no shift from today on to copy (seed changed?); check-in would fail';
    END IF;
  END IF;
END $$;
