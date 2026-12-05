import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Search, FileDown } from 'lucide-react';
import { apiRequest, downloadFile } from '../../api/client';
import { validateBookingReference, validateEmail, validatePhone } from '../../utils/validation';

interface AppointmentSummary {
  bookingReference: string;
  appointmentDate: string;
  startTime: string;
  endTime: string;
  type: string;
  status: string;
  reason: string | null;
  patientName: string;
  doctorId?: string | null;
  doctorName?: string | null;
  doctorSpecialization?: string | null;
  videoJoinToken: string | null;
  hasConsultation?: boolean;
}

export default function ManageAppointmentPage() {
  const [bookingReference, setBookingReference] = useState('');
  const [contact, setContact] = useState('');
  const [appointment, setAppointment] = useState<AppointmentSummary | null>(null);
  const [newDate, setNewDate] = useState('');
  const [availableSlots, setAvailableSlots] = useState<Array<{ startTime: string }>>([]);
  const [newStartTime, setNewStartTime] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);

    const refErr = validateBookingReference(bookingReference);
    if (refErr) {
      setError(refErr);
      return;
    }

    const trimmedContact = contact.trim();
    const isEmail = trimmedContact.includes('@');
    const contactErr = isEmail ? validateEmail(trimmedContact) : validatePhone(trimmedContact);
    if (contactErr) {
      setError('Enter the registered email or 10-digit mobile number.');
      return;
    }

    try {
      const res = await apiRequest<{ appointment: AppointmentSummary }>(
        '/api/appointments/public/lookup',
        {
          method: 'POST',
          body: JSON.stringify({
            bookingReference: bookingReference.trim().toUpperCase(),
            contact: trimmedContact,
          }),
        }
      );
      setAppointment(res.appointment);
      setNewDate(res.appointment.appointmentDate);
    } catch (err) {
      setAppointment(null);
      setError((err as Error).message);
    }
  };

  const loadSlots = async (d: string) => {
    setNewDate(d);
    const docQuery = appointment?.doctorId ? `&doctorId=${encodeURIComponent(appointment.doctorId)}` : '';
    const res = await apiRequest<{ slots: Array<{ startTime: string }> }>(
      `/api/appointments/public/slots?date=${d}${docQuery}`
    );
    setAvailableSlots(res.slots);
  };

  const handleCancel = async () => {
    if (!appointment) return;
    setError(null);
    try {
      await apiRequest('/api/appointments/public/cancel', {
        method: 'POST',
        body: JSON.stringify({
          bookingReference: appointment.bookingReference,
          contact: contact.trim(),
        }),
      });
      setAppointment({ ...appointment, status: 'CANCELLED' });
      setMessage('Your appointment has been cancelled.');
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleReschedule = async () => {
    if (!appointment || !newDate || !newStartTime) return;
    setError(null);
    try {
      const res = await apiRequest<{ appointmentDate: string; startTime: string; endTime: string; status: string }>(
        '/api/appointments/public/reschedule',
        {
          method: 'POST',
          body: JSON.stringify({
            bookingReference: appointment.bookingReference,
            contact: contact.trim(),
            newDate,
            newStartTime,
          }),
        }
      );
      setAppointment({ ...appointment, ...res });
      setMessage(`Rescheduled to ${res.appointmentDate} at ${res.startTime}.`);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-6">
      <div className="max-w-xl mx-auto">
        <Link to="/" className="inline-flex items-center gap-1.5 text-sm text-slate-600 mb-6">
          <ArrowLeft className="w-4 h-4" /> Back to Home
        </Link>

        <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
          <h1 className="text-xl font-bold text-slate-900">Manage Your Appointment</h1>
          <p className="text-sm text-slate-500 mt-1">
            Enter your booking reference and the email or mobile number used when booking.
          </p>

          <form onSubmit={handleLookup} className="mt-5 space-y-3">
            <input
              required
              type="text"
              value={bookingReference}
              onChange={(e) => setBookingReference(e.target.value)}
              placeholder="Booking Reference (e.g. MF-2026-A1B2C3)"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
            <input
              required
              type="text"
              value={contact}
              onChange={(e) => setContact(e.target.value)}
              placeholder="Registered Email or Mobile Number"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
            <button
              type="submit"
              className="w-full py-2.5 rounded-lg bg-teal-600 text-white text-sm font-medium hover:bg-teal-700 flex items-center justify-center gap-2"
            >
              <Search className="w-4 h-4" /> Find Appointment
            </button>
          </form>

          {error && <p className="mt-4 text-sm text-red-600">{error}</p>}
          {message && <p className="mt-4 text-sm text-teal-700 font-medium">{message}</p>}

          {appointment && (
            <div className="mt-6 pt-6 border-t border-slate-200 space-y-4 text-sm">
              <div className="bg-slate-50 p-4 rounded-lg space-y-1.5">
                <p><strong>Reference:</strong> {appointment.bookingReference}</p>
                <p><strong>Patient:</strong> {appointment.patientName}</p>
                {appointment.doctorName && (
                  <p>
                    <strong>Doctor:</strong> {appointment.doctorName}
                    {appointment.doctorSpecialization ? ` (${appointment.doctorSpecialization})` : ''}
                  </p>
                )}
                <p><strong>Date & Time:</strong> {appointment.appointmentDate} · {appointment.startTime}</p>
                <p><strong>Status:</strong> <span className="font-semibold">{appointment.status}</span></p>
              </div>

              {appointment.hasConsultation && (
                <button
                  type="button"
                  onClick={async () => {
                    setError(null);
                    try {
                      await downloadFile(
                        '/api/appointments/public/prescription.pdf',
                        `prescription-${appointment.bookingReference}.pdf`,
                        {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({
                            bookingReference: appointment.bookingReference,
                            contact: contact.trim(),
                          }),
                        }
                      );
                    } catch (err) {
                      setError((err as Error).message);
                    }
                  }}
                  className="w-full py-2.5 rounded-lg bg-teal-600 text-white text-xs font-medium hover:bg-teal-700 flex items-center justify-center gap-2"
                >
                  <FileDown className="w-4 h-4" /> Download e-Prescription (PDF)
                </button>
              )}

              {appointment.status !== 'CANCELLED' && (
                <div className="space-y-3">
                  <div className="flex gap-2 items-center">
                    <input
                      type="date"
                      value={newDate}
                      onChange={(e) => loadSlots(e.target.value)}
                      className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => loadSlots(newDate)}
                      className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-medium"
                    >
                      Check Slots
                    </button>
                  </div>

                  {availableSlots.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {availableSlots.map((s) => (
                        <button
                          key={s.startTime}
                          type="button"
                          onClick={() => setNewStartTime(s.startTime)}
                          className={`px-2.5 py-1 rounded border text-xs ${
                            newStartTime === s.startTime
                              ? 'bg-teal-600 text-white border-teal-600'
                              : 'border-slate-300'
                          }`}
                        >
                          {s.startTime}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="flex gap-3">
                    <button
                      type="button"
                      disabled={!newStartTime}
                      onClick={handleReschedule}
                      className="flex-1 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium disabled:opacity-40"
                    >
                      Confirm Reschedule
                    </button>
                    <button
                      type="button"
                      onClick={handleCancel}
                      className="flex-1 py-2 rounded-lg border border-red-300 text-red-700 text-xs font-medium hover:bg-red-50"
                    >
                      Cancel Appointment
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
