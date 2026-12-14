import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { User, UserSettings } from '../types';
import { useTheme } from './ThemeContext';

interface AuthResponse {
  user: User;
  settings?: UserSettings | null;
  token?: string;
}

interface DemoSessionResponse {
  user: User;
  token?: string;
  isDemo: boolean;
  demoExpiresAt: string;
  seededAnalysisId: string;
}

interface AuthContextValue {
  user: User | null;
  settings: UserSettings | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string, confirmPassword: string) => Promise<void>;
  startDemoSession: () => Promise<string>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const { setTheme } = useTheme();

  const applyAuthData = useCallback(
    (data: AuthResponse) => {
      setUser(data.user);
      if (data.settings !== undefined) {
        setSettings(data.settings);
      }
      if (data.token) {
        localStorage.setItem('briefready_token_fallback', data.token);
      }
      if (data.settings?.theme) {
        void setTheme(data.settings.theme, false);
      }
    },
    [setTheme]
  );

  const refreshUser = useCallback(async () => {
    try {
      const data = await api.get<AuthResponse>('/auth/me');
      applyAuthData(data);
    } catch {
      setUser(null);
      setSettings(null);
      localStorage.removeItem('briefready_token_fallback');
    } finally {
      setLoading(false);
    }
  }, [applyAuthData]);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const login = useCallback(
    async (email: string, password: string) => {
      const data = await api.post<AuthResponse>('/auth/login', { email, password });
      applyAuthData(data);
    },
    [applyAuthData]
  );

  const register = useCallback(
    async (name: string, email: string, password: string, confirmPassword: string) => {
      const data = await api.post<AuthResponse>('/auth/register', {
        name,
        email,
        password,
        confirmPassword,
      });
      applyAuthData(data);
    },
    [applyAuthData]
  );

  const startDemoSession = useCallback(async (): Promise<string> => {
    const data = await api.post<DemoSessionResponse>('/demo/session');
    applyAuthData({
      user: { ...data.user, isDemo: true, demoExpiresAt: data.demoExpiresAt },
      token: data.token,
    });
    return data.seededAnalysisId;
  }, [applyAuthData]);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      localStorage.removeItem('briefready_token_fallback');
      setUser(null);
      setSettings(null);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, settings, loading, login, register, startDemoSession, logout, refreshUser }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
