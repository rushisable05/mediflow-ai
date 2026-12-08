import { StaffRole } from '@prisma/client';
import argon2 from 'argon2';
import { prisma } from './prisma';

/**
 * Ensures multi-doctor schema columns and default clinic/doctor records exist
 * on startup so deployments (e.g. Render) never fail with missing-column 500s.
 */
export async function ensureDatabaseReady(): Promise<void> {
  try {
    // 1. Add nullable multi-doctor columns if missing (safe on already-migrated DBs)
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "doctor_leaves" ADD COLUMN IF NOT EXISTS "doctorUserId" TEXT;
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "appointments" ADD COLUMN IF NOT EXISTS "doctorUserId" TEXT;
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "queue_entries" ADD COLUMN IF NOT EXISTS "doctorUserId" TEXT;
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "doctor_availability" ADD COLUMN IF NOT EXISTS "doctorUserId" TEXT;
    `);

    // 2. Ensure ClinicSettings exists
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

    // 3. Ensure primary doctor (DOC-001) exists
    const doc1UserId = process.env.SEED_DOCTOR_USER_ID || 'DOC-001';
    let doc1 = await prisma.user.findUnique({ where: { userId: doc1UserId } });
    if (!doc1) {
      const passwordHash = await argon2.hash(
        process.env.SEED_DOCTOR_PASSWORD || 'Doctor@123!',
        { type: argon2.argon2id }
      );
      doc1 = await prisma.user.create({
        data: {
          userId: doc1UserId,
          passwordHash,
          fullName: process.env.SEED_DOCTOR_NAME || 'Dr. Aarav Sharma',
          email: 'doctor@mediflow.local',
          role: StaffRole.DOCTOR,
          isActive: true,
        },
      });
    }

    await prisma.doctorProfile.upsert({
      where: { userId: doc1.id },
      update: {},
      create: {
        userId: doc1.id,
        specialization: 'General Medicine & Internal Care',
        qualifications: 'MBBS, MD (General Medicine)',
        registrationNo: 'MCI-2026-88412',
        bio: 'Senior Consultant Physician providing evidence-based primary and preventive care.',
        consultationFee: 500,
        avgConsultationMinutes: 15,
      },
    });

    // Backfill legacy doctor_availability rows and swap unique index safely
    await prisma.$executeRawUnsafe(
      `UPDATE "doctor_availability" SET "doctorUserId" = $1 WHERE "doctorUserId" IS NULL;`,
      doc1.id
    );
    await prisma.$executeRawUnsafe(
      `DROP INDEX IF EXISTS "doctor_availability_dayOfWeek_key";`
    );
    await prisma.$executeRawUnsafe(`
      CREATE UNIQUE INDEX IF NOT EXISTS "doctor_availability_doctorUserId_dayOfWeek_key"
      ON "doctor_availability"("doctorUserId", "dayOfWeek");
    `);
    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS "appointments_doctorUserId_appointmentDate_startTime_idx"
      ON "appointments"("doctorUserId", "appointmentDate", "startTime");
    `);

    const doc1Schedule = [
      { dayOfWeek: 0, isWorkingDay: false, startTime: '09:00', endTime: '17:00', breakStartTime: null, breakEndTime: null },
      { dayOfWeek: 1, isWorkingDay: true, startTime: '09:00', endTime: '17:00', breakStartTime: '13:00', breakEndTime: '14:00' },
      { dayOfWeek: 2, isWorkingDay: true, startTime: '09:00', endTime: '17:00', breakStartTime: '13:00', breakEndTime: '14:00' },
      { dayOfWeek: 3, isWorkingDay: true, startTime: '09:00', endTime: '17:00', breakStartTime: '13:00', breakEndTime: '14:00' },
      { dayOfWeek: 4, isWorkingDay: true, startTime: '09:00', endTime: '17:00', breakStartTime: '13:00', breakEndTime: '14:00' },
      { dayOfWeek: 5, isWorkingDay: true, startTime: '09:00', endTime: '17:00', breakStartTime: '13:00', breakEndTime: '14:00' },
      { dayOfWeek: 6, isWorkingDay: true, startTime: '09:00', endTime: '14:00', breakStartTime: null, breakEndTime: null },
    ];
    for (const day of doc1Schedule) {
      await prisma.doctorAvailability.upsert({
        where: { doctorUserId_dayOfWeek: { doctorUserId: doc1.id, dayOfWeek: day.dayOfWeek } },
        update: {},
        create: { doctorUserId: doc1.id, ...day },
      });
    }

    // 4. Ensure second doctor (DOC-002) exists
    const doc2UserId = process.env.SEED_DOCTOR2_USER_ID || 'DOC-002';
    let doc2 = await prisma.user.findUnique({ where: { userId: doc2UserId } });
    if (!doc2) {
      const passwordHash = await argon2.hash(
        process.env.SEED_DOCTOR2_PASSWORD || 'Doctor@123!',
        { type: argon2.argon2id }
      );
      doc2 = await prisma.user.create({
        data: {
          userId: doc2UserId,
          passwordHash,
          fullName: 'Dr. Priya Nair',
          email: 'priya.nair@mediflow.local',
          role: StaffRole.DOCTOR,
          isActive: true,
        },
      });
    }

    await prisma.doctorProfile.upsert({
      where: { userId: doc2.id },
      update: {},
      create: {
        userId: doc2.id,
        specialization: 'Cardiology & Preventive Health',
        qualifications: 'MBBS, MD, DM (Cardiology)',
        registrationNo: 'MCI-2026-99104',
        bio: 'Consultant Cardiologist specializing in hypertension, ECG evaluation, and preventive heart care.',
        consultationFee: 800,
        avgConsultationMinutes: 15,
      },
    });

    const doc2Schedule = [
      { dayOfWeek: 0, isWorkingDay: false, startTime: '10:00', endTime: '18:00', breakStartTime: null, breakEndTime: null },
      { dayOfWeek: 1, isWorkingDay: true, startTime: '10:00', endTime: '18:00', breakStartTime: '13:30', breakEndTime: '14:30' },
      { dayOfWeek: 2, isWorkingDay: true, startTime: '10:00', endTime: '18:00', breakStartTime: '13:30', breakEndTime: '14:30' },
      { dayOfWeek: 3, isWorkingDay: true, startTime: '10:00', endTime: '18:00', breakStartTime: '13:30', breakEndTime: '14:30' },
      { dayOfWeek: 4, isWorkingDay: true, startTime: '10:00', endTime: '18:00', breakStartTime: '13:30', breakEndTime: '14:30' },
      { dayOfWeek: 5, isWorkingDay: true, startTime: '10:00', endTime: '18:00', breakStartTime: '13:30', breakEndTime: '14:30' },
      { dayOfWeek: 6, isWorkingDay: true, startTime: '10:00', endTime: '14:00', breakStartTime: null, breakEndTime: null },
    ];
    for (const day of doc2Schedule) {
      await prisma.doctorAvailability.upsert({
        where: { doctorUserId_dayOfWeek: { doctorUserId: doc2.id, dayOfWeek: day.dayOfWeek } },
        update: {},
        create: { doctorUserId: doc2.id, ...day },
      });
    }

    console.log('[Bootstrap] Database schema & multi-doctor seed verified.');
  } catch (err) {
    console.error('[Bootstrap Warning]', (err as Error).message);
  }
}
