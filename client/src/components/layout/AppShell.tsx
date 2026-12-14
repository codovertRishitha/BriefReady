import {
  ChevronDown,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PlusCircle,
  Settings,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import React, { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useToast } from '../../contexts/ToastContext';
import { api } from '../../lib/api';
import { cn } from '../ui/Primitives';

interface AppShellProps {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}

export function AppShell({ title, subtitle, actions, children }: AppShellProps) {
  const { user, logout } = useAuth();
  const { resolvedTheme, toggleTheme } = useTheme();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [resettingDemo, setResettingDemo] = useState(false);

  const handleResetDemo = async () => {
    setResettingDemo(true);
    try {
      const res = await api.post<{ reset: boolean; seededAnalysisId: string }>('/demo/reset');
      toast('Judge demo workspace reset');
      navigate(`/analyses/${res.seededAnalysisId}/clarification`);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to reset demo session', 'error');
    } finally {
      setResettingDemo(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    toast('Signed out', 'info');
    navigate('/login');
  };

  const navItems = [
    { to: '/dashboard', label: 'New Analysis', icon: PlusCircle, end: true },
    { to: '/history', label: 'History', icon: History, end: false },
    { to: '/settings', label: 'Settings', icon: Settings, end: false },
  ];

  const SidebarContent = () => (
    <div className="flex h-full flex-col justify-between p-4">
      <div>
        <Link to="/dashboard" className="flex items-center gap-2.5 px-2 py-1.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-white shadow-sm">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <span className="text-sm font-semibold tracking-tight text-ink">BriefReady</span>
            <p className="text-[10px] font-medium text-ink-muted">Precision Briefs</p>
          </div>
        </Link>

        <nav className="mt-6 space-y-1" aria-label="Main navigation">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setMobileNavOpen(false)}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium transition-all',
                  isActive
                    ? 'bg-brand-600 text-white shadow-sm'
                    : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink'
                )
              }
            >
              <item.icon className="h-4 w-4 shrink-0" />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
      </div>

      <div className="space-y-3 border-t border-line pt-4">
        <div className="rounded-xl border border-line bg-surface-subtle/60 p-3">
          <div className="flex items-center gap-2 text-xs font-medium text-ink">
            <LayoutDashboard className="h-3.5 w-3.5 text-brand-500" />
            <span>Core Rule</span>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-ink-secondary">
            Never turn an assumption into a project commitment.
          </p>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-ink-secondary transition-colors hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400"
        >
          <LogOut className="h-4 w-4" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-surface text-ink flex">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-line bg-surface-elevated/90 backdrop-blur-sm lg:block">
        <div className="sticky top-0 h-screen">
          <SidebarContent />
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-sm"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 w-64 bg-surface-elevated border-r border-line h-full">
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              className="absolute right-3 top-4 rounded-lg p-1.5 text-ink-muted hover:bg-surface-subtle"
              aria-label="Close navigation"
            >
              <X className="h-4 w-4" />
            </button>
            <SidebarContent />
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-line bg-surface-elevated/85 backdrop-blur-md">
          <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                className="rounded-lg p-1.5 text-ink-secondary hover:bg-surface-subtle lg:hidden"
                aria-label="Open navigation"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <h1 className="truncate text-sm font-semibold text-ink sm:text-base">{title}</h1>
                {subtitle && <p className="truncate text-xs text-ink-muted hidden sm:block">{subtitle}</p>}
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-3">
              {actions}

              <button
                type="button"
                onClick={() => void toggleTheme()}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface-elevated text-ink-secondary transition-colors hover:bg-surface-subtle hover:text-ink"
                aria-label={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} mode`}
                title={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} mode`}
              >
                {resolvedTheme === 'dark' ? (
                  <Sun className="h-4 w-4" />
                ) : (
                  <Moon className="h-4 w-4" />
                )}
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setProfileOpen((o) => !o)}
                  className="flex items-center gap-2 rounded-lg border border-line bg-surface-elevated px-2.5 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-surface-subtle"
                >
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-600 text-[11px] font-semibold text-white">
                    {user?.name?.charAt(0).toUpperCase() || 'U'}
                  </span>
                  <span className="hidden max-w-[120px] truncate sm:inline">{user?.name}</span>
                  <ChevronDown className="h-3.5 w-3.5 text-ink-muted" />
                </button>

                {profileOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-10"
                      onClick={() => setProfileOpen(false)}
                    />
                    <div className="absolute right-0 z-20 mt-2 w-52 rounded-xl border border-line bg-surface-elevated p-1.5 shadow-card">
                      <div className="border-b border-line px-2.5 py-2">
                        <p className="truncate text-xs font-semibold text-ink">{user?.name}</p>
                        <p className="truncate text-[11px] text-ink-muted">{user?.email}</p>
                      </div>
                      <Link
                        to="/settings"
                        onClick={() => setProfileOpen(false)}
                        className="mt-1 flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-ink-secondary hover:bg-surface-subtle hover:text-ink"
                      >
                        <Settings className="h-3.5 w-3.5" />
                        Settings & Theme
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          setProfileOpen(false);
                          void handleLogout();
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-rose-600 hover:bg-rose-500/10 dark:text-rose-400"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        Sign out
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:py-8">
          {user?.isDemo && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200">
              <span>
                <strong>Judge Demo Mode</strong> — Isolated synthetic sandbox session
                {user.demoExpiresAt
                  ? ` (expires ${new Date(user.demoExpiresAt).toLocaleTimeString()})`
                  : ''}
                . Real user data is inaccessible.
              </span>
              <button
                type="button"
                disabled={resettingDemo}
                onClick={() => void handleResetDemo()}
                className="rounded-lg border border-amber-500/40 bg-surface-elevated px-2.5 py-1 text-[11px] font-medium text-ink hover:bg-surface-subtle disabled:opacity-50"
              >
                {resettingDemo ? 'Resetting…' : 'Reset Demo Data'}
              </button>
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
