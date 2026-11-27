import { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { StaffRole, useAuth } from '../context/AuthContext';

export function ProtectedRoute({
  allowedRoles,
  children,
}: {
  allowedRoles: StaffRole[];
  children: ReactNode;
}) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-slate-500 text-sm">
        Verifying session...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/admin/login" replace />;
  }

  if (!allowedRoles.includes(user.role)) {
    return (
      <Navigate
        to={user.role === 'DOCTOR' ? '/doctor/dashboard' : '/reception/dashboard'}
        replace
      />
    );
  }

  return <>{children}</>;
}
