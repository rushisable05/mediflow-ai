import crypto from 'crypto';
import {
  ActorType,
  AppointmentStatus,
  AppointmentType,
  BookedVia,
  NotificationChannel,
  NotificationStatus,
  PrismaClient,
} from '@prisma/client';
import dotenv from 'dotenv';

dotenv.config();
const prisma = new PrismaClient();

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

async function main() {
  const today = new Date();
  const year = today.getUTCFullYear();
  const month = today.getUTCMonth();

  const extraPatients = [
    { fullName: 'Neha Kapoor', email: 'neha.kapoor@example.com', phone: '+919811110001' },
    { fullName: 'Rahul Mehta', email: 'rahul.mehta@example.com', phone: '+919811110002' },
    { fullName: 'Divya Nair', email: 'divya.nair@example.com', phone: '+919811110003' },
    { fullName: 'Karan Singhania', email: 'karan.s@example.com', phone: '+919811110004' },
    { fullName: 'Tanvi Deshpande', email: 'tanvi.d@example.com', phone: '+919811110005' },
    { fullName: 'Aditya Bansal', email: 'aditya.b@example.com', phone: '+919811110006' },
    { fullName: 'Riya Sengupta', email: 'riya.s@example.com', phone: '+919811110007' },
    { fullName: 'Manish Tiwari', email: 'manish.t@example.com', phone: '+919811110008' },
    { fullName: 'Ishita Saxena', email: 'ishita.s@example.com', phone: '+919811110009' },
    { fullName: 'Varun Chawla', email: 'varun.c@example.com', phone: '+919811110010' },
  ];

  const batchId = crypto.randomBytes(2).toString('hex').toUpperCase();
  let added = 0;

  for (let i = 0; i < 10; i++) {
    const p = extraPatients[i];
    const patient = await prisma.patient.create({
      data: {
        publicRef: `PAT-${batchId}-${String(i + 1).padStart(2, '0')}`,
        fullName: p.fullName,
        email: p.email,
        phone: p.phone,
        consentGiven: true,
        consentAt: new Date(),
      },
    });

    // Spread across different days of the current month so no slot collides
    const day = Math.min(28, Math.max(1, ((i * 2 + 1) % 28) + 1));
    const apptDate = new Date(Date.UTC(year, month, day));
    const hour = 10 + (i % 6);
    const min = (i * 15) % 60;
    let startTime = `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
    let endTime = `${String(min + 15 >= 60 ? hour + 1 : hour).padStart(2, '0')}:${String(
      (min + 15) % 60
    ).padStart(2, '0')}`;

    const conflict = await prisma.appointment.findFirst({
      where: {
        appointmentDate: apptDate,
        startTime,
        status: { notIn: [AppointmentStatus.CANCELLED, AppointmentStatus.RESCHEDULED] },
      },
    });
    if (conflict) {
      startTime = `18:${String((i * 5) % 50).padStart(2, '0')}`;
      endTime = `18:${String(((i * 5) % 50) + 10).padStart(2, '0')}`;
    }

    const status =
      i < 5
        ? AppointmentStatus.COMPLETED
        : i < 8
          ? AppointmentStatus.CONFIRMED
          : AppointmentStatus.CANCELLED;

    const appt = await prisma.appointment.create({
      data: {
        bookingReference: `MF-${year}-${batchId}${String(i + 1).padStart(2, '0')}`,
        accessTokenHash: hashToken(`extra-${batchId}-${i}`),
        patientId: patient.id,
        appointmentDate: apptDate,
        startTime,
        endTime,
        type: i % 3 === 0 ? AppointmentType.VIDEO : AppointmentType.IN_PERSON,
        status,
        reason: i % 2 === 0 ? 'Routine follow-up' : 'General consultation',
        bookedVia: BookedVia.WEB,
      },
    });

    await prisma.appointmentLog.create({
      data: {
        appointmentId: appt.id,
        previousStatus: null,
        newStatus: status,
        changedByType: ActorType.PATIENT,
        note: 'Added batch record',
      },
    });

    await prisma.notification.create({
      data: {
        patientId: patient.id,
        appointmentId: appt.id,
        channel: NotificationChannel.EMAIL,
        eventType: 'BOOKING_CONFIRMATION',
        status: NotificationStatus.DELIVERED,
        sentAt: new Date(),
      },
    });

    added++;
  }

  const [totalPatients, totalAppointments] = await Promise.all([
    prisma.patient.count(),
    prisma.appointment.count(),
  ]);

  console.log(`[Extra Seed] Added ${added} new records. Total Patients=${totalPatients}, Total Appointments=${totalAppointments}.`);
}

main()
  .catch((err) => {
    console.error('[Extra Seed Error]', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
