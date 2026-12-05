import { Link, useLocation } from 'react-router-dom';
import { Calendar, LogIn, Stethoscope } from 'lucide-react';

interface PublicNavbarProps {
  clinicName?: string;
}

export function PublicNavbar({ clinicName }: PublicNavbarProps) {
  const { pathname } = useLocation();

  const navLinkClass = (path: string) =>
    `transition-colors ${
      pathname === path
        ? 'text-teal-700 font-semibold'
        : 'text-slate-600 hover:text-slate-900'
    }`;

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/80">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <Link to="/" className="flex items-center gap-2.5 shrink-0">
          <div className="w-9 h-9 rounded-xl bg-teal-600 text-white flex items-center justify-center shadow-xs">
            <Stethoscope className="w-5 h-5" />
          </div>
          <div className="leading-tight">
            <span className="font-bold text-base tracking-tight text-slate-900 block">
              {clinicName || 'MediFlow AI'}
            </span>
            <span className="text-[11px] text-slate-500 block">Care Clinic</span>
          </div>
        </Link>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
          <Link to="/" className={navLinkClass('/')}>
            Home
          </Link>
          <Link to="/register" className={navLinkClass('/register')}>
            Register
          </Link>
          <Link to="/book" className={navLinkClass('/book')}>
            Book Visit
          </Link>
          <Link to="/manage-appointment" className={navLinkClass('/manage-appointment')}>
            Manage &amp; e-Rx
          </Link>
        </nav>

        <div className="flex items-center gap-2.5 shrink-0">
          <Link
            to="/book"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-teal-600 text-white text-xs sm:text-sm font-medium hover:bg-teal-700 shadow-xs transition-colors"
          >
            <Calendar className="w-4 h-4" />
            <span>Book Appointment</span>
          </Link>
          <Link
            to="/admin/login"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs sm:text-sm font-medium hover:bg-slate-50 transition-colors"
          >
            <LogIn className="w-4 h-4" />
            <span className="hidden sm:inline">Login</span>
          </Link>
        </div>
      </div>
    </header>
  );
}
