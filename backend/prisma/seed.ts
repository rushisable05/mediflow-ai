import { PrismaClient, StaffRole } from '@prisma/client';
import argon2 from 'argon2';
import dotenv from 'dotenv';

dotenv.config();

const prisma = new PrismaClient();

async function main() {
  const doctorUserId = process.env.SEED_DOCTOR_USER_ID || 'DOC-001';
  const doctorPassword = process.env.SEED_DOCTOR_PASSWORD || 'Doctor@123!';
  const doctorName = process.env.SEED_DOCTOR_NAME || 'Dr. Aarav Sharma';

  const passwordHash = await argon2.hash(doctorPassword, { type: argon2.argon2id });

  const doctor = await prisma.user.upsert({
    where: { userId: doctorUserId },
    update: {},
    create: {
      userId: doctorUserId,
      passwordHash,
      fullName: doctorName,
      email: 'doctor@mediflow.local',
      role: StaffRole.DOCTOR,
      isActive: true,
    },
  });

  await prisma.doctorProfile.upsert({
    where: { userId: doctor.id },
    update: {},
    create: {
      userId: doctor.id,
      specialization: 'General Medicine & Internal Care',
      qualifications: 'MBBS, MD (General Medicine)',
      registrationNo: 'MCI-2026-88412',
      bio: 'Senior Consultant Physician providing evidence-based primary and preventive care.',
      consultationFee: 500,
      avgConsultationMinutes: 15,
    },
  });

  const existingSettings = await prisma.clinicSettings.findFirst();
  if (!existingSettings) {
    await prisma.clinicSettings.create({
      data: {
        clinicName: 'MediFlow Care Clinic',
        address: '101 Health Avenue, Indiranagar, Bengaluru 560038',
        phone: '+91-80-4000-1234',
        supportEmail: 'support@mediflow.local',
        timezone: 'Asia/Kolkata',
        slotDurationMinutes: 15,
        bufferMinutes: 0,
        maxAdvanceBookingDays: 30,
        aiAutoSendAdminReplies: false,
        videoEnabled: true,
        whatsappEnabled: true,
      },
    });
  }

  // Seed Monday-Saturday working hours (09:00-17:00, break 13:00-14:00), Sunday off
  const defaultSchedule = [
    { dayOfWeek: 0, isWorkingDay: false, startTime: '09:00', endTime: '17:00', breakStartTime: null, breakEndTime: null },
    { dayOfWeek: 1, isWorkingDay: true, startTime: '09:00', endTime: '17:00', breakStartTime: '13:00', breakEndTime: '14:00' },
    { dayOfWeek: 2, isWorkingDay: true, startTime: '09:00', endTime: '17:00', breakStartTime: '13:00', breakEndTime: '14:00' },
    { dayOfWeek: 3, isWorkingDay: true, startTime: '09:00', endTime: '17:00', breakStartTime: '13:00', breakEndTime: '14:00' },
    { dayOfWeek: 4, isWorkingDay: true, startTime: '09:00', endTime: '17:00', breakStartTime: '13:00', breakEndTime: '14:00' },
    { dayOfWeek: 5, isWorkingDay: true, startTime: '09:00', endTime: '17:00', breakStartTime: '13:00', breakEndTime: '14:00' },
    { dayOfWeek: 6, isWorkingDay: true, startTime: '09:00', endTime: '14:00', breakStartTime: null, breakEndTime: null },
  ];

  for (const day of defaultSchedule) {
    await prisma.doctorAvailability.upsert({
      where: {
        doctorUserId_dayOfWeek: {
          doctorUserId: doctor.id,
          dayOfWeek: day.dayOfWeek,
        },
      },
      update: {},
      create: {
        doctorUserId: doctor.id,
        ...day,
      },
    });
  }

  // Seed Second Doctor (different role/specialization)
  const doctor2UserId = process.env.SEED_DOCTOR2_USER_ID || 'DOC-002';
  const doctor2Password = process.env.SEED_DOCTOR2_PASSWORD || 'Doctor@123!';
  const doctor2Hash = await argon2.hash(doctor2Password, { type: argon2.argon2id });

  const doctor2 = await prisma.user.upsert({
    where: { userId: doctor2UserId },
    update: {},
    create: {
      userId: doctor2UserId,
      passwordHash: doctor2Hash,
      fullName: 'Dr. Priya Nair',
      email: 'priya.nair@mediflow.local',
      role: StaffRole.DOCTOR,
      isActive: true,
    },
  });

  await prisma.doctorProfile.upsert({
    where: { userId: doctor2.id },
    update: {},
    create: {
      userId: doctor2.id,
      specialization: 'Cardiology & Preventive Health',
      qualifications: 'MBBS, MD, DM (Cardiology)',
      registrationNo: 'MCI-2026-99104',
      bio: 'Consultant Cardiologist specializing in hypertension, ECG evaluation, and preventive heart care.',
      consultationFee: 800,
      avgConsultationMinutes: 15,
    },
  });

  const doctor2Schedule = [
    { dayOfWeek: 0, isWorkingDay: false, startTime: '10:00', endTime: '18:00', breakStartTime: null, breakEndTime: null },
    { dayOfWeek: 1, isWorkingDay: true, startTime: '10:00', endTime: '18:00', breakStartTime: '13:30', breakEndTime: '14:30' },
    { dayOfWeek: 2, isWorkingDay: true, startTime: '10:00', endTime: '18:00', breakStartTime: '13:30', breakEndTime: '14:30' },
    { dayOfWeek: 3, isWorkingDay: true, startTime: '10:00', endTime: '18:00', breakStartTime: '13:30', breakEndTime: '14:30' },
    { dayOfWeek: 4, isWorkingDay: true, startTime: '10:00', endTime: '18:00', breakStartTime: '13:30', breakEndTime: '14:30' },
    { dayOfWeek: 5, isWorkingDay: true, startTime: '10:00', endTime: '18:00', breakStartTime: '13:30', breakEndTime: '14:30' },
    { dayOfWeek: 6, isWorkingDay: true, startTime: '10:00', endTime: '14:00', breakStartTime: null, breakEndTime: null },
  ];

  for (const day of doctor2Schedule) {
    await prisma.doctorAvailability.upsert({
      where: {
        doctorUserId_dayOfWeek: {
          doctorUserId: doctor2.id,
          dayOfWeek: day.dayOfWeek,
        },
      },
      update: {},
      create: {
        doctorUserId: doctor2.id,
        ...day,
      },
    });
  }

  console.log(`[Seed] Doctors (${doctorUserId}, ${doctor2UserId}), clinic settings, and weekly availability seeded.`);
}

main()
  .catch((err) => {
    console.error('[Seed Error]', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
