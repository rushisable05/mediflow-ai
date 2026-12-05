import { describe, expect, it } from 'vitest';
import { generatePrescriptionPdf } from '../modules/consultations/prescription-pdf.service';

describe('e-Prescription PDF generator', () => {
  it('generates a valid PDF buffer with clinic, doctor, patient, and Rx details', async () => {
    const buffer = await generatePrescriptionPdf({
      clinic: {
        clinicName: 'MediFlow Care Clinic',
        address: '101 Health Avenue, Pune',
        phone: '+91 9876543210',
        supportEmail: 'care@mediflow.local',
      },
      doctor: {
        fullName: 'Aarav Sharma',
        qualifications: 'MBBS, MD',
        specialization: 'General Medicine',
        registrationNo: 'MMC-12345',
      },
      patient: {
        fullName: 'Rohan Verma',
        publicRef: 'PAT-2026-001',
        phone: '9876501234',
        gender: 'Male',
        dateOfBirth: new Date('1995-06-15T00:00:00.000Z'),
      },
      appointment: {
        bookingReference: 'MF-2026-XYZ123',
        appointmentDate: new Date('2026-12-05T00:00:00.000Z'),
        startTime: '10:30',
        type: 'IN_PERSON',
      },
      consultation: {
        id: '11111111-1111-1111-1111-111111111111',
        chiefComplaint: 'Fever and sore throat for 2 days',
        clinicalNotes: 'Hydrate well and rest.',
        diagnosis: 'Acute Viral Pharyngitis',
        prescription: '1. Tab. Paracetamol 500mg - 1 tab SOS\n2. Warm saline gargles TID',
        followUpDate: new Date('2026-12-12T00:00:00.000Z'),
        updatedAt: new Date('2026-12-05T05:30:00.000Z'),
      },
    });

    expect(Buffer.isBuffer(buffer)).toBe(true);
    expect(buffer.length).toBeGreaterThan(1000);
    expect(buffer.subarray(0, 5).toString('ascii')).toBe('%PDF-');
  });

  it('handles missing optional fields without throwing', async () => {
    const buffer = await generatePrescriptionPdf({
      clinic: {
        clinicName: 'MediFlow Clinic',
        address: 'Main Road',
        phone: '9999999999',
        supportEmail: 'info@mediflow.local',
      },
      doctor: {
        fullName: 'Priya Nair',
      },
      patient: {
        fullName: 'Anita Joshi',
        publicRef: 'PAT-2026-002',
        phone: '9988776655',
      },
      appointment: {
        bookingReference: 'MF-2026-MIN001',
        appointmentDate: new Date('2026-12-05T00:00:00.000Z'),
        startTime: '11:00',
        type: 'VIDEO',
      },
      consultation: {
        id: '22222222-2222-2222-2222-222222222222',
        chiefComplaint: 'Routine follow-up',
        clinicalNotes: 'Vitals stable.',
        updatedAt: new Date('2026-12-05T05:30:00.000Z'),
      },
    });

    expect(buffer.subarray(0, 5).toString('ascii')).toBe('%PDF-');
  });
});
