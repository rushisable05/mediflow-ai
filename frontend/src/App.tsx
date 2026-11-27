import { Routes, Route } from 'react-router-dom';
import HomePage from './pages/public/HomePage';
import BookAppointmentPage from './pages/public/BookAppointmentPage';
import ManageAppointmentPage from './pages/public/ManageAppointmentPage';
import VideoJoinPage from './pages/public/VideoJoinPage';
import AdminLoginPage from './pages/auth/AdminLoginPage';
import DoctorDashboardPage from './pages/doctor/DoctorDashboardPage';
import ReceptionDashboardPage from './pages/receptionist/ReceptionDashboardPage';
import { ProtectedRoute } from './components/ProtectedRoute';

export default function App() {
  return (
    <Routes>
      {/* Public Patient Portal (No Login Required) */}
      <Route path="/" element={<HomePage />} />
      <Route path="/book" element={<BookAppointmentPage />} />
      <Route path="/manage-appointment" element={<ManageAppointmentPage />} />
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
  );
}
