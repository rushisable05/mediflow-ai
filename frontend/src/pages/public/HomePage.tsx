import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Stethoscope, Calendar, Search, ShieldCheck, Clock, Video, Users, UserPlus, FileText, ArrowRight } from 'lucide-react';
import { apiRequest } from '../../api/client';
import { ClinicChatbot } from '../../components/ClinicChatbot';
import { PublicNavbar } from '../../components/PublicNavbar';

interface PublicInfo {
  clinic: {
    clinicName: string;
    address: string;
    phone: string;
    supportEmail: string;
    slotDurationMinutes: number;
    videoEnabled: boolean;
  } | null;
  doctor: {
    fullName: string;
    specialization: string;
    qualifications: string;
    bio: string | null;
    consultationFee: number;
  } | null;
}

interface QueueSummary {
  serving: { tokenDisplay: string } | null;
  waitingCount: number;
}

export default function HomePage() {
  const [info, setInfo] = useState<PublicInfo | null>(null);
  const [queue, setQueue] = useState<QueueSummary | null>(null);

  useEffect(() => {
    apiRequest<PublicInfo>('/api/clinic/public-info')
      .then(setInfo)
      .catch(() => undefined);
    apiRequest<QueueSummary>('/api/queue/public/status')
      .then(setQueue)
      .catch(() => undefined);
  }, []);

  return (
    <div className="min-h-screen flex flex-col relative bg-slate-50">
      <PublicNavbar clinicName={info?.clinic?.clinicName} />

      <main className="relative flex-1">
        {/* Hero Section */}
        <section className="relative">
          <div
            className="absolute inset-0 bg-cover bg-center bg-no-repeat"
            style={{ backgroundImage: "url('/clinic-bg.jpg')" }}
          />
          <div className="absolute inset-0 bg-gradient-to-r from-white/95 via-white/88 to-teal-50/75" />

          <div className="relative z-10 max-w-6xl w-full mx-auto px-6 py-12">
        <div className="grid lg:grid-cols-3 gap-8 items-start">
          <div className="lg:col-span-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-teal-50 text-teal-700 text-xs font-medium border border-teal-200 mb-4">
              AI-Powered Care · One-Time Quick Registration
            </span>
            <h1 className="text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
              Book Your Clinic Visit in Under 60 Seconds
            </h1>
            <p className="mt-4 text-lg text-slate-600 leading-relaxed">
              Select your preferred date and live time slot for an in-person or secure video
              consultation. Receive instant booking reference and automated reminders.
            </p>

            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                to="/register"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-teal-600 text-white font-medium hover:bg-teal-700"
              >
                <UserPlus className="w-4 h-4" />
                Register &amp; Book
              </Link>
              <Link
                to="/book"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-slate-900 text-white font-medium hover:bg-slate-800"
              >
                <Calendar className="w-4 h-4" />
                Quick Book
              </Link>
              <Link
                to="/manage-appointment"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-white text-slate-700 font-medium border border-slate-300 hover:bg-slate-50"
              >
                <Search className="w-4 h-4" />
                Check / Reschedule
              </Link>
            </div>

            <div className="mt-10 grid sm:grid-cols-3 gap-4">
              <div className="bg-white/90 backdrop-blur-sm p-4 rounded-xl border border-slate-200/90 shadow-xs">
                <Clock className="w-5 h-5 text-teal-600 mb-2" />
                <h3 className="font-semibold text-sm text-slate-900">Live Slot Selection</h3>
                <p className="text-xs text-slate-500 mt-1">
                  Real-time availability synced with doctor hours & leaves.
                </p>
              </div>
              <div className="bg-white/90 backdrop-blur-sm p-4 rounded-xl border border-slate-200/90 shadow-xs">
                <Video className="w-5 h-5 text-teal-600 mb-2" />
                <h3 className="font-semibold text-sm text-slate-900">Video Consultations</h3>
                <p className="text-xs text-slate-500 mt-1">
                  Private, non-recorded Jitsi rooms tied to your booking.
                </p>
              </div>
              <div className="bg-white/90 backdrop-blur-sm p-4 rounded-xl border border-slate-200/90 shadow-xs">
                <ShieldCheck className="w-5 h-5 text-teal-600 mb-2" />
                <h3 className="font-semibold text-sm text-slate-900">Privacy First</h3>
                <p className="text-xs text-slate-500 mt-1">
                  No account needed. Protected by secure booking references.
                </p>
              </div>
            </div>
          </div>

          <aside className="space-y-4">
            {info?.doctor && (
              <div className="bg-white/92 backdrop-blur-md border border-slate-200/90 rounded-xl p-5 shadow-sm">
                <p className="text-xs uppercase tracking-wider text-teal-700 font-semibold">
                  Consulting Physician
                </p>
                <h2 className="text-lg font-bold text-slate-900 mt-1">{info.doctor.fullName}</h2>
                <p className="text-sm text-slate-600">{info.doctor.qualifications}</p>
                <p className="text-xs text-slate-500 mt-1">{info.doctor.specialization}</p>
                <div className="mt-4 pt-3 border-t border-slate-100 flex justify-between text-sm">
                  <span className="text-slate-500">Consultation Fee</span>
                  <span className="font-semibold text-slate-900">₹{info.doctor.consultationFee}</span>
                </div>
              </div>
            )}

            <div className="bg-white/92 backdrop-blur-md border border-slate-200/90 rounded-xl p-5 shadow-sm">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Users className="w-4 h-4 text-teal-600" />
                <span>Live Clinic Queue</span>
              </div>
              <div className="mt-3 flex items-center justify-between">
                <div>
                  <p className="text-xs text-slate-500">Now Serving</p>
                  <p className="text-2xl font-bold text-teal-700">
                    {queue?.serving?.tokenDisplay ?? '—'}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-slate-500">Waiting</p>
                  <p className="text-2xl font-bold text-slate-900">{queue?.waitingCount ?? 0}</p>
                </div>
              </div>
            </div>
          </aside>
        </div>
        </div>
        </section>

        {/* Clean Card Grid: Clinic Services & Patient Actions */}
        <section className="relative z-10 bg-slate-50 border-t border-slate-200/80 py-12 px-6">
          <div className="max-w-6xl mx-auto">
            <div className="mb-8">
              <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
                Clinic Services &amp; Care
              </h2>
              <p className="text-sm text-slate-500 mt-1">
                Specialized single-doctor care with instant slot booking and digital prescriptions
              </p>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
              <div className="bg-white rounded-2xl border border-slate-200/90 p-6 shadow-xs hover:shadow-md transition-shadow flex flex-col justify-between">
                <div>
                  <div className="w-11 h-11 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center mb-4">
                    <Stethoscope className="w-5 h-5" />
                  </div>
                  <h3 className="font-bold text-slate-900 text-base">In-Person Consultation</h3>
                  <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                    Comprehensive checkups, diagnosis, and follow-up care at the clinic.
                  </p>
                </div>
                <Link
                  to="/book"
                  className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 hover:text-teal-800"
                >
                  Book Visit <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200/90 p-6 shadow-xs hover:shadow-md transition-shadow flex flex-col justify-between">
                <div>
                  <div className="w-11 h-11 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center mb-4">
                    <Video className="w-5 h-5" />
                  </div>
                  <h3 className="font-bold text-slate-900 text-base">Video Teleconsultation</h3>
                  <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                    Private, encrypted video appointments from home with instant room links.
                  </p>
                </div>
                <Link
                  to="/book"
                  className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 hover:text-teal-800"
                >
                  Book Video Slot <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200/90 p-6 shadow-xs hover:shadow-md transition-shadow flex flex-col justify-between">
                <div>
                  <div className="w-11 h-11 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center mb-4">
                    <FileText className="w-5 h-5" />
                  </div>
                  <h3 className="font-bold text-slate-900 text-base">Digital e-Prescription</h3>
                  <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                    Receive your e-Rx PDF via email after checkup or download anytime online.
                  </p>
                </div>
                <Link
                  to="/manage-appointment"
                  className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 hover:text-teal-800"
                >
                  Manage &amp; Download <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200/90 p-6 shadow-xs hover:shadow-md transition-shadow flex flex-col justify-between">
                <div>
                  <div className="w-11 h-11 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center mb-4">
                    <UserPlus className="w-5 h-5" />
                  </div>
                  <h3 className="font-bold text-slate-900 text-base">Quick Registration</h3>
                  <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                    One-time patient onboarding for faster check-ins and automated reminders.
                  </p>
                </div>
                <Link
                  to="/register"
                  className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 hover:text-teal-800"
                >
                  Register Now <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="relative z-10 bg-white/95 border-t border-slate-200 py-5 px-4 sm:px-6 text-xs text-slate-500">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div>
            <strong className="text-slate-800">{info?.clinic?.clinicName || 'MediFlow Care Clinic'}</strong>
            {info?.clinic?.address && <span> · {info.clinic.address}</span>}
          </div>
          <div className="flex flex-wrap gap-4">
            {info?.clinic?.phone && <span>Helpline: {info.clinic.phone}</span>}
            <span>Mon–Fri: 09:00–17:00 · Sat: 09:00–14:00</span>
          </div>
        </div>
      </footer>
      <ClinicChatbot floating />
    </div>
  );
}
