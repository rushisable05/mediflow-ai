import { useEffect, useState } from 'react';
import { LogOut, Users, Calendar, BarChart3, Mail, Clock, Shield, Video, Sparkles, RefreshCw, Trash2, Send, FileText, Download, X, History } from 'lucide-react';
import { apiRequest, downloadFile } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { validateFullName, validatePassword, validateUserId } from '../../utils/validation';

type Tab = 'ANALYTICS' | 'APPOINTMENTS' | 'QUEUE' | 'EMAILS' | 'AVAILABILITY' | 'STAFF';

interface Metrics {
  dailyAppointments: number;
  weeklyAppointments: number;
  monthlyAppointments: number;
  totalPatients: number;
  completedAppointments: number;
  cancelledAppointments: number;
  confirmedAppointments: number;
  checkedInAppointments: number;
  videoAppointments: number;
  inPersonAppointments: number;
  avgQueueWaitMinutes: number;
  notificationDeliveryRate: number;
  emailResolutionRate: number;
  dailyTrend: Array<{ date: string; label: string; count: number }>;
}

interface AppointmentItem {
  id: string;
  bookingReference: string;
  appointmentDate: string;
  startTime: string;
  endTime?: string;
  type: string;
  status: string;
  reason?: string | null;
  patient: { id: string; fullName: string; phone: string; email: string };
  videoSession?: { roomName: string; status: string } | null;
  consultation?: { id: string } | null;
}

interface AvailabilityDay {
  dayOfWeek: number;
  isWorkingDay: boolean;
  startTime: string;
  endTime: string;
  breakStartTime: string | null;
  breakEndTime: string | null;
}

interface PatientHistoryData {
  patient: {
    id: string;
    publicRef: string;
    fullName: string;
    phone: string;
    email: string;
  } | null;
  consultations: Array<{
    id: string;
    appointmentId: string;
    chiefComplaint: string;
    clinicalNotes: string;
    diagnosis: string | null;
    prescription: string | null;
    followUpDate: string | null;
    appointment: {
      bookingReference: string;
      appointmentDate: string;
      startTime: string;
      type: string;
    };
    doctor?: {
      fullName: string;
      doctorProfile?: { specialization: string } | null;
    };
  }>;
  appointments: Array<{
    id: string;
    bookingReference: string;
    appointmentDate: string;
    startTime: string;
    status: string;
    reason: string | null;
  }>;
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

interface QueueItem {
  id: string;
  tokenDisplay: string;
  status: string;
  position: number;
  estimatedWaitMinutes: number;
  patient: { fullName: string; phone: string };
}

interface StaffItem {
  id: string;
  userId: string;
  fullName: string;
  role: string;
  isActive: boolean;
  lastLoginAt: string | null;
}

interface LeaveItem {
  id: string;
  leaveDate: string;
  isFullDay: boolean;
  reason: string;
}

interface EmailConv {
  id: string;
  senderEmail: string;
  subject: string;
  category: string;
  status: string;
  messages: Array<{
    id: string;
    direction: 'INBOUND' | 'OUTBOUND';
    bodyText: string;
  }>;
}

function statusBadgeClass(status: string): string {
  switch (status) {
    case 'COMPLETED':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'CONFIRMED':
      return 'bg-teal-50 text-teal-700 border-teal-200';
    case 'CHECKED_IN':
    case 'SERVING':
      return 'bg-amber-50 text-amber-700 border-amber-200';
    case 'CANCELLED':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

export default function DoctorDashboardPage() {
  const { user, logout } = useAuth();
  const [tab, setTab] = useState<Tab>('ANALYTICS');
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [aiSummary, setAiSummary] = useState('');
  const [appointments, setAppointments] = useState<AppointmentItem[]>([]);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [staff, setStaff] = useState<StaffItem[]>([]);
  const [leaves, setLeaves] = useState<LeaveItem[]>([]);
  const [conversations, setConversations] = useState<EmailConv[]>([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Forms
  const [recUserId, setRecUserId] = useState('');
  const [recName, setRecName] = useState('');
  const [recPassword, setRecPassword] = useState('');
  const [leaveDate, setLeaveDate] = useState('');
  const [leaveReason, setLeaveReason] = useState('');
  const [doctorReplies, setDoctorReplies] = useState<Record<string, string>>({});
  const [showArchived, setShowArchived] = useState(false);

  // Consultation & e-Prescription Modal state
  const [rxAppointment, setRxAppointment] = useState<AppointmentItem | null>(null);
  const [rxChiefComplaint, setRxChiefComplaint] = useState('');
  const [rxDiagnosis, setRxDiagnosis] = useState('');
  const [rxPrescription, setRxPrescription] = useState('');
  const [rxClinicalNotes, setRxClinicalNotes] = useState('');
  const [rxFollowUpDate, setRxFollowUpDate] = useState('');
  const [rxSaving, setRxSaving] = useState(false);
  const [rxLoading, setRxLoading] = useState(false);

  // Weekly Schedule & Patient History state
  const [schedule, setSchedule] = useState<AvailabilityDay[]>([]);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [historyData, setHistoryData] = useState<PatientHistoryData | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [historyAiSummary, setHistoryAiSummary] = useState<string | null>(null);
  const [historySummarizing, setHistorySummarizing] = useState(false);

  const openPatientHistory = async (patientId: string) => {
    setHistoryModalOpen(true);
    setHistoryLoading(true);
    setHistoryData(null);
    setHistoryAiSummary(null);
    try {
      const res = await apiRequest<PatientHistoryData>(`/api/consultations/patient/${patientId}`);
      setHistoryData(res);
    } catch (err) {
      setStatusMsg((err as Error).message);
      setHistoryModalOpen(false);
    } finally {
      setHistoryLoading(false);
    }
  };

  const handleSummarizeHistory = async () => {
    if (!historyData?.patient?.id) return;
    setHistorySummarizing(true);
    try {
      const res = await apiRequest<{ summary: string; source: 'AI' | 'FALLBACK' }>(
        '/api/ai/doctor/summarize-history',
        {
          method: 'POST',
          body: JSON.stringify({ patientId: historyData.patient.id }),
        }
      );
      setHistoryAiSummary(res.summary);
    } catch (err) {
      setStatusMsg((err as Error).message);
    } finally {
      setHistorySummarizing(false);
    }
  };

  const handleSaveSchedule = async () => {
    setSavingSchedule(true);
    try {
      const res = await apiRequest<{ availability: AvailabilityDay[] }>('/api/clinic/availability', {
        method: 'PUT',
        body: JSON.stringify({ schedule }),
      });
      setSchedule(res.availability);
      setStatusMsg('Your weekly schedule has been updated.');
    } catch (err) {
      setStatusMsg((err as Error).message);
    } finally {
      setSavingSchedule(false);
    }
  };

  const openRxModal = async (a: AppointmentItem) => {
    setRxAppointment(a);
    setRxChiefComplaint('');
    setRxDiagnosis('');
    setRxPrescription('');
    setRxClinicalNotes('');
    setRxFollowUpDate('');
    setRxLoading(true);
    try {
      const res = await apiRequest<{
        consultation: {
          chiefComplaint: string;
          diagnosis: string | null;
          prescription: string | null;
          clinicalNotes: string;
          followUpDate: string | null;
        } | null;
      }>(`/api/consultations/${a.id}`);
      if (res.consultation) {
        setRxChiefComplaint(res.consultation.chiefComplaint || '');
        setRxDiagnosis(res.consultation.diagnosis || '');
        setRxPrescription(res.consultation.prescription || '');
        setRxClinicalNotes(res.consultation.clinicalNotes || '');
        setRxFollowUpDate(res.consultation.followUpDate ? res.consultation.followUpDate.slice(0, 10) : '');
      }
    } catch (err) {
      setStatusMsg((err as Error).message);
    } finally {
      setRxLoading(false);
    }
  };

  const handleSaveConsultation = async (andDownloadPdf: boolean) => {
    if (!rxAppointment) return;
    setRxSaving(true);
    try {
      await apiRequest('/api/consultations', {
        method: 'POST',
        body: JSON.stringify({
          appointmentId: rxAppointment.id,
          chiefComplaint: rxChiefComplaint,
          clinicalNotes: rxClinicalNotes || 'Consultation completed.',
          diagnosis: rxDiagnosis || undefined,
          prescription: rxPrescription || undefined,
          followUpDate: rxFollowUpDate || undefined,
        }),
      });
      if (andDownloadPdf) {
        await downloadFile(
          `/api/consultations/${rxAppointment.id}/prescription.pdf`,
          `prescription-${rxAppointment.bookingReference}.pdf`
        );
      }
      setStatusMsg(
        andDownloadPdf
          ? `e-Prescription saved & PDF downloaded for ${rxAppointment.bookingReference}.`
          : `Consultation saved for ${rxAppointment.bookingReference}.`
      );
      setRxAppointment(null);
      loadAll();
    } catch (err) {
      setStatusMsg((err as Error).message);
    } finally {
      setRxSaving(false);
    }
  };

  const loadAll = async (includeAiSummary = false) => {
    // Load fast DB metrics immediately so the first screen renders without waiting on AI
    apiRequest<{ metrics: Metrics }>('/api/analytics/summary')
      .then((res) => {
        setMetrics(res.metrics);
        setAiSummary((prev) =>
          prev ||
          `Clinic Overview: ${res.metrics.dailyAppointments} appointments today, ${res.metrics.weeklyAppointments} this week, and ${res.metrics.monthlyAppointments} this month across ${res.metrics.totalPatients} registered patients.`
        );
      })
      .catch((err) => setStatusMsg((err as Error).message));

    if (includeAiSummary) {
      apiRequest<{ metrics: Metrics; summary: string }>('/api/analytics/ai-summary')
        .then((res) => {
          setMetrics(res.metrics);
          setAiSummary(res.summary);
        })
        .catch(() => undefined);
    }

    apiRequest<{ appointments: AppointmentItem[] }>(
      `/api/appointments${showArchived ? '?includeArchived=true' : ''}`
    )
      .then((res) => setAppointments(res.appointments))
      .catch(() => undefined);

    apiRequest<{ entries: QueueItem[] }>(
      `/api/queue/today${showArchived ? '?includeArchived=true' : ''}`
    )
      .then((res) => setQueue(res.entries))
      .catch(() => undefined);

    apiRequest<{ staff: StaffItem[] }>('/api/staff')
      .then((res) => setStaff(res.staff))
      .catch(() => undefined);

    apiRequest<{ availability: AvailabilityDay[] }>('/api/clinic/availability')
      .then((res) => {
        if (res.availability.length > 0) {
          setSchedule(res.availability);
        } else {
          setSchedule(
            DAY_NAMES.map((_, idx) => ({
              dayOfWeek: idx,
              isWorkingDay: idx !== 0,
              startTime: '09:00',
              endTime: '17:00',
              breakStartTime: idx === 0 || idx === 6 ? null : '13:00',
              breakEndTime: idx === 0 || idx === 6 ? null : '14:00',
            }))
          );
        }
      })
      .catch(() => undefined);

    apiRequest<{ leaves: LeaveItem[] }>('/api/clinic/leaves')
      .then((res) => setLeaves(res.leaves))
      .catch(() => undefined);

    apiRequest<{ conversations: EmailConv[] }>('/api/email/conversations')
      .then((res) => setConversations(res.conversations))
      .catch(() => undefined);
  };

  useEffect(() => {
    loadAll(true);
  }, [showArchived]);

  const handleCallNext = async () => {
    const res = await apiRequest<{ serving: QueueItem | null; message?: string }>(
      '/api/queue/call-next',
      { method: 'POST' }
    );
    setStatusMsg(res.serving ? `Now serving ${res.serving.tokenDisplay}` : res.message || 'Done');
    loadAll();
  };

  const handleCreateReceptionist = async (e: React.FormEvent) => {
    e.preventDefault();
    const err =
      validateUserId(recUserId) ||
      validateFullName(recName) ||
      validatePassword(recPassword, 8);
    if (err) {
      setStatusMsg(err);
      return;
    }
    try {
      await apiRequest('/api/staff/receptionists', {
        method: 'POST',
        body: JSON.stringify({
          userId: recUserId.trim(),
          fullName: recName.trim(),
          temporaryPassword: recPassword,
        }),
      });
      setRecUserId('');
      setRecName('');
      setRecPassword('');
      setStatusMsg('Receptionist account created.');
      loadAll();
    } catch (apiErr) {
      setStatusMsg((apiErr as Error).message);
    }
  };

  const handleToggleStaff = async (id: string, isActive: boolean) => {
    await apiRequest(`/api/staff/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: !isActive }),
    });
    loadAll();
  };

  const handleAddLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    const todayIso = new Date().toISOString().slice(0, 10);
    if (!leaveDate || leaveDate < todayIso) {
      setStatusMsg('Leave date must be today or in the future.');
      return;
    }
    if (leaveReason.trim().length < 2) {
      setStatusMsg('Leave reason must be at least 2 characters.');
      return;
    }
    try {
      await apiRequest('/api/clinic/leaves', {
        method: 'POST',
        body: JSON.stringify({ leaveDate, isFullDay: true, reason: leaveReason.trim() }),
      });
      setLeaveDate('');
      setLeaveReason('');
      setStatusMsg('Holiday / leave added.');
      loadAll();
    } catch (apiErr) {
      setStatusMsg((apiErr as Error).message);
    }
  };

  const handleDoctorReply = async (convId: string) => {
    const replyBody = (doctorReplies[convId] || '').trim();
    if (!replyBody) return;
    const res = await apiRequest<{ sent: boolean; error?: string }>(
      `/api/email/conversations/${convId}/reply`,
      {
        method: 'POST',
        body: JSON.stringify({ replyBody }),
      }
    );
    setDoctorReplies((prev) => ({ ...prev, [convId]: '' }));
    setStatusMsg(res.sent ? 'Doctor reply sent via SendGrid!' : `Reply saved (${res.error || 'send failed'}).`);
    loadAll();
  };

  const handleDeleteConversation = async (convId: string) => {
    await apiRequest(`/api/email/conversations/${convId}`, { method: 'DELETE' });
    setStatusMsg('Email conversation deleted.');
    loadAll();
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-slate-900 text-white px-4 sm:px-6 py-3 sm:py-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-bold text-base sm:text-lg">MediFlow AI — Doctor Admin Portal</h1>
          <p className="text-xs text-slate-300">
            Signed in as {user?.fullName} ({user?.userId})
          </p>
        </div>
        <button
          onClick={logout}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium"
        >
          <LogOut className="w-3.5 h-3.5" /> Logout
        </button>
      </header>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 sm:py-6">
        <div className="flex flex-wrap gap-2 mb-6">
          {(
            [
              ['ANALYTICS', 'Analytics & AI', BarChart3],
              ['APPOINTMENTS', 'Appointments & Video', Calendar],
              ['QUEUE', 'Smart Queue', Users],
              ['EMAILS', 'Patient Emails', Mail],
              ['AVAILABILITY', 'Leaves & Hours', Clock],
              ['STAFF', 'Receptionist Staff', Shield],
            ] as const
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`inline-flex items-center gap-1.5 px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg text-xs sm:text-sm font-medium ${
                tab === key
                  ? 'bg-teal-600 text-white'
                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> {label}
            </button>
          ))}
        </div>

        {statusMsg && (
          <div className="mb-4 p-3 rounded-lg bg-teal-50 border border-teal-200 text-sm text-teal-800">
            {statusMsg}
          </div>
        )}

        {tab === 'ANALYTICS' && metrics && (
          <div className="space-y-6">
            {/* AI Executive Summary Banner */}
            <div className="bg-gradient-to-r from-slate-900 via-teal-900 to-slate-900 text-white p-6 rounded-2xl shadow-sm">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-2 text-teal-300 text-xs font-semibold uppercase tracking-wider">
                  <Sparkles className="w-4 h-4" />
                  <span>AI Clinic Executive Summary</span>
                </div>
                <button
                  onClick={() => loadAll(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium text-white"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Refresh
                </button>
              </div>
              <p className="mt-3 text-sm sm:text-base text-slate-100 leading-relaxed">{aiSummary}</p>
            </div>

            {/* KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
              {[
                ['Today Visits', metrics.dailyAppointments, 'text-teal-700'],
                ['Last 7 Days', metrics.weeklyAppointments, 'text-slate-900'],
                ['Last 30 Days', metrics.monthlyAppointments, 'text-slate-900'],
                ['Total Patients', metrics.totalPatients, 'text-indigo-700'],
                ['Avg Queue Wait', `${metrics.avgQueueWaitMinutes}m`, 'text-amber-700'],
                ['Email Delivery', `${metrics.notificationDeliveryRate}%`, 'text-emerald-700'],
              ].map(([label, val, color]) => (
                <div key={String(label)} className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
                  <p className="text-xs font-medium text-slate-500">{label}</p>
                  <p className={`text-2xl font-bold mt-1 ${color}`}>{val}</p>
                </div>
              ))}
            </div>

            {/* Visual Charts */}
            <div className="grid lg:grid-cols-2 gap-6">
              {/* 7-Day Trend Bar Chart */}
              <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-xs">
                <h2 className="font-semibold text-slate-900 text-sm mb-4">
                  7-Day Appointment Trend
                </h2>
                <div className="h-44 flex items-end gap-3 pt-4">
                  {(() => {
                    const maxCount = Math.max(1, ...(metrics.dailyTrend || []).map((d) => d.count));
                    return (metrics.dailyTrend || []).map((d) => {
                      const heightPct = Math.max(10, Math.round((d.count / maxCount) * 100));
                      return (
                        <div key={d.date} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                          <span className="text-xs font-semibold text-slate-700">{d.count}</span>
                          <div
                            className="w-full max-w-[36px] rounded-t-md bg-teal-600 transition-all"
                            style={{ height: `${heightPct}%` }}
                            title={`${d.date}: ${d.count} appointments`}
                          />
                          <span className="text-[11px] text-slate-500">{d.label}</span>
                        </div>
                      );
                    });
                  })()}
                </div>
              </div>

              {/* Status & Consultation Mode Breakdown */}
              <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-xs space-y-5">
                <h2 className="font-semibold text-slate-900 text-sm">
                  Appointment Status & Consultation Mode
                </h2>

                <div className="space-y-3">
                  {(() => {
                    const total = Math.max(
                      1,
                      metrics.completedAppointments +
                        metrics.confirmedAppointments +
                        metrics.checkedInAppointments +
                        metrics.cancelledAppointments
                    );
                    const rows = [
                      ['Completed', metrics.completedAppointments, 'bg-emerald-500'],
                      ['Confirmed', metrics.confirmedAppointments, 'bg-teal-600'],
                      ['Checked-In', metrics.checkedInAppointments, 'bg-amber-500'],
                      ['Cancelled', metrics.cancelledAppointments, 'bg-rose-500'],
                    ] as const;
                    return rows.map(([label, count, barColor]) => (
                      <div key={label} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="text-slate-600 font-medium">{label}</span>
                          <span className="font-semibold text-slate-900">{count}</span>
                        </div>
                        <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full ${barColor} rounded-full`}
                            style={{ width: `${Math.round((count / total) * 100)}%` }}
                          />
                        </div>
                      </div>
                    ));
                  })()}
                </div>

                <div className="pt-3 border-t border-slate-100 grid grid-cols-2 gap-3 text-xs">
                  <div className="bg-slate-50 p-3 rounded-lg">
                    <span className="text-slate-500 block">In-Person Visits</span>
                    <span className="text-lg font-bold text-slate-900">
                      {metrics.inPersonAppointments}
                    </span>
                  </div>
                  <div className="bg-indigo-50 p-3 rounded-lg">
                    <span className="text-indigo-700 block">Video Consultations</span>
                    <span className="text-lg font-bold text-indigo-900">
                      {metrics.videoAppointments}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'APPOINTMENTS' && (
          <div className="space-y-4">
            {/* Today's Morning & Day Schedule Summary */}
            {(() => {
              const todayStr = new Date().toISOString().slice(0, 10);
              const todayDow = new Date().getUTCDay();
              const todayShift = schedule.find((s) => s.dayOfWeek === todayDow);
              const todaysAppts = appointments
                .filter((a) => a.appointmentDate.slice(0, 10) === todayStr && a.status !== 'CANCELLED')
                .sort((a, b) => a.startTime.localeCompare(b.startTime));

              return (
                <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-semibold text-slate-900 text-sm flex items-center gap-2">
                        <Clock className="w-4 h-4 text-teal-600" /> Today&apos;s Schedule ({todayStr})
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {todayShift?.isWorkingDay
                          ? `Shift: ${todayShift.startTime} – ${todayShift.endTime}${
                              todayShift.breakStartTime && todayShift.breakEndTime
                                ? ` · Break: ${todayShift.breakStartTime} – ${todayShift.breakEndTime}`
                                : ''
                            }`
                          : 'Off Day / No regular shift'}
                      </p>
                    </div>
                    <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-teal-50 text-teal-700 border border-teal-200">
                      {todaysAppts.length} appointment{todaysAppts.length === 1 ? '' : 's'} today
                    </span>
                  </div>
                  {todaysAppts.length === 0 ? (
                    <p className="text-xs text-slate-500">No appointments scheduled for today yet.</p>
                  ) : (
                    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {todaysAppts.map((a) => (
                        <div
                          key={a.id}
                          className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 flex items-start justify-between gap-2 text-xs"
                        >
                          <div>
                            <p className="font-bold text-teal-700">
                              {a.startTime}{a.endTime ? ` – ${a.endTime}` : ''}
                            </p>
                            <p className="font-semibold text-slate-900 mt-0.5">{a.patient.fullName}</p>
                            <p className="text-slate-500">{a.type} · {a.status}</p>
                            {a.reason && <p className="text-slate-600 mt-0.5 line-clamp-1">{a.reason}</p>}
                          </div>
                          <button
                            type="button"
                            onClick={() => openPatientHistory(a.patient.id)}
                            className="px-2 py-1 rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 shrink-0"
                          >
                            History
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}

            <div className="flex justify-between items-center bg-white px-4 py-3 rounded-xl border border-slate-200">
              <p className="text-xs text-slate-500">
                Completed &amp; cancelled appointments auto-hide after 10 minutes (saved permanently in DB).
              </p>
              <button
                type="button"
                onClick={() => setShowArchived((v) => !v)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                {showArchived ? 'Hide Old Completed' : 'Show Full DB History'}
              </button>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Ref</th>
                    <th className="px-4 py-3">Patient</th>
                    <th className="px-4 py-3">Date & Time</th>
                    <th className="px-4 py-3">Mode</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {appointments.map((a) => (
                    <tr key={a.id}>
                      <td className="px-4 py-3 font-mono text-xs">{a.bookingReference}</td>
                      <td className="px-4 py-3">{a.patient.fullName}</td>
                      <td className="px-4 py-3">
                        {a.appointmentDate.slice(0, 10)} · {a.startTime}
                      </td>
                      <td className="px-4 py-3">{a.type}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-block px-2.5 py-0.5 rounded-full border text-xs font-medium ${statusBadgeClass(a.status)}`}>
                          {a.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 flex flex-wrap gap-2">
                        {a.type === 'VIDEO' && a.videoSession && a.status !== 'COMPLETED' && a.status !== 'CANCELLED' && (
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const res = await apiRequest<{ jitsiUrl: string; patientNotified: boolean }>(
                                  `/api/video/doctor/${a.id}/start`,
                                  { method: 'POST' }
                                );
                                setStatusMsg(
                                  res.patientNotified
                                    ? `Video room started — join link emailed to ${a.patient.fullName}!`
                                    : 'Video room started.'
                                );
                                window.open(res.jitsiUrl, '_blank', 'noopener,noreferrer');
                                loadAll();
                              } catch (err) {
                                setStatusMsg((err as Error).message);
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-indigo-600 text-white text-xs hover:bg-indigo-700"
                          >
                            <Video className="w-3 h-3" /> Join Video & Notify Patient
                          </button>
                        )}
                        {(a.status === 'CONFIRMED' || a.status === 'CHECKED_IN' || a.status === 'IN_PROGRESS') && (
                          <button
                            type="button"
                            onClick={async () => {
                              await apiRequest(`/api/appointments/${a.id}/status`, {
                                method: 'PATCH',
                                body: JSON.stringify({ status: 'COMPLETED' }),
                              });
                              setStatusMsg(`Marked ${a.bookingReference} as COMPLETED (will auto-hide in 10 mins).`);
                              loadAll();
                            }}
                            className="px-2.5 py-1 rounded bg-emerald-600 text-white text-xs hover:bg-emerald-700"
                          >
                            Mark Complete
                          </button>
                        )}
                        {a.status !== 'CANCELLED' && (
                          <button
                            type="button"
                            onClick={() => openRxModal(a)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-teal-600 text-white text-xs hover:bg-teal-700"
                          >
                            <FileText className="w-3 h-3" /> {a.consultation ? 'Edit Rx' : 'Write Rx'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openPatientHistory(a.patient.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 text-slate-700 text-xs hover:bg-slate-50"
                        >
                          <History className="w-3 h-3" /> History
                        </button>
                        {a.consultation && (
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await downloadFile(
                                  `/api/consultations/${a.id}/prescription.pdf`,
                                  `prescription-${a.bookingReference}.pdf`
                                );
                              } catch (err) {
                                setStatusMsg((err as Error).message);
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-teal-600 text-teal-700 text-xs hover:bg-teal-50"
                          >
                            <Download className="w-3 h-3" /> e-Rx PDF
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'QUEUE' && (
          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <div className="flex justify-between items-center">
              <h2 className="font-semibold text-slate-900">Today&apos;s Waiting Queue</h2>
              <button
                onClick={handleCallNext}
                className="px-4 py-2 rounded-lg bg-teal-600 text-white text-sm font-medium hover:bg-teal-700"
              >
                Call Next Patient
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {queue.map((q) => (
                <div key={q.id} className="py-3 flex justify-between items-center text-sm">
                  <div>
                    <span className="font-mono font-bold text-teal-700 mr-3">{q.tokenDisplay}</span>
                    <span className="font-medium">{q.patient.fullName}</span>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-slate-100 text-xs font-medium">
                    {q.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'EMAILS' && (
          <div className="space-y-4">
            <div className="flex flex-wrap justify-between items-center gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
              <div>
                <h2 className="font-semibold text-slate-900 text-sm">Patient Emails (Doctor-Only Replies)</h2>
                <p className="text-xs text-slate-500">Read incoming patient emails and reply directly as the Doctor.</p>
              </div>
              <button
                onClick={async () => {
                  try {
                    const res = await apiRequest<{ imported: number; skipped: number }>(
                      '/api/email/sync-inbox',
                      { method: 'POST' }
                    );
                    setStatusMsg(`Gmail synced: ${res.imported} new email(s) imported.`);
                    loadAll();
                  } catch (err) {
                    setStatusMsg((err as Error).message);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Sync Gmail Inbox
              </button>
            </div>
            {conversations.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
                No patient emails yet. Click &ldquo;Sync Gmail Inbox&rdquo; to check for new clinic emails.
              </div>
            ) : (
              conversations.map((conv) => (
                <div key={conv.id} className="bg-white rounded-xl border border-slate-200 p-5 space-y-3 shadow-xs">
                  <div className="flex justify-between items-start gap-4">
                    <div>
                      <h3 className="font-semibold text-sm text-slate-900">{conv.subject}</h3>
                      <p className="text-xs text-slate-500">
                        From: {conv.senderEmail}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`text-xs font-medium px-2.5 py-0.5 rounded-full border ${statusBadgeClass(conv.status)}`}>
                        {conv.status}
                      </span>
                      <button
                        onClick={() => handleDeleteConversation(conv.id)}
                        title="Delete email conversation"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-red-200 text-red-600 hover:bg-red-50 text-xs font-medium"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Delete
                      </button>
                    </div>
                  </div>
                  {conv.messages.map((m) => (
                    <div
                      key={m.id}
                      className={`text-sm p-3 rounded-lg ${
                        m.direction === 'OUTBOUND'
                          ? 'bg-teal-50 border border-teal-200 text-teal-900'
                          : 'bg-slate-50 border border-slate-200/60 text-slate-700'
                      }`}
                    >
                      <span className="block text-[11px] font-semibold uppercase tracking-wide mb-1 opacity-70">
                        {m.direction === 'OUTBOUND' ? 'Doctor Reply' : 'Patient Email'}
                      </span>
                      <p className="whitespace-pre-line">{m.bodyText}</p>
                    </div>
                  ))}

                  {/* Direct Doctor Reply Box */}
                  <div className="pt-2 border-t border-slate-100 space-y-2">
                    <label className="block text-xs font-semibold text-slate-700">
                      Doctor Direct Reply (to {conv.senderEmail})
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-start">
                      <textarea
                        rows={2}
                        value={doctorReplies[conv.id] || ''}
                        onChange={(e) =>
                          setDoctorReplies((prev) => ({ ...prev, [conv.id]: e.target.value }))
                        }
                        placeholder="Write your clinical or personal reply here..."
                        className="w-full sm:flex-1 px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                      />
                      <button
                        type="button"
                        disabled={!(doctorReplies[conv.id] || '').trim()}
                        onClick={() => handleDoctorReply(conv.id)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-40"
                      >
                        <Send className="w-3.5 h-3.5" /> Send Reply
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'AVAILABILITY' && (
          <div className="space-y-6">
            {/* Weekly Working Hours Editor */}
            <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-semibold text-slate-900 text-base">My Weekly Schedule</h2>
                  <p className="text-xs text-slate-500">
                    Customize your working hours and break timings. Patients will only see slots within these hours.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={savingSchedule}
                  onClick={handleSaveSchedule}
                  className="px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-medium hover:bg-teal-700 disabled:opacity-50"
                >
                  {savingSchedule ? 'Saving...' : 'Save Weekly Schedule'}
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
                    <tr>
                      <th className="px-3 py-2">Day</th>
                      <th className="px-3 py-2">Working</th>
                      <th className="px-3 py-2">Start</th>
                      <th className="px-3 py-2">End</th>
                      <th className="px-3 py-2">Break Start</th>
                      <th className="px-3 py-2">Break End</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {schedule.map((day, idx) => (
                      <tr key={day.dayOfWeek}>
                        <td className="px-3 py-2 font-medium text-slate-900">{DAY_NAMES[day.dayOfWeek]}</td>
                        <td className="px-3 py-2">
                          <input
                            type="checkbox"
                            checked={day.isWorkingDay}
                            onChange={(e) => {
                              const next = [...schedule];
                              next[idx] = { ...day, isWorkingDay: e.target.checked };
                              setSchedule(next);
                            }}
                          />
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="time"
                            disabled={!day.isWorkingDay}
                            value={day.startTime}
                            onChange={(e) => {
                              const next = [...schedule];
                              next[idx] = { ...day, startTime: e.target.value };
                              setSchedule(next);
                            }}
                            className="px-2 py-1 border border-slate-300 rounded disabled:opacity-40"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="time"
                            disabled={!day.isWorkingDay}
                            value={day.endTime}
                            onChange={(e) => {
                              const next = [...schedule];
                              next[idx] = { ...day, endTime: e.target.value };
                              setSchedule(next);
                            }}
                            className="px-2 py-1 border border-slate-300 rounded disabled:opacity-40"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="time"
                            disabled={!day.isWorkingDay}
                            value={day.breakStartTime || ''}
                            onChange={(e) => {
                              const next = [...schedule];
                              next[idx] = { ...day, breakStartTime: e.target.value || null };
                              setSchedule(next);
                            }}
                            className="px-2 py-1 border border-slate-300 rounded disabled:opacity-40"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="time"
                            disabled={!day.isWorkingDay}
                            value={day.breakEndTime || ''}
                            onChange={(e) => {
                              const next = [...schedule];
                              next[idx] = { ...day, breakEndTime: e.target.value || null };
                              setSchedule(next);
                            }}
                            className="px-2 py-1 border border-slate-300 rounded disabled:opacity-40"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-6">
            <form onSubmit={handleAddLeave} className="flex flex-wrap gap-3 items-end">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Leave Date</label>
                <input
                  required
                  type="date"
                  value={leaveDate}
                  onChange={(e) => setLeaveDate(e.target.value)}
                  className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <div className="flex-1 min-w-[200px]">
                <label className="block text-xs font-medium text-slate-600 mb-1">Reason</label>
                <input
                  required
                  type="text"
                  value={leaveReason}
                  onChange={(e) => setLeaveReason(e.target.value)}
                  placeholder="Medical Conference / Public Holiday"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-teal-600 text-white text-sm font-medium"
              >
                Add Holiday / Leave
              </button>
            </form>

              <div className="divide-y divide-slate-100 text-sm">
                {leaves.map((l) => (
                  <div key={l.id} className="py-2.5 flex justify-between">
                    <span>
                      <strong>{l.leaveDate.slice(0, 10)}</strong> — {l.reason}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'STAFF' && (
          <div className="space-y-6">
            <form
              onSubmit={handleCreateReceptionist}
              className="bg-white p-6 rounded-xl border border-slate-200 grid sm:grid-cols-4 gap-3 items-end"
            >
              <div>
                <label className="block text-xs font-medium mb-1">Receptionist User ID</label>
                <input
                  required
                  value={recUserId}
                  onChange={(e) => setRecUserId(e.target.value)}
                  placeholder="REC-001"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Full Name</label>
                <input
                  required
                  value={recName}
                  onChange={(e) => setRecName(e.target.value)}
                  placeholder="Anita Verma"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Temporary Password</label>
                <input
                  required
                  type="password"
                  value={recPassword}
                  onChange={(e) => setRecPassword(e.target.value)}
                  placeholder="Min 8 chars"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <button
                type="submit"
                className="py-2 px-4 rounded-lg bg-slate-900 text-white text-sm font-medium"
              >
                Create Receptionist
              </button>
            </form>

            <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm text-left">
                <thead className="bg-slate-50 border-b text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">User ID</th>
                    <th className="px-4 py-3">Name</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {staff.map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-3 font-mono">{s.userId}</td>
                      <td className="px-4 py-3">{s.fullName}</td>
                      <td className="px-4 py-3">{s.role}</td>
                      <td className="px-4 py-3">{s.isActive ? 'Active' : 'Inactive'}</td>
                      <td className="px-4 py-3">
                        {s.role === 'RECEPTIONIST' && (
                          <button
                            onClick={() => handleToggleStaff(s.id, s.isActive)}
                            className="px-3 py-1 rounded border border-slate-300 text-xs"
                          >
                            {s.isActive ? 'Deactivate' : 'Activate'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {historyModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-start justify-between border-b border-slate-200 pb-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Patient Medical History</h2>
                {historyData?.patient && (
                  <p className="text-xs text-slate-500 mt-0.5">
                    {historyData.patient.fullName} · {historyData.patient.publicRef} · {historyData.patient.phone} ·{' '}
                    <strong>{historyData.appointments.length} total visit(s)</strong>
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setHistoryModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {historyLoading ? (
              <p className="text-sm text-slate-500 py-8 text-center">Loading patient records...</p>
            ) : !historyData || (historyData.consultations.length === 0 && historyData.appointments.length === 0) ? (
              <p className="text-sm text-slate-500 py-6 text-center">
                No past visit or consultation records found for this patient yet.
              </p>
            ) : (
              <div className="space-y-4">
                {historyData.consultations.length > 0 && (
                  <div className="flex items-center justify-between bg-indigo-50/70 border border-indigo-200 rounded-lg p-3">
                    <div className="text-xs text-indigo-900">
                      <span className="font-semibold">AI Clinical Brief</span> — Summarize all {historyData.consultations.length} consultation(s) in 1 click.
                    </div>
                    <button
                      type="button"
                      disabled={historySummarizing}
                      onClick={handleSummarizeHistory}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 disabled:opacity-50 shrink-0"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      {historySummarizing ? 'Summarizing...' : 'AI Summarize History'}
                    </button>
                  </div>
                )}

                {historyAiSummary && (
                  <div className="bg-teal-50/70 border border-teal-200 rounded-lg p-3.5 text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">
                    <p className="font-semibold text-teal-800 mb-1 flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5" /> Patient History Summary
                    </p>
                    {historyAiSummary}
                  </div>
                )}

                <div className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Consultations &amp; Prescriptions ({historyData.consultations.length})
                  </h3>
                  {historyData.consultations.length === 0 ? (
                    <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-3">
                      No e-Prescriptions saved yet for this patient.
                    </p>
                  ) : (
                    historyData.consultations.map((c) => (
                      <div key={c.id} className="border border-slate-200 rounded-lg p-4 bg-slate-50/70 space-y-1.5 text-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="font-semibold text-slate-900">
                              {c.appointment.appointmentDate.slice(0, 10)} · {c.appointment.startTime}
                            </span>
                            <span className="text-xs text-slate-500 ml-2">
                              ({c.appointment.bookingReference})
                              {c.doctor ? ` · Dr. ${c.doctor.fullName}` : ''}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              downloadFile(
                                `/api/consultations/${c.appointmentId}/prescription.pdf`,
                                `prescription-${c.appointment.bookingReference}.pdf`
                              ).catch((err) => setStatusMsg((err as Error).message))
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-teal-600 text-teal-700 text-xs hover:bg-teal-50"
                          >
                            <Download className="w-3 h-3" /> e-Rx PDF
                          </button>
                        </div>
                        <p><strong>Problem:</strong> {c.chiefComplaint}</p>
                        {c.diagnosis && <p><strong>Diagnosis:</strong> {c.diagnosis}</p>}
                        {c.prescription && (
                          <pre className="whitespace-pre-wrap font-mono text-xs bg-white border border-slate-200 rounded p-2 text-slate-800">
                            {c.prescription}
                          </pre>
                        )}
                        {c.clinicalNotes && <p className="text-xs text-slate-600"><strong>Notes:</strong> {c.clinicalNotes}</p>}
                        {c.followUpDate && (
                          <p className="text-xs font-medium text-teal-700">Follow-up: {c.followUpDate.slice(0, 10)}</p>
                        )}
                      </div>
                    ))
                  )}
                </div>

                {historyData.appointments.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-slate-200">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      All Appointments / Visit Log ({historyData.appointments.length})
                    </h3>
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg bg-white text-xs">
                      {historyData.appointments.map((apt) => (
                        <div key={apt.id} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="font-semibold text-slate-900">
                              {apt.appointmentDate.slice(0, 10)} · {apt.startTime}
                            </span>
                            <span className="text-slate-500 ml-2 font-mono">{apt.bookingReference}</span>
                            {apt.reason && <span className="text-slate-600 ml-2">— {apt.reason}</span>}
                          </div>
                          <span className={`px-2 py-0.5 rounded-full border text-[11px] font-medium ${statusBadgeClass(apt.status)}`}>
                            {apt.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {rxAppointment && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-start justify-between border-b border-slate-200 pb-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Consultation & e-Prescription</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {rxAppointment.patient.fullName} · {rxAppointment.bookingReference} · {rxAppointment.appointmentDate.slice(0, 10)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRxAppointment(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {rxLoading ? (
              <p className="text-sm text-slate-500 py-8 text-center">Loading consultation...</p>
            ) : (
              <div className="space-y-3 text-sm">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Chief Complaint *</label>
                  <input
                    type="text"
                    required
                    value={rxChiefComplaint}
                    onChange={(e) => setRxChiefComplaint(e.target.value)}
                    placeholder="e.g. Fever and sore throat for 3 days"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Diagnosis</label>
                  <input
                    type="text"
                    value={rxDiagnosis}
                    onChange={(e) => setRxDiagnosis(e.target.value)}
                    placeholder="e.g. Acute Viral Pharyngitis"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Rx (Prescription / Medicines)</label>
                  <textarea
                    rows={4}
                    value={rxPrescription}
                    onChange={(e) => setRxPrescription(e.target.value)}
                    placeholder={"1. Tab. Paracetamol 500mg - 1 tab SOS for fever (max 3/day)\n2. Warm saline gargles - 3 times daily for 5 days"}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Clinical Notes & Advice *</label>
                  <textarea
                    rows={3}
                    required
                    value={rxClinicalNotes}
                    onChange={(e) => setRxClinicalNotes(e.target.value)}
                    placeholder="Rest, adequate hydration, avoid cold drinks..."
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Follow-up Date</label>
                  <input
                    type="date"
                    value={rxFollowUpDate}
                    onChange={(e) => setRxFollowUpDate(e.target.value)}
                    className="px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => setRxAppointment(null)}
                    className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={rxSaving || rxChiefComplaint.trim().length < 2}
                    onClick={() => handleSaveConsultation(false)}
                    className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-40"
                  >
                    Save Consultation
                  </button>
                  <button
                    type="button"
                    disabled={rxSaving || rxChiefComplaint.trim().length < 2}
                    onClick={() => handleSaveConsultation(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-medium hover:bg-teal-700 disabled:opacity-40"
                  >
                    <Download className="w-3.5 h-3.5" /> Save & Download e-Rx PDF
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
