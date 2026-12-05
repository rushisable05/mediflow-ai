import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarCheck, ArrowLeft, Video, MapPin } from 'lucide-react';
import { apiRequest } from '../../api/client';
import { AiAssistantWidget } from '../../components/AiAssistantWidget';
import { validateEmail, validateFullName, validatePhone } from '../../utils/validation';

interface DoctorOption {
  id: string;
  fullName: string;
  specialization: string;
  qualifications: string;
  consultationFee: number;
}

interface Slot {
  startTime: string;
  endTime: string;
}

interface SlotsResponse {
  date: string;
  available: boolean;
  reason?: string;
  slotDurationMinutes: number;
  slots: Slot[];
  bookedSlots?: string[];
}

interface BookingResult {
  bookingReference: string;
  accessToken: string;
  appointment: {
    bookingReference: string;
    appointmentDate: string;
    startTime: string;
    endTime: string;
    type: 'IN_PERSON' | 'VIDEO';
    status: string;
    patientName: string;
    videoJoinToken: string | null;
  };
}

export default function BookAppointmentPage() {
  const today = new Date().toISOString().slice(0, 10);
  const maxDate = new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10);
  const [date, setDate] = useState(today);
  const [doctors, setDoctors] = useState<DoctorOption[]>([]);
  const [selectedDoctorId, setSelectedDoctorId] = useState('');
  const [slotsData, setSlotsData] = useState<SlotsResponse | null>(null);
  const [loadingSlots, setLoadingSlots] = useState(false);

  const [selectedSlot, setSelectedSlot] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [type, setType] = useState<'IN_PERSON' | 'VIDEO'>('IN_PERSON');
  const [reason, setReason] = useState('');
  const [consentGiven, setConsentGiven] = useState(false);
  const [step, setStep] = useState<'FORM' | 'REVIEW' | 'CONFIRMED'>('FORM');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [confirmation, setConfirmation] = useState<BookingResult | null>(null);

  const fetchSlots = (targetDate: string, doctorId?: string) => {
    setLoadingSlots(true);
    setSelectedSlot('');
    const docQuery = doctorId ? `&doctorId=${encodeURIComponent(doctorId)}` : '';
    apiRequest<SlotsResponse>(`/api/appointments/public/slots?date=${targetDate}${docQuery}`)
      .then(setSlotsData)
      .catch((err) => setError((err as Error).message))
      .finally(() => setLoadingSlots(false));
  };

  useEffect(() => {
    apiRequest<{ doctors?: DoctorOption[] }>('/api/clinic/public-info')
      .then((info) => {
        if (info.doctors && info.doctors.length > 0) {
          setDoctors(info.doctors);
          setSelectedDoctorId((prev) => prev || info.doctors![0].id);
        }
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    fetchSlots(date, selectedDoctorId || undefined);
  }, [date, selectedDoctorId]);

  const clearFieldError = (field: string) => {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const handleReview = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const nextErrors: Record<string, string> = {};

    const nameErr = validateFullName(fullName);
    if (nameErr) nextErrors.fullName = nameErr;

    const emailErr = validateEmail(email);
    if (emailErr) nextErrors.email = emailErr;

    const phoneErr = validatePhone(phone);
    if (phoneErr) nextErrors.phone = phoneErr;

    if (!date || date < today) nextErrors.date = 'Select today or an upcoming working date.';
    if (!selectedSlot) nextErrors.selectedSlot = 'Please select an available time slot.';
    if (reason.trim().length > 500) nextErrors.reason = 'Reason cannot exceed 500 characters.';
    if (!consentGiven) nextErrors.consentGiven = 'Consent is required to book an appointment.';

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setError('Please fix the highlighted fields below.');
      return;
    }

    setFieldErrors({});
    setStep('REVIEW');
  };

  const handleConfirm = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const result = await apiRequest<BookingResult>('/api/appointments/public/book', {
        method: 'POST',
        body: JSON.stringify({
          fullName,
          email,
          phone,
          appointmentDate: date,
          startTime: selectedSlot,
          type,
          doctorId: selectedDoctorId || undefined,
          reason: reason.trim() || undefined,
          consentGiven: true,
        }),
      });
      setConfirmation(result);
      setStep('CONFIRMED');
    } catch (err) {
      setError((err as Error).message);
      setStep('FORM');
      fetchSlots(date, selectedDoctorId || undefined);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-6">
      <div className="max-w-5xl mx-auto">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900 mb-6"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Clinic Home
        </Link>

        {step === 'CONFIRMED' && confirmation ? (
          <div className="bg-white border border-teal-200 rounded-xl p-8 max-w-xl mx-auto shadow-sm">
            <div className="w-12 h-12 rounded-full bg-teal-50 text-teal-600 flex items-center justify-center mb-4">
              <CalendarCheck className="w-6 h-6" />
            </div>
            <h1 className="text-2xl font-bold text-slate-900">Appointment Confirmed</h1>
            <p className="mt-1 text-sm text-slate-600">
              A confirmation email has been queued for your registered email address.
            </p>

            <div className="mt-6 bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">Booking Reference</span>
                <span className="font-mono font-bold text-teal-700" data-testid="booking-reference">
                  {confirmation.bookingReference}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Patient</span>
                <span className="font-medium">{confirmation.appointment.patientName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Date & Time</span>
                <span className="font-medium">
                  {confirmation.appointment.appointmentDate} · {confirmation.appointment.startTime}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Mode</span>
                <span className="font-medium">{confirmation.appointment.type}</span>
              </div>
            </div>

            {confirmation.appointment.videoJoinToken && (
              <div className="mt-4">
                <Link
                  to={`/video-join?ref=${confirmation.bookingReference}&token=${confirmation.appointment.videoJoinToken}`}
                  className="w-full inline-flex justify-center items-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700"
                >
                  <Video className="w-4 h-4" />
                  Open Video Consultation Link
                </Link>
              </div>
            )}

            <div className="mt-6 flex gap-3">
              <Link
                to="/manage-appointment"
                className="flex-1 text-center px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Manage Appointment
              </Link>
              <Link
                to="/"
                className="flex-1 text-center px-4 py-2 rounded-lg bg-teal-600 text-white text-sm font-medium hover:bg-teal-700"
              >
                Done
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid lg:grid-cols-3 gap-6 items-start">
            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
                <div>
                  <h1 className="text-2xl font-bold text-slate-900">Book Clinic Appointment</h1>
                  <p className="text-sm text-slate-500 mt-0.5">
                    Registered patients only · New patient?{' '}
                    <Link to="/register" className="text-teal-700 font-medium underline">
                      Register first
                    </Link>
                  </p>
                </div>
                <div className="flex items-center gap-1.5 text-xs font-medium">
                  <span className={`px-2.5 py-1 rounded-full ${step === 'FORM' ? 'bg-teal-600 text-white' : 'bg-teal-50 text-teal-700'}`}>
                    1. Details &amp; Slot
                  </span>
                  <span className="text-slate-300">→</span>
                  <span className={`px-2.5 py-1 rounded-full ${step === 'REVIEW' ? 'bg-teal-600 text-white' : 'bg-slate-100 text-slate-500'}`}>
                    2. Review
                  </span>
                  <span className="text-slate-300">→</span>
                  <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-500">
                    3. Confirmed
                  </span>
                </div>
              </div>

              {error && (
                <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700 space-y-2">
                  <p>{error}</p>
                  {error.toLowerCase().includes('registration is required') && (
                    <Link
                      to="/register"
                      className="inline-block px-3 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-medium hover:bg-teal-700"
                    >
                      Go to Patient Registration →
                    </Link>
                  )}
                </div>
              )}

              {step === 'REVIEW' ? (
                <div className="mt-6 space-y-4">
                  <h2 className="font-semibold text-slate-900">Review Booking Details</h2>
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2 text-sm">
                    <p><strong>Name:</strong> {fullName}</p>
                    <p><strong>Email:</strong> {email}</p>
                    <p><strong>Mobile:</strong> {phone}</p>
                    <p><strong>Date:</strong> {date}</p>
                    <p><strong>Time Slot:</strong> {selectedSlot}</p>
                    {doctors.find((d) => d.id === selectedDoctorId) && (
                      <p>
                        <strong>Doctor:</strong> Dr. {doctors.find((d) => d.id === selectedDoctorId)!.fullName} (
                        {doctors.find((d) => d.id === selectedDoctorId)!.specialization})
                      </p>
                    )}
                    <p><strong>Mode:</strong> {type}</p>
                    {reason && <p><strong>Reason:</strong> {reason}</p>}
                  </div>
                  <div className="flex gap-3">
                    <button
                      type="button"
                      onClick={() => setStep('FORM')}
                      className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium"
                    >
                      Edit Details
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleConfirm}
                      className="px-6 py-2 rounded-lg bg-teal-600 text-white text-sm font-medium hover:bg-teal-700 disabled:opacity-50"
                    >
                      {submitting ? 'Confirming...' : 'Confirm Appointment'}
                    </button>
                  </div>
                </div>
              ) : (
                <form noValidate onSubmit={handleReview} className="mt-6 space-y-5">
                  {doctors.length > 0 && (
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-2">
                        Select Doctor & Specialty *
                      </label>
                      <div className="grid sm:grid-cols-2 gap-3">
                        {doctors.map((doc) => (
                          <button
                            key={doc.id}
                            type="button"
                            onClick={() => setSelectedDoctorId(doc.id)}
                            className={`text-left p-3.5 rounded-xl border transition-all ${
                              selectedDoctorId === doc.id
                                ? 'border-teal-600 bg-teal-50/70 ring-1 ring-teal-600'
                                : 'border-slate-200 bg-white hover:border-teal-400'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-sm text-slate-900">{doc.fullName}</span>
                              <span className="text-xs font-semibold text-teal-700 bg-teal-100/70 px-2 py-0.5 rounded-full">
                                ₹{doc.consultationFee}
                              </span>
                            </div>
                            <p className="text-xs font-medium text-teal-700 mt-0.5">{doc.specialization}</p>
                            <p className="text-[11px] text-slate-500 mt-0.5">{doc.qualifications}</p>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        Full Name *
                      </label>
                      <input
                        required
                        type="text"
                        maxLength={100}
                        aria-invalid={Boolean(fieldErrors.fullName)}
                        value={fullName}
                        onChange={(e) => {
                          setFullName(e.target.value);
                          clearFieldError('fullName');
                        }}
                        placeholder="Priya Nair"
                        className={`w-full px-3 py-2 border rounded-lg text-sm ${fieldErrors.fullName ? 'border-red-400 bg-red-50/40' : 'border-slate-300'
                          }`}
                      />
                      {fieldErrors.fullName && (
                        <p className="mt-1 text-xs text-red-600">{fieldErrors.fullName}</p>
                      )}
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        Email Address *
                      </label>
                      <input
                        required
                        type="email"
                        aria-invalid={Boolean(fieldErrors.email)}
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value);
                          clearFieldError('email');
                        }}
                        placeholder="priya@example.com"
                        className={`w-full px-3 py-2 border rounded-lg text-sm ${fieldErrors.email ? 'border-red-400 bg-red-50/40' : 'border-slate-300'
                          }`}
                      />
                      {fieldErrors.email && (
                        <p className="mt-1 text-xs text-red-600">{fieldErrors.email}</p>
                      )}
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        Mobile Number *
                      </label>
                      <input
                        required
                        type="tel"
                        maxLength={10}
                        aria-invalid={Boolean(fieldErrors.phone)}
                        value={phone}
                        onChange={(e) => {
                          setPhone(e.target.value.replace(/\D/g, '').slice(0, 10));
                          clearFieldError('phone');
                        }}
                        placeholder="9876543210"
                        className={`w-full px-3 py-2 border rounded-lg text-sm ${fieldErrors.phone ? 'border-red-400 bg-red-50/40' : 'border-slate-300'
                          }`}
                      />
                      {fieldErrors.phone && (
                        <p className="mt-1 text-xs text-red-600">{fieldErrors.phone}</p>
                      )}
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        Appointment Date *
                      </label>
                      <input
                        required
                        type="date"
                        min={today}
                        max={maxDate}
                        aria-invalid={Boolean(fieldErrors.date)}
                        value={date}
                        onChange={(e) => {
                          setDate(e.target.value);
                          clearFieldError('date');
                        }}
                        className={`w-full px-3 py-2 border rounded-lg text-sm ${fieldErrors.date ? 'border-red-400 bg-red-50/40' : 'border-slate-300'
                          }`}
                      />
                      {fieldErrors.date && (
                        <p className="mt-1 text-xs text-red-600">{fieldErrors.date}</p>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">
                      Consultation Mode
                    </label>
                    <div className="grid grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => setType('IN_PERSON')}
                        className={`p-3 rounded-lg border text-sm font-medium flex items-center justify-center gap-2 ${type === 'IN_PERSON'
                            ? 'border-teal-600 bg-teal-50 text-teal-800'
                            : 'border-slate-300 text-slate-700'
                          }`}
                      >
                        <MapPin className="w-4 h-4" /> In-Person Visit
                      </button>
                      <button
                        type="button"
                        onClick={() => setType('VIDEO')}
                        className={`p-3 rounded-lg border text-sm font-medium flex items-center justify-center gap-2 ${type === 'VIDEO'
                            ? 'border-teal-600 bg-teal-50 text-teal-800'
                            : 'border-slate-300 text-slate-700'
                          }`}
                      >
                        <Video className="w-4 h-4" /> Video Consultation
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">
                      Available Time Slots *
                    </label>
                    {loadingSlots ? (
                      <p className="text-sm text-slate-500">Loading available slots...</p>
                    ) : slotsData && (slotsData.available || (slotsData.bookedSlots?.length ?? 0) > 0) ? (
                      <div className="space-y-3">
                        <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                          {slotsData.slots.map((slot) => (
                            <button
                              key={slot.startTime}
                              type="button"
                              onClick={() => {
                                setSelectedSlot(slot.startTime);
                                clearFieldError('selectedSlot');
                              }}
                              className={`py-2 px-2 rounded-lg border text-xs font-medium transition-colors ${selectedSlot === slot.startTime
                                  ? 'bg-teal-600 text-white border-teal-600'
                                  : 'bg-white text-slate-700 border-slate-300 hover:border-teal-500'
                                }`}
                            >
                              {slot.startTime}
                            </button>
                          ))}
                        </div>
                        {slotsData.bookedSlots && slotsData.bookedSlots.length > 0 && (
                          <div className="pt-2 border-t border-slate-100">
                            <p className="text-[11px] font-medium text-slate-400 mb-1.5">
                              Already Booked (Unavailable)
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {slotsData.bookedSlots.map((bTime) => (
                                <button
                                  key={bTime}
                                  type="button"
                                  disabled
                                  className="py-1 px-2.5 rounded-md border border-slate-200 bg-slate-100 text-slate-400 text-xs line-through cursor-not-allowed"
                                >
                                  {bTime} · Booked
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-3">
                        {slotsData?.reason || 'No slots available on this date.'}
                      </p>
                    )}
                    {fieldErrors.selectedSlot && (
                      <p className="mt-1 text-xs text-red-600">{fieldErrors.selectedSlot}</p>
                    )}
                  </div>

                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <label className="block text-sm font-medium text-slate-700">
                        Reason for Visit (Optional)
                      </label>
                      <span className="text-[11px] text-slate-400">{reason.length}/500</span>
                    </div>
                    <textarea
                      rows={2}
                      maxLength={500}
                      value={reason}
                      onChange={(e) => {
                        setReason(e.target.value);
                        clearFieldError('reason');
                      }}
                      placeholder="Brief note for the doctor..."
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                    />
                  </div>

                  <div>
                    <label className="flex items-start gap-2 text-xs text-slate-600">
                      <input
                        type="checkbox"
                        checked={consentGiven}
                        onChange={(e) => {
                          setConsentGiven(e.target.checked);
                          clearFieldError('consentGiven');
                        }}
                        className="mt-0.5"
                      />
                      <span>
                        I consent to MediFlow Care Clinic processing my contact and appointment details
                        for scheduling, reminders, and clinical care in accordance with Indian DPDP
                        data protection norms.
                      </span>
                    </label>
                    {fieldErrors.consentGiven && (
                      <p className="mt-1 text-xs text-red-600">{fieldErrors.consentGiven}</p>
                    )}
                  </div>

                  <button
                    type="submit"
                    className="w-full py-2.5 rounded-lg bg-teal-600 text-white font-medium text-sm hover:bg-teal-700"
                  >
                    Review Booking Details
                  </button>
                </form>
              )}
            </div>

            <div className="space-y-4">
              <AiAssistantWidget
                onSelectSlot={(suggestedDate, startTime) => {
                  setDate(suggestedDate);
                  setTimeout(() => setSelectedSlot(startTime), 150);
                }}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
