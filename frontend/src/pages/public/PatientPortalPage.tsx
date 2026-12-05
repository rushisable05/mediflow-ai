import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Search, Calendar, FileText, FileDown, UserCheck, Stethoscope } from 'lucide-react';
import { apiRequest, downloadFile } from '../../api/client';

interface PatientHistoryResponse {
  patient: {
    publicRef: string;
    fullName: string;
    email: string;
    phone: string;
    gender: string | null;
    dateOfBirth: string | null;
    createdAt: string;
  };
  stats: {
    totalVisits: number;
    completedVisits: number;
    upcomingVisits: number;
    lastVisitDate: string | null;
  };
  appointments: Array<{
    id: string;
    bookingReference: string;
    appointmentDate: string;
    startTime: string;
    endTime: string;
    type: string;
    status: string;
    reason: string | null;
    doctorName: string;
    doctorSpecialization: string | null;
    hasConsultation: boolean;
  }>;
  consultations: Array<{
    id: string;
    bookingReference: string;
    visitDate: string;
    startTime: string;
    doctorName: string;
    specialization: string | null;
    chiefComplaint: string;
    diagnosis: string | null;
    prescription: string | null;
    clinicalNotes: string;
    followUpDate: string | null;
  }>;
}

export default function PatientPortalPage() {
  const [contact, setContact] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [data, setData] = useState<PatientHistoryResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<PatientHistoryResponse>('/api/patients/public/history', {
        method: 'POST',
        body: JSON.stringify({
          contact: contact.trim(),
          identifier: identifier.trim(),
        }),
      });
      setData(res);
    } catch (err) {
      setData(null);
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-6">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <Link to="/" className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900">
            <ArrowLeft className="w-4 h-4" /> Back to Home
          </Link>
          <div className="flex gap-3 text-xs font-medium">
            <Link to="/book" className="text-teal-700 hover:underline">Book New Appointment</Link>
            <Link to="/manage-appointment" className="text-slate-600 hover:underline">Reschedule / Cancel</Link>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
          <h1 className="text-2xl font-bold text-slate-900">Patient Health Portal</h1>
          <p className="text-sm text-slate-500 mt-1">
            View your visit count, past health issues, doctor consultations, and download e-Prescriptions.
          </p>

          <form onSubmit={handleLookup} className="mt-5 grid sm:grid-cols-3 gap-3">
            <input
              required
              type="text"
              value={contact}
              onChange={(e) => setContact(e.target.value)}
              placeholder="Registered Email or Mobile"
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
            <input
              required
              type="text"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="Patient ID (PAT-...) or Booking Ref (MF-...)"
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
            <button
              type="submit"
              disabled={loading}
              className="py-2 px-4 rounded-lg bg-teal-600 text-white text-sm font-medium hover:bg-teal-700 flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Search className="w-4 h-4" /> {loading ? 'Searching...' : 'View My Records'}
            </button>
          </form>

          {error && <p className="mt-4 text-sm text-red-600">{error}</p>}
        </div>

        {data && (
          <>
            {/* Patient Info & Stats */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <span className="text-xs font-mono bg-teal-50 text-teal-700 px-2.5 py-0.5 rounded-full border border-teal-200">
                    {data.patient.publicRef}
                  </span>
                  <h2 className="text-xl font-bold text-slate-900 mt-1">{data.patient.fullName}</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {data.patient.phone} · {data.patient.email}
                    {data.patient.gender ? ` · ${data.patient.gender}` : ''}
                    {data.patient.dateOfBirth ? ` · DOB: ${data.patient.dateOfBirth}` : ''}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-4">
                  <p className="text-xs text-slate-500 flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5 text-teal-600" /> Total Visits
                  </p>
                  <p className="text-2xl font-bold text-slate-900 mt-1">{data.stats.totalVisits}</p>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-4">
                  <p className="text-xs text-slate-500 flex items-center gap-1.5">
                    <Stethoscope className="w-3.5 h-3.5 text-emerald-600" /> Completed Checkups
                  </p>
                  <p className="text-2xl font-bold text-slate-900 mt-1">{data.stats.completedVisits}</p>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-4">
                  <p className="text-xs text-slate-500 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-indigo-600" /> Last Visit Date
                  </p>
                  <p className="text-2xl font-bold text-slate-900 mt-1">
                    {data.stats.lastVisitDate || '—'}
                  </p>
                </div>
              </div>
            </div>

            {/* Past Problems & Consultations */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <FileText className="w-4 h-4 text-teal-600" /> Past Problems & Medical Records
              </h3>
              {data.consultations.length === 0 ? (
                <p className="text-sm text-slate-500">No consultation records found yet.</p>
              ) : (
                <div className="space-y-4">
                  {data.consultations.map((c) => (
                    <div key={c.id} className="border border-slate-200 rounded-lg p-4 bg-slate-50/50 space-y-2 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-semibold text-slate-900">{c.visitDate} · {c.startTime}</span>
                          <span className="text-xs text-slate-500 ml-2">
                            with Dr. {c.doctorName} {c.specialization ? `(${c.specialization})` : ''}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await downloadFile(
                                '/api/appointments/public/prescription.pdf',
                                `prescription-${c.bookingReference}.pdf`,
                                {
                                  method: 'POST',
                                  headers: { 'Content-Type': 'application/json' },
                                  body: JSON.stringify({
                                    bookingReference: c.bookingReference,
                                    contact: contact.trim(),
                                  }),
                                }
                              );
                            } catch (err) {
                              setError((err as Error).message);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-medium hover:bg-teal-700"
                        >
                          <FileDown className="w-3.5 h-3.5" /> e-Rx PDF
                        </button>
                      </div>
                      <p><strong>Problem / Chief Complaint:</strong> {c.chiefComplaint}</p>
                      {c.diagnosis && <p><strong>Diagnosis:</strong> {c.diagnosis}</p>}
                      {c.prescription && (
                        <div>
                          <strong>Prescription:</strong>
                          <pre className="mt-1 whitespace-pre-wrap font-mono text-xs bg-white border border-slate-200 rounded p-2.5 text-slate-800">
                            {c.prescription}
                          </pre>
                        </div>
                      )}
                      {c.clinicalNotes && <p className="text-slate-600"><strong>Notes:</strong> {c.clinicalNotes}</p>}
                      {c.followUpDate && (
                        <p className="text-xs font-medium text-teal-700">Follow-up Date: {c.followUpDate}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Appointments Timeline */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900">All Appointments</h3>
                <Link to="/manage-appointment" className="text-xs text-teal-700 font-medium hover:underline">
                  Need to Reschedule or Cancel?
                </Link>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Ref</th>
                      <th className="px-3 py-2">Date & Time</th>
                      <th className="px-3 py-2">Doctor</th>
                      <th className="px-3 py-2">Reason</th>
                      <th className="px-3 py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.appointments.map((a) => (
                      <tr key={a.id}>
                        <td className="px-3 py-2 font-mono text-xs">{a.bookingReference}</td>
                        <td className="px-3 py-2">{a.appointmentDate} · {a.startTime}</td>
                        <td className="px-3 py-2">
                          <div className="font-medium text-slate-900">{a.doctorName}</div>
                          {a.doctorSpecialization && (
                            <div className="text-xs text-slate-500">{a.doctorSpecialization}</div>
                          )}
                        </td>
                        <td className="px-3 py-2 text-slate-600">{a.reason || '—'}</td>
                        <td className="px-3 py-2 font-medium text-xs">{a.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
