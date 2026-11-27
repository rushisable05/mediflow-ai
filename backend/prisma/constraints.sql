-- Partial unique index to guarantee zero double-booking for active appointments
CREATE UNIQUE INDEX IF NOT EXISTS uniq_active_appointment_slot
ON appointments ("appointmentDate", "startTime")
WHERE status NOT IN ('CANCELLED', 'RESCHEDULED');
