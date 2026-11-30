import { useEffect, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { Video, ShieldAlert, ArrowLeft } from 'lucide-react';
import { apiRequest } from '../../api/client';

interface VideoJoinInfo {
  provider: string;
  jitsiDomain: string;
  roomName: string;
  displayName: string;
  recordingEnabled: boolean;
  status: string;
  appointmentDate: string;
  startTime: string;
}

export default function VideoJoinPage() {
  const [params] = useSearchParams();
  const ref = params.get('ref') || '';
  const token = params.get('token') || '';
  const [info, setInfo] = useState<VideoJoinInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!ref || !token) {
      setError('Missing booking reference or access token.');
      return;
    }
    apiRequest<VideoJoinInfo>(
      `/api/video/public/join?ref=${encodeURIComponent(ref)}&token=${encodeURIComponent(token)}`
    )
      .then(setInfo)
      .catch((err) => setError((err as Error).message));
  }, [ref, token]);

  return (
    <div className="min-h-screen bg-slate-900 text-white p-6">
      <div className="max-w-5xl mx-auto">
        <div className="flex items-center justify-between mb-4">
          <Link to="/" className="inline-flex items-center gap-1.5 text-sm text-slate-300 hover:text-white">
            <ArrowLeft className="w-4 h-4" /> Exit Consultation
          </Link>
          <span className="text-xs px-3 py-1 rounded-full bg-slate-800 border border-slate-700">
            Recording Disabled by Default
          </span>
        </div>

        {error ? (
          <div className="bg-slate-800 border border-red-500/40 rounded-xl p-8 text-center max-w-md mx-auto mt-16">
            <ShieldAlert className="w-10 h-10 text-red-400 mx-auto mb-3" />
            <h2 className="text-lg font-semibold">Access Denied</h2>
            <p className="text-sm text-slate-300 mt-1">{error}</p>
          </div>
        ) : info ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between bg-slate-800 px-4 py-3 rounded-xl">
              <div className="flex items-center gap-2">
                <Video className="w-5 h-5 text-teal-400" />
                <div>
                  <p className="font-semibold text-sm">Video Consultation · {info.displayName}</p>
                  <p className="text-xs text-slate-400">
                    {info.appointmentDate} at {info.startTime} · Status: {info.status}
                  </p>
                </div>
              </div>
              <a
                href={`https://${info.jitsiDomain}/${info.roomName}#config.disableRecord=true`}
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1.5 rounded-lg bg-teal-600 text-xs font-medium hover:bg-teal-500"
              >
                Open in New Tab
              </a>
            </div>
            <iframe
              title="MediFlow Jitsi Consultation"
              src={`https://${info.jitsiDomain}/${info.roomName}#userInfo.displayName="${encodeURIComponent(
                info.displayName
              )}"&config.disableRecord=true&config.prejoinPageEnabled=false`}
              allow="camera; microphone; fullscreen; display-capture"
              className="w-full h-[70vh] sm:h-[640px] rounded-xl border border-slate-700 bg-black"
            />
          </div>
        ) : (
          <p className="text-center text-slate-400 mt-16">Loading secure consultation room...</p>
        )}
      </div>
    </div>
  );
}
