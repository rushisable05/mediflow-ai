import { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { apiRequest, clearCsrfToken } from '../api/client';

export type StaffRole = 'DOCTOR' | 'RECEPTIONIST';

export interface StaffUser {
  id: string;
  userId: string;
  fullName: string;
  role: StaffRole;
  mustChangePassword?: boolean;
}

interface AuthContextValue {
  user: StaffUser | null;
  loading: boolean;
  login: (userId: string, password: string) => Promise<StaffUser>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<StaffUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshMe = async () => {
    try {
      const data = await apiRequest<{ user: StaffUser }>('/api/auth/me');
      setUser(data.user);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshMe();
  }, []);

  const login = async (userId: string, password: string) => {
    const data = await apiRequest<{ user: StaffUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ userId, password }),
    });
    setUser(data.user);
    clearCsrfToken();
    return data.user;
  };

  const logout = async () => {
    await apiRequest('/api/auth/logout', { method: 'POST' });
    clearCsrfToken();
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, refreshMe }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
