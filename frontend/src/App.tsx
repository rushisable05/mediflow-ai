import { lazy, Suspense } from 'react';
import { Routes, Route } from 'react-router-dom';
import { ProtectedRoute } from './components/ProtectedRoute';

const HomePage = lazy(() => import('./pages/public/HomePage'));
const PatientRegisterPage = lazy(() => import('./pages/public/PatientRegisterPage'));
const BookAppointmentPage = lazy(() => import('./pages/public/BookAppointmentPage'));
const ManageAppointmentPage = lazy(() => import('./pages/public/ManageAppointmentPage'));
const PatientPortalPage = lazy(() => import('./pages/public/PatientPortalPage'));
const VideoJoinPage = lazy(() => import('./pages/public/VideoJoinPage'));
const AdminLoginPage = lazy(() => import('./pages/auth/AdminLoginPage'));
const DoctorDashboardPage = lazy(() => import('./pages/doctor/DoctorDashboardPage'));
const ReceptionDashboardPage = lazy(() => import('./pages/receptionist/ReceptionDashboardPage'));

function PageLoader() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-500">
      Loading MediFlow AI...
    </div>
  );
}

export default function App() {
  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        {/* Public Patient Portal (No Login Required) */}
        <Route path="/" element={<HomePage />} />
        <Route path="/register" element={<PatientRegisterPage />} />
        <Route path="/book" element={<BookAppointmentPage />} />
        <Route path="/manage-appointment" element={<ManageAppointmentPage />} />
        <Route path="/patient-portal" element={<PatientPortalPage />} />
        <Route path="/video-join" element={<VideoJoinPage />} />

        {/* Staff Authentication */}
        <Route path="/admin/login" element={<AdminLoginPage />} />

        {/* Doctor-Only Portal */}
        <Route
          path="/doctor/dashboard"
          element={
            <ProtectedRoute allowedRoles={['DOCTOR']}>
              <DoctorDashboardPage />
            </ProtectedRoute>
          }
        />

        {/* Receptionist Portal */}
        <Route
          path="/reception/dashboard"
          element={
            <ProtectedRoute allowedRoles={['RECEPTIONIST', 'DOCTOR']}>
              <ReceptionDashboardPage />
            </ProtectedRoute>
          }
        />
      </Routes>
    </Suspense>
  );
}
