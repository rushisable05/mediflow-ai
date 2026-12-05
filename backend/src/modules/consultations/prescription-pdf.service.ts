import PDFDocument from 'pdfkit';
import { prisma } from '../../config/prisma';

export interface PrescriptionPdfData {
  clinic: {
    clinicName: string;
    address: string;
    phone: string;
    supportEmail: string;
  };
  doctor: {
    fullName: string;
    specialization?: string | null;
    qualifications?: string | null;
    registrationNo?: string | null;
  };
  patient: {
    fullName: string;
    publicRef: string;
    phone: string;
    gender?: string | null;
    dateOfBirth?: Date | null;
  };
  appointment: {
    bookingReference: string;
    appointmentDate: Date;
    startTime: string;
    type: string;
  };
  consultation: {
    id: string;
    chiefComplaint: string;
    clinicalNotes: string;
    diagnosis?: string | null;
    prescription?: string | null;
    followUpDate?: Date | null;
    updatedAt: Date;
  };
}

function formatDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function calculateAge(dob: Date | null | undefined): string | null {
  if (!dob) return null;
  const now = new Date();
  let age = now.getUTCFullYear() - dob.getUTCFullYear();
  const m = now.getUTCMonth() - dob.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < dob.getUTCDate())) {
    age -= 1;
  }
  return age >= 0 ? `${age} yrs` : null;
}

/**
 * Generates a formatted A4 e-Prescription PDF buffer for a saved consultation.
 */
export function generatePrescriptionPdf(data: PrescriptionPdfData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 45 });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const pageWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const leftX = doc.page.margins.left;
    const teal = '#0f766e';
    const slate900 = '#0f172a';
    const slate600 = '#475569';
    const borderCol = '#cbd5e1';

    // Top accent bar
    doc.rect(0, 0, doc.page.width, 8).fill(teal);

    // Header: Clinic Info (left) & Doctor Info (right)
    const headerTop = 30;
    doc
      .fillColor(teal)
      .font('Helvetica-Bold')
      .fontSize(18)
      .text(data.clinic.clinicName, leftX, headerTop, { width: pageWidth * 0.55 });

    doc
      .fillColor(slate600)
      .font('Helvetica')
      .fontSize(9)
      .text(data.clinic.address, leftX, doc.y + 3, { width: pageWidth * 0.52 })
      .text(`Phone: ${data.clinic.phone}  |  ${data.clinic.supportEmail}`, {
        width: pageWidth * 0.52,
      });

    const clinicBottomY = doc.y;

    const docColX = leftX + pageWidth * 0.56;
    const docColW = pageWidth * 0.44;
    doc
      .fillColor(slate900)
      .font('Helvetica-Bold')
      .fontSize(12)
      .text(`Dr. ${data.doctor.fullName}`, docColX, headerTop, {
        width: docColW,
        align: 'right',
      });

    doc.fillColor(slate600).font('Helvetica').fontSize(9);
    if (data.doctor.qualifications) {
      doc.text(data.doctor.qualifications, docColX, doc.y + 2, {
        width: docColW,
        align: 'right',
      });
    }
    if (data.doctor.specialization) {
      doc.text(data.doctor.specialization, docColX, doc.y + 1, {
        width: docColW,
        align: 'right',
      });
    }
    if (data.doctor.registrationNo) {
      doc.text(`Reg. No: ${data.doctor.registrationNo}`, docColX, doc.y + 1, {
        width: docColW,
        align: 'right',
      });
    }

    const headerEndY = Math.max(clinicBottomY, doc.y) + 14;
    doc
      .moveTo(leftX, headerEndY)
      .lineTo(leftX + pageWidth, headerEndY)
      .strokeColor(borderCol)
      .lineWidth(1)
      .stroke();

    // Patient & Visit Info Box
    const boxTop = headerEndY + 14;
    const ageStr = calculateAge(data.patient.dateOfBirth);
    const genderAge = [data.patient.gender, ageStr].filter(Boolean).join(' / ') || 'N/A';

    doc.roundedRect(leftX, boxTop, pageWidth, 62, 6).fillAndStroke('#f8fafc', borderCol);

    doc.fillColor(slate900).font('Helvetica-Bold').fontSize(10);
    doc.text(`Patient: ${data.patient.fullName}`, leftX + 12, boxTop + 10, {
      width: pageWidth * 0.55,
    });

    doc.font('Helvetica').fontSize(9).fillColor(slate600);
    doc.text(`Patient ID: ${data.patient.publicRef}   |   Gender/Age: ${genderAge}`, leftX + 12, boxTop + 26);
    doc.text(`Phone: ${data.patient.phone}`, leftX + 12, boxTop + 41);

    const rightMetaX = leftX + pageWidth * 0.55;
    const rightMetaW = pageWidth * 0.45 - 12;
    doc.fillColor(slate900).font('Helvetica-Bold').fontSize(9);
    doc.text(`Booking Ref: ${data.appointment.bookingReference}`, rightMetaX, boxTop + 10, {
      width: rightMetaW,
      align: 'right',
    });
    doc.font('Helvetica').fillColor(slate600);
    doc.text(
      `Visit Date: ${formatDate(data.appointment.appointmentDate)} at ${data.appointment.startTime}`,
      rightMetaX,
      boxTop + 26,
      { width: rightMetaW, align: 'right' }
    );
    doc.text(`Mode: ${data.appointment.type.replace('_', ' ')}`, rightMetaX, boxTop + 41, {
      width: rightMetaW,
      align: 'right',
    });

    let cursorY = boxTop + 78;

    const addSection = (title: string, body: string, accentTitle = false) => {
      doc
        .fillColor(accentTitle ? teal : slate900)
        .font('Helvetica-Bold')
        .fontSize(accentTitle ? 13 : 10)
        .text(title, leftX, cursorY);

      cursorY = doc.y + 4;
      doc
        .fillColor(slate900)
        .font('Helvetica')
        .fontSize(10)
        .text(body, leftX, cursorY, { width: pageWidth, lineGap: 3 });

      cursorY = doc.y + 14;
    };

    addSection('Chief Complaint', data.consultation.chiefComplaint);

    if (data.consultation.diagnosis) {
      addSection('Diagnosis', data.consultation.diagnosis);
    }

    // Rx Section
    doc
      .moveTo(leftX, cursorY)
      .lineTo(leftX + pageWidth, cursorY)
      .strokeColor(borderCol)
      .lineWidth(0.75)
      .stroke();
    cursorY += 12;

    const rxText = data.consultation.prescription?.trim() || 'No medications prescribed.';
    addSection('Rx (Prescription)', rxText, true);

    if (data.consultation.clinicalNotes) {
      addSection('Clinical Notes & Advice', data.consultation.clinicalNotes);
    }

    if (data.consultation.followUpDate) {
      doc
        .roundedRect(leftX, cursorY, 220, 26, 4)
        .fillAndStroke('#f0fdfa', teal);
      doc
        .fillColor(teal)
        .font('Helvetica-Bold')
        .fontSize(9.5)
        .text(`Follow-up Date: ${formatDate(data.consultation.followUpDate)}`, leftX + 10, cursorY + 8);
      cursorY += 40;
    }

    // Signature Block
    const sigY = Math.max(cursorY + 20, doc.page.height - 125);
    doc
      .fillColor(slate900)
      .font('Helvetica-Bold')
      .fontSize(10)
      .text(`Dr. ${data.doctor.fullName}`, leftX, sigY, { width: pageWidth, align: 'right' });

    if (data.doctor.registrationNo) {
      doc
        .fillColor(slate600)
        .font('Helvetica')
        .fontSize(8.5)
        .text(`Reg. No: ${data.doctor.registrationNo}`, leftX, doc.y + 2, {
          width: pageWidth,
          align: 'right',
        });
    }

    // Footer
    const footerY = doc.page.height - 55;
    doc
      .moveTo(leftX, footerY)
      .lineTo(leftX + pageWidth, footerY)
      .strokeColor(borderCol)
      .lineWidth(0.5)
      .stroke();

    doc
      .fillColor(slate600)
      .font('Helvetica')
      .fontSize(8)
      .text(
        `Digitally generated e-Prescription via MediFlow AI  |  Consultation ID: ${data.consultation.id}  |  Issued: ${formatDate(data.consultation.updatedAt)}`,
        leftX,
        footerY + 8,
        { width: pageWidth, align: 'center' }
      );

    doc.end();
  });
}

/**
 * Fetches consultation, clinic, doctor, and patient records for an appointment and builds its PDF buffer.
 */
export async function buildPrescriptionPdfForAppointment(appointmentId: string): Promise<{
  buffer: Buffer;
  bookingReference: string;
  consultationId: string;
} | null> {
  const consultation = await prisma.consultation.findUnique({
    where: { appointmentId },
    include: {
      appointment: true,
      patient: true,
      doctor: {
        include: { doctorProfile: true },
      },
    },
  });

  if (!consultation) {
    return null;
  }

  const clinic = await prisma.clinicSettings.findFirst();

  const buffer = await generatePrescriptionPdf({
    clinic: {
      clinicName: clinic?.clinicName ?? 'MediFlow Clinic',
      address: clinic?.address ?? '',
      phone: clinic?.phone ?? '',
      supportEmail: clinic?.supportEmail ?? '',
    },
    doctor: {
      fullName: consultation.doctor.fullName,
      specialization: consultation.doctor.doctorProfile?.specialization,
      qualifications: consultation.doctor.doctorProfile?.qualifications,
      registrationNo: consultation.doctor.doctorProfile?.registrationNo,
    },
    patient: {
      fullName: consultation.patient.fullName,
      publicRef: consultation.patient.publicRef,
      phone: consultation.patient.phone,
      gender: consultation.patient.gender,
      dateOfBirth: consultation.patient.dateOfBirth,
    },
    appointment: {
      bookingReference: consultation.appointment.bookingReference,
      appointmentDate: consultation.appointment.appointmentDate,
      startTime: consultation.appointment.startTime,
      type: consultation.appointment.type,
    },
    consultation: {
      id: consultation.id,
      chiefComplaint: consultation.chiefComplaint,
      clinicalNotes: consultation.clinicalNotes,
      diagnosis: consultation.diagnosis,
      prescription: consultation.prescription,
      followUpDate: consultation.followUpDate,
      updatedAt: consultation.updatedAt,
    },
  });

  return {
    buffer,
    bookingReference: consultation.appointment.bookingReference,
    consultationId: consultation.id,
  };
}
