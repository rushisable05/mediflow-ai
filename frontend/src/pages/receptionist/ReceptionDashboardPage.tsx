import { useEffect, useState } from 'react';
import { LogOut, Calendar, Users, UserPlus, Bell } from 'lucide-react';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { validateEmail, validateFullName, validatePhone } from '../../utils/validation';

type Tab = 'APPOINTMENTS' | 'QUEUE' | 'WALKIN' | 'NOTIFICATIONS';

interface AppointmentItem {
  id: string;
  bookingReference: string;
  appointmentDate: string;
  startTime: string;
  status: string;
  patient: { id: string; fullName: string; phone: string };
}

interface QueueItem {
  id: string;
  tokenDisplay: string;
  status: string;
  position: number;
  estimatedWaitMinutes: number;
  patient: { fullName: string; phone: string };
}

interface NotificationItem {
  id: string;
  channel: string;
  eventType: string;
  status: string;
  patient: { fullName: string };
}

export default function ReceptionDashboardPage() {
  const { user, logout } = useAuth();
  const [tab, setTab] = useState<Tab>('APPOINTMENTS');
  const [appointments, setAppointments] = useState<AppointmentItem[]>([]);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [msg, setMsg] = useState<string | null>(null);

  const [walkName, setWalkName] = useState('');
  const [walkEmail, setWalkEmail] = useState('');
  const [walkPhone, setWalkPhone] = useState('');

  const loadData = async () => {
    const [appts, q, notifs] = await Promise.all([
      apiRequest<{ appointments: AppointmentItem[] }>('/api/appointments'),
      apiRequest<{ entries: QueueItem[] }>('/api/queue/today'),
      apiRequest<{ notifications: NotificationItem[] }>('/api/notifications'),
    ]);
    setAppointments(appts.appointments);
    setQueue(q.entries);
    setNotifications(notifs.notifications);
  };

  useEffect(() => {
    loadData().catch((err) => setMsg((err as Error).message));
  }, []);

  const handleCheckIn = async (appointmentId: string) => {
    const res = await apiRequest<{ entry: QueueItem }>('/api/queue/check-in', {
      method: 'POST',
      body: JSON.stringify({ appointmentId }),
    });
    setMsg(`Checked in with token ${res.entry.tokenDisplay}`);
    loadData();
  };

  const handleCallNext = async () => {
    const res = await apiRequest<{ serving: QueueItem | null; message?: string }>(
      '/api/queue/call-next',
      { method: 'POST' }
    );
    setMsg(res.serving ? `Called ${res.serving.tokenDisplay}` : res.message || 'Queue empty');
    loadData();
  };

  const handleWalkIn = async (e: React.FormEvent) => {
    e.preventDefault();
    const err =
      validateFullName(walkName) || validateEmail(walkEmail) || validatePhone(walkPhone);
    if (err) {
      setMsg(err);
      return;
    }

    try {
      const res = await apiRequest<{ patient: { id: string; fullName: string } }>('/api/patients', {
        method: 'POST',
        body: JSON.stringify({
          fullName: walkName.trim(),
          email: walkEmail.trim(),
          phone: walkPhone.trim(),
        }),
      });
      const qRes = await apiRequest<{ entry: QueueItem }>('/api/queue/check-in', {
        method: 'POST',
        body: JSON.stringify({ patientId: res.patient.id }),
      });
      setWalkName('');
      setWalkEmail('');
      setWalkPhone('');
      setMsg(`Walk-in patient ${res.patient.fullName} queued as ${qRes.entry.tokenDisplay}`);
      loadData();
    } catch (apiErr) {
      setMsg((apiErr as Error).message);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-teal-800 text-white px-4 sm:px-6 py-3 sm:py-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-bold text-base sm:text-lg">MediFlow AI — Receptionist Desk</h1>
          <p className="text-xs text-teal-100">
            {user?.fullName} ({user?.userId})
          </p>
        </div>
        <button
          onClick={logout}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-900 hover:bg-teal-950 text-xs font-medium"
        >
          <LogOut className="w-3.5 h-3.5" /> Logout
        </button>
      </header>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 sm:py-6">
        <div className="flex flex-wrap gap-2 mb-6">
          {(
            [
              ['APPOINTMENTS', 'Appointments', Calendar],
              ['QUEUE', 'Waiting Queue', Users],
              ['WALKIN', 'Walk-In Check-In', UserPlus],
              ['NOTIFICATIONS', 'Notification Status', Bell],
            ] as const
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium ${
                tab === key
                  ? 'bg-teal-600 text-white'
                  : 'bg-white text-slate-700 border border-slate-200'
              }`}
            >
              <Icon className="w-4 h-4" /> {label}
            </button>
          ))}
        </div>

        {msg && (
          <div className="mb-4 p-3 rounded-lg bg-teal-50 border border-teal-200 text-sm text-teal-800">
            {msg}
          </div>
        )}

        {tab === 'APPOINTMENTS' && (
          <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
            <table className="w-full min-w-[540px] text-sm text-left">
              <thead className="bg-slate-50 border-b text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Ref</th>
                  <th className="px-4 py-3">Patient</th>
                  <th className="px-4 py-3">Date & Time</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Action</th>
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
                    <td className="px-4 py-3">{a.status}</td>
                    <td className="px-4 py-3">
                      {a.status === 'CONFIRMED' && (
                        <button
                          onClick={() => handleCheckIn(a.id)}
                          className="px-3 py-1 rounded bg-teal-600 text-white text-xs"
                        >
                          Check-In
                        </button>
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
              <h2 className="font-semibold">Today&apos;s Queue</h2>
              <button
                onClick={handleCallNext}
                className="px-4 py-2 rounded-lg bg-teal-600 text-white text-sm font-medium"
              >
                Call Next Patient
              </button>
            </div>
            <div className="divide-y divide-slate-100 text-sm">
              {queue.map((q) => (
                <div key={q.id} className="py-3 flex justify-between">
                  <div>
                    <span className="font-mono font-bold text-teal-700 mr-3">{q.tokenDisplay}</span>
                    <span>{q.patient.fullName}</span>
                  </div>
                  <span className="text-xs font-medium px-2.5 py-1 rounded bg-slate-100">
                    {q.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'WALKIN' && (
          <form
            onSubmit={handleWalkIn}
            className="bg-white rounded-xl border border-slate-200 p-6 max-w-md space-y-4"
          >
            <h2 className="font-semibold text-slate-900">Register & Queue Walk-In Patient</h2>
            <input
              required
              value={walkName}
              onChange={(e) => setWalkName(e.target.value)}
              placeholder="Full Name"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
            <input
              required
              type="email"
              value={walkEmail}
              onChange={(e) => setWalkEmail(e.target.value)}
              placeholder="Email Address"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
            <input
              required
              type="tel"
              value={walkPhone}
              onChange={(e) => setWalkPhone(e.target.value)}
              placeholder="Mobile Number"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
            <button
              type="submit"
              className="w-full py-2.5 rounded-lg bg-teal-600 text-white text-sm font-medium"
            >
              Register & Generate Token
            </button>
          </form>
        )}

        {tab === 'NOTIFICATIONS' && (
          <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
            <table className="w-full min-w-[480px] text-sm text-left">
              <thead className="bg-slate-50 border-b text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Patient</th>
                  <th className="px-4 py-3">Channel</th>
                  <th className="px-4 py-3">Event</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {notifications.map((n) => (
                  <tr key={n.id}>
                    <td className="px-4 py-3">{n.patient.fullName}</td>
                    <td className="px-4 py-3">{n.channel}</td>
                    <td className="px-4 py-3">{n.eventType}</td>
                    <td className="px-4 py-3 font-medium">{n.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
