import { useEffect, useState } from 'react';
import { LogOut, Users, Calendar, BarChart3, Mail, Clock, Shield, Video, Sparkles, RefreshCw, Trash2, Send } from 'lucide-react';
import { apiRequest } from '../../api/client';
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
  type: string;
  status: string;
  patient: { id: string; fullName: string; phone: string; email: string };
  videoSession?: { roomName: string; status: string } | null;
}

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
    aiReplyLogs: Array<{
      id: string;
      approvalStatus: string;
      draftBody: string;
      urgency: string;
    }>;
  }>;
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

  const loadAll = async () => {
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

    // Fetch AI summary and remaining tabs independently
    apiRequest<{ metrics: Metrics; summary: string }>('/api/analytics/ai-summary')
      .then((res) => {
        setMetrics(res.metrics);
        setAiSummary(res.summary);
      })
      .catch(() => undefined);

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

    apiRequest<{ leaves: LeaveItem[] }>('/api/clinic/leaves')
      .then((res) => setLeaves(res.leaves))
      .catch(() => undefined);

    apiRequest<{ conversations: EmailConv[] }>('/api/email/conversations')
      .then((res) => setConversations(res.conversations))
      .catch(() => undefined);
  };

  useEffect(() => {
    loadAll();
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

  const handleReviewDraft = async (draftId: string, action: 'APPROVE' | 'REJECT', editedBody?: string) => {
    await apiRequest(`/api/email/ai-drafts/${draftId}/review`, {
      method: 'POST',
      body: JSON.stringify({ action, editedBody }),
    });
    setStatusMsg(`AI Draft ${action === 'APPROVE' ? 'approved & sent' : 'rejected'}.`);
    loadAll();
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
              ['EMAILS', 'Email AI Approvals', Mail],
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
                  onClick={loadAll}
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
          <div className="space-y-3">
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
                      <td className="px-4 py-3 font-medium">{a.status}</td>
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
            <div className="flex justify-between items-center bg-white p-4 rounded-xl border border-slate-200">
              <div>
                <h2 className="font-semibold text-slate-900 text-sm">Patient Email Support & AI Approvals</h2>
                <p className="text-xs text-slate-500">Sync unread emails from your configured Gmail inbox or review AI drafts.</p>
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
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Sync Gmail Inbox
              </button>
            </div>
            {conversations.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
                No email conversations yet. Click &ldquo;Sync Gmail Inbox&rdquo; or receive a patient email.
              </div>
            ) : (
              conversations.map((conv) => (
                <div key={conv.id} className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
                  <div className="flex justify-between items-start gap-4">
                    <div>
                      <h3 className="font-semibold text-sm text-slate-900">{conv.subject}</h3>
                      <p className="text-xs text-slate-500">
                        From: {conv.senderEmail} · Category: {conv.category}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium px-2.5 py-1 rounded bg-slate-100 h-fit">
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
                          : 'bg-slate-50 text-slate-700'
                      }`}
                    >
                      <span className="block text-[11px] font-semibold uppercase tracking-wide mb-1 opacity-70">
                        {m.direction === 'OUTBOUND' ? 'Clinic / Doctor Reply' : 'Patient Email'}
                      </span>
                      <p>{m.bodyText}</p>
                      {m.aiReplyLogs.map((draft) => (
                        <div key={draft.id} className="mt-3 pt-3 border-t border-slate-200">
                          <p className="text-xs font-semibold text-teal-700 mb-1">
                            AI Suggested Draft ({draft.approvalStatus} · {draft.urgency})
                          </p>
                          <p className="text-xs text-slate-600">{draft.draftBody}</p>
                          {draft.approvalStatus === 'PENDING' && (
                            <div className="mt-2 flex flex-wrap gap-2">
                              <button
                                onClick={() => handleReviewDraft(draft.id, 'APPROVE')}
                                className="px-3 py-1 rounded bg-teal-600 text-white text-xs font-medium hover:bg-teal-700"
                              >
                                Approve & Send AI Draft
                              </button>
                              <button
                                onClick={() =>
                                  setDoctorReplies((prev) => ({
                                    ...prev,
                                    [conv.id]: draft.draftBody,
                                  }))
                                }
                                className="px-3 py-1 rounded border border-slate-300 text-slate-700 text-xs hover:bg-slate-100"
                              >
                                Copy to Doctor Box
                              </button>
                              <button
                                onClick={() => handleReviewDraft(draft.id, 'REJECT')}
                                className="px-3 py-1 rounded border border-red-300 text-red-700 text-xs hover:bg-red-50"
                              >
                                Reject
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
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
    </div>
  );
}
