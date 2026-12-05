import { AppointmentStatus, StaffRole } from '@prisma/client';
import { prisma } from '../../config/prisma';

export interface TimeSlot {
  startTime: string;
  endTime: string;
}

export interface SlotAvailabilityResult {
  date: string;
  doctorUserId?: string;
  available: boolean;
  reason?: string;
  slotDurationMinutes: number;
  slots: TimeSlot[];
  bookedSlots?: string[];
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function minutesToTime(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60)
    .toString()
    .padStart(2, '0');
  const m = (totalMinutes % 60).toString().padStart(2, '0');
  return `${h}:${m}`;
}

export function generateTimeSlots(params: {
  startTime: string;
  endTime: string;
  slotDurationMinutes: number;
  bufferMinutes?: number;
  breakStartTime?: string | null;
  breakEndTime?: string | null;
}): TimeSlot[] {
  const {
    startTime,
    endTime,
    slotDurationMinutes,
    bufferMinutes = 0,
    breakStartTime,
    breakEndTime,
  } = params;

  const start = timeToMinutes(startTime);
  const end = timeToMinutes(endTime);
  const breakStart = breakStartTime ? timeToMinutes(breakStartTime) : null;
  const breakEnd = breakEndTime ? timeToMinutes(breakEndTime) : null;

  const slots: TimeSlot[] = [];
  let cursor = start;

  while (cursor + slotDurationMinutes <= end) {
    const slotEnd = cursor + slotDurationMinutes;
    const overlapsBreak =
      breakStart !== null && breakEnd !== null && cursor < breakEnd && slotEnd > breakStart;

    if (!overlapsBreak) {
      slots.push({
        startTime: minutesToTime(cursor),
        endTime: minutesToTime(slotEnd),
      });
    }
    cursor = slotEnd + bufferMinutes;
  }

  return slots;
}

export async function getAvailableSlotsForDate(
  dateStr: string,
  doctorUserId?: string
): Promise<SlotAvailabilityResult> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return {
      date: dateStr,
      available: false,
      reason: 'Invalid date format. Expected YYYY-MM-DD.',
      slotDurationMinutes: 15,
      slots: [],
    };
  }

  const targetDate = new Date(`${dateStr}T00:00:00.000Z`);
  const todayStr = new Date().toISOString().slice(0, 10);
  const todayDate = new Date(`${todayStr}T00:00:00.000Z`);

  const settings = await prisma.clinicSettings.findFirst();
  const slotDuration = settings?.slotDurationMinutes ?? 15;
  const bufferMinutes = settings?.bufferMinutes ?? 0;
  const maxAdvanceDays = settings?.maxAdvanceBookingDays ?? 30;

  if (targetDate < todayDate) {
    return {
      date: dateStr,
      available: false,
      reason: 'Cannot book appointments in the past.',
      slotDurationMinutes: slotDuration,
      slots: [],
    };
  }

  const diffDays = Math.floor((targetDate.getTime() - todayDate.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays > maxAdvanceDays) {
    return {
      date: dateStr,
      available: false,
      reason: `Appointments can only be booked up to ${maxAdvanceDays} days in advance.`,
      slotDurationMinutes: slotDuration,
      slots: [],
    };
  }

  let resolvedDoctorId = doctorUserId;
  if (!resolvedDoctorId) {
    const primaryDoctor = await prisma.user.findFirst({
      where: { role: StaffRole.DOCTOR, isActive: true },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    resolvedDoctorId = primaryDoctor?.id;
  }

  if (!resolvedDoctorId) {
    return {
      date: dateStr,
      available: false,
      reason: 'No active doctor available.',
      slotDurationMinutes: slotDuration,
      slots: [],
    };
  }

  const leaves = await prisma.doctorLeave.findMany({
    where: {
      leaveDate: targetDate,
      OR: [{ doctorUserId: resolvedDoctorId }, { doctorUserId: null }],
    },
  });

  const fullDayLeave = leaves.find((l) => l.isFullDay);
  if (fullDayLeave) {
    return {
      date: dateStr,
      doctorUserId: resolvedDoctorId,
      available: false,
      reason: `Doctor is unavailable (${fullDayLeave.reason}).`,
      slotDurationMinutes: slotDuration,
      slots: [],
    };
  }

  const dayOfWeek = targetDate.getUTCDay();
  const availability = await prisma.doctorAvailability.findUnique({
    where: {
      doctorUserId_dayOfWeek: {
        doctorUserId: resolvedDoctorId,
        dayOfWeek,
      },
    },
  });

  if (!availability || !availability.isWorkingDay) {
    return {
      date: dateStr,
      doctorUserId: resolvedDoctorId,
      available: false,
      reason: 'Doctor is not available on this day.',
      slotDurationMinutes: slotDuration,
      slots: [],
    };
  }

  let candidateSlots = generateTimeSlots({
    startTime: availability.startTime,
    endTime: availability.endTime,
    slotDurationMinutes: slotDuration,
    bufferMinutes,
    breakStartTime: availability.breakStartTime,
    breakEndTime: availability.breakEndTime,
  });

  // Filter partial leaves
  for (const leave of leaves) {
    if (!leave.isFullDay && leave.startTime && leave.endTime) {
      const lStart = timeToMinutes(leave.startTime);
      const lEnd = timeToMinutes(leave.endTime);
      candidateSlots = candidateSlots.filter((s) => {
        const sStart = timeToMinutes(s.startTime);
        const sEnd = timeToMinutes(s.endTime);
        return !(sStart < lEnd && sEnd > lStart);
      });
    }
  }

  // Exclude already booked active appointments for this doctor
  const booked = await prisma.appointment.findMany({
    where: {
      appointmentDate: targetDate,
      doctorUserId: resolvedDoctorId,
      status: {
        notIn: [AppointmentStatus.CANCELLED, AppointmentStatus.RESCHEDULED],
      },
    },
    select: { startTime: true },
  });

  const bookedTimes = new Set(booked.map((b) => b.startTime));
  const availableSlots = candidateSlots.filter((s) => !bookedTimes.has(s.startTime));

  return {
    date: dateStr,
    doctorUserId: resolvedDoctorId,
    available: availableSlots.length > 0,
    reason: availableSlots.length === 0 ? 'No remaining slots available for this date.' : undefined,
    slotDurationMinutes: slotDuration,
    slots: availableSlots,
    bookedSlots: Array.from(bookedTimes),
  };
}
