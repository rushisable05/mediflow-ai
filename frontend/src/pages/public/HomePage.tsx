import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Stethoscope, Calendar, Search, ShieldCheck, Clock, Video, Users, UserPlus } from 'lucide-react';
import { apiRequest } from '../../api/client';
import { ClinicChatbot } from '../../components/ClinicChatbot';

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
      <header className="relative z-10 bg-white/90 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 sm:py-4 flex flex-wrap items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-teal-600 text-white flex items-center justify-center shrink-0">
              <Stethoscope className="w-5 h-5" />
            </div>
            <div>
              <span className="font-semibold text-base sm:text-lg tracking-tight text-slate-900">
                {info?.clinic?.clinicName || 'MediFlow AI'}
              </span>
              <span className="block text-[11px] sm:text-xs text-slate-500">Multi-Specialty Care Clinic</span>
            </div>
          </Link>
          <nav className="flex items-center gap-3 sm:gap-4 text-xs sm:text-sm font-medium">
            <Link to="/book" className="text-slate-600 hover:text-teal-700">
              Book
            </Link>
            <Link to="/manage-appointment" className="text-slate-600 hover:text-teal-700">
              Manage
            </Link>
            <Link to="/patient-portal" className="text-slate-600 hover:text-teal-700">
              My Records
            </Link>
            <Link
              to="/admin/login"
              className="px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg bg-slate-900 text-white hover:bg-slate-800"
            >
              Staff Portal
            </Link>
          </nav>
        </div>
      </header>

      <main className="relative flex-1 flex items-center">
        {/* Background Clinic Image + Soft Readability Overlay */}
        <div
          className="absolute inset-0 bg-cover bg-center bg-no-repeat"
          style={{ backgroundImage: "url('/clinic-bg.jpg')" }}
        />
        <div className="absolute inset-0 bg-gradient-to-r from-white/92 via-white/82 to-teal-50/70" />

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
