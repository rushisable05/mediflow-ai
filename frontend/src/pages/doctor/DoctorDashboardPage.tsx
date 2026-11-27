import { useEffect, useState } from 'react';
import { LogOut, Users, Calendar, BarChart3, Mail, Clock, Shield, Video } from 'lucide-react';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../context/AuthContext';

type Tab = 'ANALYTICS' | 'APPOINTMENTS' | 'QUEUE' | 'EMAILS' | 'AVAILABILITY' | 'STAFF';

interface Metrics {
  dailyAppointments: number;
  weeklyAppointments: number;
  monthlyAppointments: number;
  totalPatients: number;
  completedAppointments: number;
  cancelledAppointments: number;
  avgQueueWaitMinutes: number;
  notificationDeliveryRate: number;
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

  const loadAll = async () => {
    const results = await Promise.allSettled([
      apiRequest<{ metrics: Metrics; summary: string }>('/api/analytics/ai-summary'),
      apiRequest<{ appointments: AppointmentItem[] }>('/api/appointments'),
      apiRequest<{ entries: QueueItem[] }>('/api/queue/today'),
      apiRequest<{ staff: StaffItem[] }>('/api/staff'),
      apiRequest<{ leaves: LeaveItem[] }>('/api/clinic/leaves'),
      apiRequest<{ conversations: EmailConv[] }>('/api/email/conversations'),
    ]);

    if (results[0].status === 'fulfilled') {
      setMetrics(results[0].value.metrics);
      setAiSummary(results[0].value.summary);
    }
    if (results[1].status === 'fulfilled') setAppointments(results[1].value.appointments);
    if (results[2].status === 'fulfilled') setQueue(results[2].value.entries);
    if (results[3].status === 'fulfilled') setStaff(results[3].value.staff);
    if (results[4].status === 'fulfilled') setLeaves(results[4].value.leaves);
    if (results[5].status === 'fulfilled') setConversations(results[5].value.conversations);

    const firstRejected = results.find((r) => r.status === 'rejected') as
      | PromiseRejectedResult
      | undefined;
    if (firstRejected) {
      setStatusMsg((firstRejected.reason as Error).message);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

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
    await apiRequest('/api/staff/receptionists', {
      method: 'POST',
      body: JSON.stringify({
        userId: recUserId,
        fullName: recName,
        temporaryPassword: recPassword,
      }),
    });
    setRecUserId('');
    setRecName('');
    setRecPassword('');
    setStatusMsg('Receptionist account created.');
    loadAll();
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
    await apiRequest('/api/clinic/leaves', {
      method: 'POST',
      body: JSON.stringify({ leaveDate, isFullDay: true, reason: leaveReason }),
    });
    setLeaveDate('');
    setLeaveReason('');
    loadAll();
  };

  const handleReviewDraft = async (draftId: string, action: 'APPROVE' | 'REJECT') => {
    await apiRequest(`/api/email/ai-drafts/${draftId}/review`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    });
    setStatusMsg(`AI Draft ${action === 'APPROVE' ? 'approved & sent' : 'rejected'}.`);
    loadAll();
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between">
        <div>
          <h1 className="font-bold text-lg">MediFlow AI — Doctor Admin Portal</h1>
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

      <div className="max-w-7xl mx-auto px-6 py-6">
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
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium ${
                tab === key
                  ? 'bg-teal-600 text-white'
                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-4 h-4" /> {label}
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
            <div className="grid sm:grid-cols-4 gap-4">
              {[
                ['Today Appointments', metrics.dailyAppointments],
                ['Monthly Appointments', metrics.monthlyAppointments],
                ['Total Patients', metrics.totalPatients],
                ['Delivery Rate', `${metrics.notificationDeliveryRate}%`],
              ].map(([label, val]) => (
                <div key={String(label)} className="bg-white p-5 rounded-xl border border-slate-200">
                  <p className="text-xs text-slate-500">{label}</p>
                  <p className="text-2xl font-bold text-slate-900 mt-1">{val}</p>
                </div>
              ))}
            </div>
            <div className="bg-white p-6 rounded-xl border border-slate-200">
              <h2 className="font-semibold text-slate-900 mb-2">AI Executive Summary</h2>
              <p className="text-sm text-slate-700 leading-relaxed">{aiSummary}</p>
            </div>
          </div>
        )}

        {tab === 'APPOINTMENTS' && (
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <table className="w-full text-sm text-left">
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
                    <td className="px-4 py-3 flex gap-2">
                      {a.type === 'VIDEO' && a.videoSession && (
                        <a
                          href={`https://meet.jit.si/${a.videoSession.roomName}#config.disableRecord=true`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-indigo-600 text-white text-xs"
                        >
                          <Video className="w-3 h-3" /> Join Video
                        </a>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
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
            {conversations.map((conv) => (
              <div key={conv.id} className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
                <div className="flex justify-between">
                  <div>
                    <h3 className="font-semibold text-sm">{conv.subject}</h3>
                    <p className="text-xs text-slate-500">
                      From: {conv.senderEmail} · Category: {conv.category}
                    </p>
                  </div>
                  <span className="text-xs font-medium px-2.5 py-1 rounded bg-slate-100 h-fit">
                    {conv.status}
                  </span>
                </div>
                {conv.messages.map((m) => (
                  <div key={m.id} className="text-sm text-slate-700 bg-slate-50 p-3 rounded-lg">
                    <p>{m.bodyText}</p>
                    {m.aiReplyLogs.map((draft) => (
                      <div key={draft.id} className="mt-3 pt-3 border-t border-slate-200">
                        <p className="text-xs font-semibold text-teal-700 mb-1">
                          AI Draft ({draft.approvalStatus} · {draft.urgency})
                        </p>
                        <p className="text-xs text-slate-600">{draft.draftBody}</p>
                        {draft.approvalStatus === 'PENDING' && (
                          <div className="mt-2 flex gap-2">
                            <button
                              onClick={() => handleReviewDraft(draft.id, 'APPROVE')}
                              className="px-3 py-1 rounded bg-teal-600 text-white text-xs"
                            >
                              Approve & Send
                            </button>
                            <button
                              onClick={() => handleReviewDraft(draft.id, 'REJECT')}
                              className="px-3 py-1 rounded border border-red-300 text-red-700 text-xs"
                            >
                              Reject
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            ))}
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

            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <table className="w-full text-sm text-left">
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
