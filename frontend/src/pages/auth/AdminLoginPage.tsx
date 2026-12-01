import { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { ShieldCheck, ArrowLeft, Eye, EyeOff } from 'lucide-react';
import { getCsrfToken } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { validatePassword, validateUserId } from '../../utils/validation';

export default function AdminLoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    // Pre-warm backend and cache CSRF token while user types credentials
    getCsrfToken().catch(() => undefined);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const nextErrors: Record<string, string> = {};
    const uidErr = validateUserId(userId);
    if (uidErr) nextErrors.userId = uidErr;
    const pwdErr = validatePassword(password, 6);
    if (pwdErr) nextErrors.password = pwdErr;

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }
    setFieldErrors({});
    setLoading(true);
    try {
      const user = await login(userId.trim(), password);
      navigate(user.role === 'DOCTOR' ? '/doctor/dashboard' : '/reception/dashboard', {
        replace: true,
      });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center p-6">
      <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-md w-full shadow-sm">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-800 mb-6"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Public Clinic Portal
        </Link>

        <div className="flex items-center gap-2.5 mb-2">
          <div className="w-9 h-9 rounded-lg bg-slate-900 text-white flex items-center justify-center">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Staff Admin Portal</h1>
            <p className="text-xs text-slate-500">Authorized Doctor & Receptionist Access Only</p>
          </div>
        </div>

        {error && (
          <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
            {error}
          </div>
        )}

        <form noValidate onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="userId" className="block text-sm font-medium text-slate-700 mb-1">
              User ID
            </label>
            <input
              id="userId"
              required
              type="text"
              maxLength={30}
              aria-invalid={Boolean(fieldErrors.userId)}
              value={userId}
              onChange={(e) => {
                setUserId(e.target.value);
                setFieldErrors((prev) => ({ ...prev, userId: '' }));
              }}
              placeholder="DOC-001 or REC-001"
              className={`w-full px-3 py-2 border rounded-lg text-sm ${
                fieldErrors.userId ? 'border-red-400 bg-red-50/40' : 'border-slate-300'
              }`}
            />
            {fieldErrors.userId && (
              <p className="mt-1 text-xs text-red-600">{fieldErrors.userId}</p>
            )}
          </div>

          <div>
            <label htmlFor="password" className="block text-sm font-medium text-slate-700 mb-1">
              Password
            </label>
            <div className="relative">
              <input
                id="password"
                required
                type={showPassword ? 'text' : 'password'}
                maxLength={128}
                aria-invalid={Boolean(fieldErrors.password)}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setFieldErrors((prev) => ({ ...prev, password: '' }));
                }}
                placeholder="Enter your password"
                className={`w-full px-3 py-2 pr-10 border rounded-lg text-sm ${
                  fieldErrors.password ? 'border-red-400 bg-red-50/40' : 'border-slate-300'
                }`}
              />
              <button
                type="button"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {fieldErrors.password && (
              <p className="mt-1 text-xs text-red-600">{fieldErrors.password}</p>
            )}
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50"
          >
            {loading ? 'Signing in...' : 'Sign In to Portal'}
          </button>
        </form>
      </div>
    </div>
  );
}
