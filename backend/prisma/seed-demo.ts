import crypto from 'crypto';
import {
  ActorType,
  AppointmentStatus,
  AppointmentType,
  BookedVia,
  ConversationStatus,
  EmailCategory,
  EmailDirection,
  NotificationChannel,
  NotificationStatus,
  PrismaClient,
  QueueStatus,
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

  const demoPatients = [
    { fullName: 'Aarohi Deshmukh', email: 'aarohi.d@example.com', phone: '+919820112233', gender: 'Female' },
    { fullName: 'Rohan Kulkarni', email: 'rohan.k@example.com', phone: '+919820223344', gender: 'Male' },
    { fullName: 'Meera Iyer', email: 'meera.i@example.com', phone: '+919820334455', gender: 'Female' },
    { fullName: 'Vikramaditya Rao', email: 'vikram.r@example.com', phone: '+919820445566', gender: 'Male' },
    { fullName: 'Sneha Joshi', email: 'sneha.j@example.com', phone: '+919820556677', gender: 'Female' },
    { fullName: 'Kabir Malhotra', email: 'kabir.m@example.com', phone: '+919820667788', gender: 'Male' },
    { fullName: 'Ananya Chatterjee', email: 'ananya.c@example.com', phone: '+919820778899', gender: 'Female' },
    { fullName: 'Siddharth Menon', email: 'siddharth.m@example.com', phone: '+919820889900', gender: 'Male' },
    { fullName: 'PoojaPatel', email: 'pooja.p@example.com', phone: '+919820990011', gender: 'Female' },
    { fullName: 'Arjun Verma', email: 'arjun.v@example.com', phone: '+919820102030', gender: 'Male' },
  ];

  const statuses: AppointmentStatus[] = [
    AppointmentStatus.COMPLETED,
    AppointmentStatus.COMPLETED,
    AppointmentStatus.COMPLETED,
    AppointmentStatus.COMPLETED,
    AppointmentStatus.CANCELLED,
    AppointmentStatus.COMPLETED,
    AppointmentStatus.CONFIRMED,
    AppointmentStatus.CONFIRMED,
    AppointmentStatus.CHECKED_IN,
    AppointmentStatus.CONFIRMED,
  ];

  const times = [
    ['09:00', '09:15'],
    ['09:30', '09:45'],
    ['10:00', '10:15'],
    ['10:30', '10:45'],
    ['11:00', '11:15'],
    ['11:30', '11:45'],
    ['12:00', '12:15'],
    ['14:15', '14:30'],
    ['15:00', '15:15'],
    ['16:00', '16:15'],
  ];

  let createdCount = 0;

  for (let i = 0; i < 10; i++) {
    const pData = demoPatients[i];
    const bookingReference = `MF-${year}-DEMO${String(i + 1).padStart(2, '0')}`;

    let patient = await prisma.patient.findFirst({ where: { email: pData.email } });
    if (!patient) {
      patient = await prisma.patient.create({
        data: {
          publicRef: `PAT-DEMO${String(i + 1).padStart(2, '0')}`,
          fullName: pData.fullName,
          email: pData.email,
          phone: pData.phone,
          gender: pData.gender,
          consentGiven: true,
          consentAt: new Date(),
        },
      });
    }

    const existingAppt = await prisma.appointment.findUnique({ where: { bookingReference } });
    if (existingAppt) continue;

    // Spread 10 records across the current month (past days + today)
    const dayOffset = i < 6 ? -(6 - i) : 0;
    const apptDate = new Date(Date.UTC(year, month, Math.max(1, today.getUTCDate() + dayOffset)));
    let [startTime, endTime] = times[i];

    // If user already booked this slot today, pick an alternate evening slot
    const existingSlot = await prisma.appointment.findFirst({
      where: {
        appointmentDate: apptDate,
        startTime,
        status: { notIn: [AppointmentStatus.CANCELLED, AppointmentStatus.RESCHEDULED] },
      },
    });
    if (existingSlot) {
      startTime = `17:${String((i * 15) % 60).padStart(2, '0')}`;
      endTime = `17:${String(((i * 15) % 60) + 15).padStart(2, '0')}`;
    }
    const status = statuses[i];
    const isVideo = i % 3 === 0;

    const appt = await prisma.appointment.create({
      data: {
        bookingReference,
        accessTokenHash: hashToken(`demo-token-${i + 1}`),
        patientId: patient.id,
        appointmentDate: apptDate,
        startTime,
        endTime,
        type: isVideo ? AppointmentType.VIDEO : AppointmentType.IN_PERSON,
        status,
        reason: isVideo ? 'Follow-up video consultation' : 'General health checkup',
        bookedVia: i % 4 === 0 ? BookedVia.AI_ASSISTED : BookedVia.WEB,
      },
    });

    await prisma.appointmentLog.create({
      data: {
        appointmentId: appt.id,
        previousStatus: null,
        newStatus: status,
        changedByType: ActorType.PATIENT,
        note: 'Seeded monthly demo record',
      },
    });

    if (isVideo) {
      await prisma.videoSession.create({
        data: {
          appointmentId: appt.id,
          provider: 'JITSI',
          roomName: `mediflow-demo-room-${i + 1}`,
          doctorJoinToken: crypto.randomBytes(8).toString('hex'),
          patientJoinToken: crypto.randomBytes(8).toString('hex'),
          recordingEnabled: false,
        },
      });
    }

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

    createdCount++;
  }

  // Add a sample checked-in queue entry for today if none exists
  const todayOnly = new Date(`${today.toISOString().slice(0, 10)}T00:00:00.000Z`);
  const existingQueue = await prisma.queueEntry.count({ where: { queueDate: todayOnly } });
  if (existingQueue === 0) {
    const firstPatient = await prisma.patient.findFirst();
    if (firstPatient) {
      await prisma.queueEntry.create({
        data: {
          queueDate: todayOnly,
          tokenNumber: 1,
          tokenDisplay: 'Q-001',
          patientId: firstPatient.id,
          status: QueueStatus.WAITING,
          position: 1,
          estimatedWaitMinutes: 0,
        },
      });
    }
  }

  // Add a sample pending medical email draft for Doctor approval
  const existingConv = await prisma.emailConversation.findUnique({
    where: { threadKey: 'demo-medical-inquiry-01' },
  });
  if (!existingConv) {
    const conv = await prisma.emailConversation.create({
      data: {
        threadKey: 'demo-medical-inquiry-01',
        senderEmail: 'aarohi.d@example.com',
        subject: 'Question about fever medication dosage',
        category: EmailCategory.MEDICAL,
        status: ConversationStatus.PENDING_DOCTOR,
      },
    });
    const msg = await prisma.emailMessage.create({
      data: {
        conversationId: conv.id,
        externalMessageId: '<demo-medical-01@example.com>',
        direction: EmailDirection.INBOUND,
        fromEmail: 'aarohi.d@example.com',
        toEmail: 'clinic@example.com',
        subject: 'Question about fever medication dosage',
        bodyText: 'Hello Doctor, my fever is 100.4F today. Should I continue the same tablet dosage?',
      },
    });
    await prisma.aiReplyLog.create({
      data: {
        emailMessageId: msg.id,
        category: EmailCategory.MEDICAL,
        urgency: 'MEDIUM',
        requiresDoctorApproval: true,
        approvalStatus: 'PENDING',
        draftBody:
          'Thank you for reaching out. The Doctor has received your temperature update and will review your prescription shortly before advising on any dosage adjustment.',
      },
    });
  }

  console.log(`[Demo Seed] Added ${createdCount} monthly appointment records + queue + sample AI email draft.`);
}

main()
  .catch((err) => {
    console.error('[Demo Seed Error]', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
