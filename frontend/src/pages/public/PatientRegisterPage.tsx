import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CalendarCheck, MapPin, UserCheck, Video } from 'lucide-react';
import { apiRequest } from '../../api/client';
import { ClinicChatbot } from '../../components/ClinicChatbot';
import { validateEmail, validateFullName, validatePhone } from '../../utils/validation';

interface RegisteredPatient {
  publicRef: string;
  fullName: string;
  email: string;
  phone: string;
  gender?: string | null;
}

interface SlotsResponse {
  date: string;
  available: boolean;
  reason?: string;
  slots: Array<{ startTime: string; endTime: string }>;
  bookedSlots?: string[];
}

interface BookingResult {
  bookingReference: string;
  appointment: {
    bookingReference: string;
    appointmentDate: string;
    startTime: string;
    type: 'IN_PERSON' | 'VIDEO';
    patientName: string;
    videoJoinToken: string | null;
  };
}

export default function PatientRegisterPage() {
  const today = new Date().toISOString().slice(0, 10);
  const maxDate = new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10);

  const [step, setStep] = useState<'REGISTER' | 'BOOK' | 'CONFIRMED'>('REGISTER');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [gender, setGender] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [consentGiven, setConsentGiven] = useState(false);

  const [registeredPatient, setRegisteredPatient] = useState<RegisteredPatient | null>(null);
  const [date, setDate] = useState(today);
  const [slotsData, setSlotsData] = useState<SlotsResponse | null>(null);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState('');
  const [type, setType] = useState<'IN_PERSON' | 'VIDEO'>('IN_PERSON');
  const [reason, setReason] = useState('');

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmation, setConfirmation] = useState<BookingResult | null>(null);

  const fetchSlots = (targetDate: string) => {
    setLoadingSlots(true);
    setSelectedSlot('');
    apiRequest<SlotsResponse>(`/api/appointments/public/slots?date=${targetDate}`)
      .then(setSlotsData)
      .catch((err) => setError((err as Error).message))
      .finally(() => setLoadingSlots(false));
  };

  useEffect(() => {
    if (step === 'BOOK') {
      fetchSlots(date);
    }
  }, [date, step]);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const nextErrors: Record<string, string> = {};

    const nErr = validateFullName(fullName);
    if (nErr) nextErrors.fullName = nErr;
    const eErr = validateEmail(email);
    if (eErr) nextErrors.email = eErr;
    const pErr = validatePhone(phone);
    if (pErr) nextErrors.phone = pErr;
    if (!consentGiven) nextErrors.consentGiven = 'Consent is required to register.';

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setError('Please fix the highlighted fields.');
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      const res = await apiRequest<{ patient: RegisteredPatient }>('/api/patients/public/register', {
        method: 'POST',
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          gender: gender || undefined,
          dateOfBirth: dateOfBirth || undefined,
          consentGiven: true,
        }),
      });
      setRegisteredPatient(res.patient);
      setStep('BOOK');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleBook = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!selectedSlot) {
      setError('Please select an available time slot.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<BookingResult>('/api/appointments/public/book', {
        method: 'POST',
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          appointmentDate: date,
          startTime: selectedSlot,
          type,
          reason: reason.trim() || undefined,
          consentGiven: true,
        }),
      });
      setConfirmation(res);
      setStep('CONFIRMED');
    } catch (err) {
      setError((err as Error).message);
      fetchSlots(date);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4 sm:px-6">
      <div className="max-w-5xl mx-auto">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900 mb-6"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Clinic Home
        </Link>

        {step === 'CONFIRMED' && confirmation ? (
          <div className="bg-white border border-teal-200 rounded-2xl p-8 max-w-xl mx-auto shadow-sm">
            <div className="w-12 h-12 rounded-full bg-teal-50 text-teal-600 flex items-center justify-center mb-4">
              <CalendarCheck className="w-6 h-6" />
            </div>
            <h1 className="text-2xl font-bold text-slate-900">Registration &amp; Booking Complete</h1>
            <p className="mt-1 text-sm text-slate-600">
              Confirmation email has been sent to your registered email address.
            </p>
            <div className="mt-6 bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2 text-sm">
              {registeredPatient && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Patient ID</span>
                  <span className="font-mono font-semibold">{registeredPatient.publicRef}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-500">Booking Reference</span>
                <span className="font-mono font-bold text-teal-700">{confirmation.bookingReference}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Date &amp; Time</span>
                <span className="font-medium">
                  {confirmation.appointment.appointmentDate} · {confirmation.appointment.startTime}
                </span>
              </div>
            </div>
            {confirmation.appointment.videoJoinToken && (
              <Link
                to={`/video-join?ref=${confirmation.bookingReference}&token=${confirmation.appointment.videoJoinToken}`}
                className="mt-4 w-full inline-flex justify-center items-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700"
              >
                <Video className="w-4 h-4" /> Open Video Consultation Link
              </Link>
            )}
            <div className="mt-6 flex gap-3">
              <Link
                to="/manage-appointment"
                className="flex-1 text-center px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700"
              >
                Manage Booking
              </Link>
              <Link
                to="/"
                className="flex-1 text-center px-4 py-2 rounded-lg bg-teal-600 text-white text-sm font-medium"
              >
                Home
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid lg:grid-cols-3 gap-6 items-start">
            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
                <div>
                  <h1 className="text-2xl font-bold text-slate-900">
                    Patient Registration &amp; Appointment
                  </h1>
                  <p className="text-xs text-slate-500 mt-0.5">
                    No password or login required · Quick 2-step visit setup
                  </p>
                </div>
                <div className="flex items-center gap-1.5 text-xs font-medium">
                  <span
                    className={`px-2.5 py-1 rounded-full ${
                      step === 'REGISTER' ? 'bg-teal-600 text-white' : 'bg-teal-50 text-teal-700'
                    }`}
                  >
                    1. Register
                  </span>
                  <span className="text-slate-300">→</span>
                  <span
                    className={`px-2.5 py-1 rounded-full ${
                      step === 'BOOK' ? 'bg-teal-600 text-white' : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    2. Book Slot
                  </span>
                </div>
              </div>

              {error && (
                <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700 space-y-2">
                  <p>{error}</p>
                  {error.toLowerCase().includes('already registered') && (
                    <Link
                      to="/book"
                      className="inline-block px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
                    >
                      Proceed to Book Appointment →
                    </Link>
                  )}
                </div>
              )}

              {step === 'REGISTER' ? (
                <form noValidate onSubmit={handleRegister} className="mt-6 space-y-4">
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        Full Name *
                      </label>
                      <input
                        type="text"
                        maxLength={100}
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Priya Nair"
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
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
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="priya@example.com"
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                      />
                      {fieldErrors.email && (
                        <p className="mt-1 text-xs text-red-600">{fieldErrors.email}</p>
                      )}
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        10-Digit Mobile *
                      </label>
                      <input
                        type="tel"
                        maxLength={10}
                        value={phone}
                        onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                        placeholder="9876543210"
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                      />
                      {fieldErrors.phone && (
                        <p className="mt-1 text-xs text-red-600">{fieldErrors.phone}</p>
                      )}
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        Gender (Optional)
                      </label>
                      <select
                        value={gender}
                        onChange={(e) => setGender(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                      >
                        <option value="">Select</option>
                        <option value="Female">Female</option>
                        <option value="Male">Male</option>
                        <option value="Other">Other</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        Date of Birth
                      </label>
                      <input
                        type="date"
                        max={today}
                        value={dateOfBirth}
                        onChange={(e) => setDateOfBirth(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="flex items-start gap-2 text-xs text-slate-600">
                      <input
                        type="checkbox"
                        checked={consentGiven}
                        onChange={(e) => setConsentGiven(e.target.checked)}
                        className="mt-0.5"
                      />
                      <span>
                        I consent to MediFlow Care Clinic storing my registration details for
                        appointment scheduling and clinical care.
                      </span>
                    </label>
                    {fieldErrors.consentGiven && (
                      <p className="mt-1 text-xs text-red-600">{fieldErrors.consentGiven}</p>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 rounded-lg bg-teal-600 text-white font-medium text-sm hover:bg-teal-700 disabled:opacity-50"
                  >
                    {submitting ? 'Registering...' : 'Save Registration & Choose Appointment Slot →'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleBook} className="mt-6 space-y-5">
                  {registeredPatient && (
                    <div className="flex items-center justify-between bg-teal-50 border border-teal-200 rounded-xl p-3 text-xs text-teal-900">
                      <div className="flex items-center gap-2">
                        <UserCheck className="w-4 h-4 text-teal-700" />
                        <span>
                          Registered: <strong>{registeredPatient.fullName}</strong> ({registeredPatient.publicRef})
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setStep('REGISTER')}
                        className="underline font-medium"
                      >
                        Edit Info
                      </button>
                    </div>
                  )}

                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        Appointment Date *
                      </label>
                      <input
                        type="date"
                        min={today}
                        max={maxDate}
                        value={date}
                        onChange={(e) => setDate(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        Consultation Mode
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setType('IN_PERSON')}
                          className={`py-2 px-3 rounded-lg border text-xs font-medium flex items-center justify-center gap-1.5 ${
                            type === 'IN_PERSON'
                              ? 'border-teal-600 bg-teal-50 text-teal-800'
                              : 'border-slate-300 text-slate-700'
                          }`}
                        >
                          <MapPin className="w-3.5 h-3.5" /> In-Person
                        </button>
                        <button
                          type="button"
                          onClick={() => setType('VIDEO')}
                          className={`py-2 px-3 rounded-lg border text-xs font-medium flex items-center justify-center gap-1.5 ${
                            type === 'VIDEO'
                              ? 'border-teal-600 bg-teal-50 text-teal-800'
                              : 'border-slate-300 text-slate-700'
                          }`}
                        >
                          <Video className="w-3.5 h-3.5" /> Video
                        </button>
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">
                      Available Time Slots *
                    </label>
                    {loadingSlots ? (
                      <p className="text-sm text-slate-500">Loading available slots...</p>
                    ) : slotsData && slotsData.available ? (
                      <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                        {slotsData.slots.map((slot) => (
                          <button
                            key={slot.startTime}
                            type="button"
                            onClick={() => setSelectedSlot(slot.startTime)}
                            className={`py-2 px-2 rounded-lg border text-xs font-medium ${
                              selectedSlot === slot.startTime
                                ? 'bg-teal-600 text-white border-teal-600'
                                : 'bg-white text-slate-700 border-slate-300 hover:border-teal-500'
                            }`}
                          >
                            {slot.startTime}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-3">
                        {slotsData?.reason || 'No slots available on this date.'}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Reason for Visit (Optional)
                    </label>
                    <textarea
                      rows={2}
                      maxLength={500}
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="Brief note for the doctor..."
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 rounded-lg bg-teal-600 text-white font-medium text-sm hover:bg-teal-700 disabled:opacity-50"
                  >
                    {submitting ? 'Confirming...' : 'Confirm Appointment'}
                  </button>
                </form>
              )}
            </div>

            <div>
              <ClinicChatbot
                onSelectSlot={(suggestedDate, startTime) => {
                  setDate(suggestedDate);
                  if (step === 'BOOK') {
                    setTimeout(() => setSelectedSlot(startTime), 200);
                  }
                }}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
