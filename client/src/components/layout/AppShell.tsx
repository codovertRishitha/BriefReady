import {
  Building2,
  ChevronDown,
  HelpCircle,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Play,
  PlusCircle,
  RotateCcw,
  Settings,
  Sparkles,
  Sun,
  Users,
  X,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useToast } from '../../contexts/ToastContext';
import { useOptionalTour } from '../../contexts/TourContext';
import { TOUR_CHAPTERS } from '../../tour/tourConfig';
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
  const [helpOpen, setHelpOpen] = useState(false);

  const helpContainerRef = useRef<HTMLDivElement>(null);
  const helpTriggerRef = useRef<HTMLButtonElement>(null);
  const profileContainerRef = useRef<HTMLDivElement>(null);
  const profileTriggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!helpOpen && !profileOpen) return;

    const activeContainer = helpOpen ? helpContainerRef.current : profileContainerRef.current;
    const activeTrigger = helpOpen ? helpTriggerRef.current : profileTriggerRef.current;

    const closeAll = (restoreFocus: boolean) => {
      setHelpOpen(false);
      setProfileOpen(false);
      if (restoreFocus) {
        requestAnimationFrame(() => activeTrigger?.focus());
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (activeContainer && !activeContainer.contains(e.target as Node)) {
        closeAll(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeAll(true);
        return;
      }

      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'End') {
        const items = activeContainer?.querySelectorAll<HTMLElement>('[role="menuitem"]');
        if (!items || items.length === 0) return;
        e.preventDefault();
        const list = Array.from(items);
        const currentIndex = list.indexOf(document.activeElement as HTMLElement);
        let nextIndex = 0;
        if (e.key === 'ArrowDown') {
          nextIndex = currentIndex >= 0 ? (currentIndex + 1) % list.length : 0;
        } else if (e.key === 'ArrowUp') {
          nextIndex = currentIndex >= 0 ? (currentIndex - 1 + list.length) % list.length : list.length - 1;
        } else if (e.key === 'End') {
          nextIndex = list.length - 1;
        }
        list[nextIndex]?.focus();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [helpOpen, profileOpen]);

  const tour = useOptionalTour();
  const tourState = tour?.tourState ?? {
    hasSeen: false,
    status: 'not_started' as const,
    currentChapter: 1,
    currentStep: 1,
    completedChapters: [],
  };

  const handleLogout = async () => {
    await logout();
    toast('Signed out', 'info');
    navigate('/login');
  };

  const navItems = [
    { to: '/dashboard', label: 'New Analysis', icon: PlusCircle, end: true },
    { to: '/history', label: 'History', icon: History, end: false },
    { to: '/collaboration', label: 'Collaboration', icon: Users, end: false },
    { to: '/workspaces', label: 'Workspaces', icon: Building2, end: false },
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

        <nav className="mt-6 space-y-1" aria-label="Main navigation" data-tour="sidebar-nav">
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
    <div className="min-h-screen bg-surface text-ink flex overflow-x-hidden">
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

              {/* Help -> Product Tour Menu */}
              <div ref={helpContainerRef} className="relative" data-tour="help-menu">
                <button
                  ref={helpTriggerRef}
                  type="button"
                  onClick={() => {
                    setProfileOpen(false);
                    setHelpOpen((o) => !o);
                  }}
                  aria-label="Help and Product Tour"
                  title="Help & Product Tour"
                  aria-haspopup="menu"
                  aria-expanded={helpOpen}
                  className="flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-surface-elevated px-2.5 text-xs font-medium text-ink-secondary transition-colors hover:bg-surface-subtle hover:text-ink active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/50"
                >
                  <HelpCircle className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Help</span>
                </button>

                {helpOpen && (
                  <div
                    role="menu"
                    aria-label="Product Tour menu"
                    className="absolute right-0 z-40 mt-2 w-64 rounded-xl border border-line bg-surface-elevated p-1.5 shadow-card text-xs"
                  >
                      <div className="border-b border-line px-2.5 py-2">
                        <p className="font-semibold text-ink">Product Tour</p>
                        <p className="text-[11px] text-ink-muted">
                          Interactive guide across BriefReady
                        </p>
                      </div>

                      {(tourState.status === 'paused' || tourState.status === 'exited') && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setHelpOpen(false);
                            tour?.continueTutorial();
                          }}
                          className="mt-1 flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left font-medium text-brand-600 hover:bg-surface-subtle focus-visible:bg-surface-subtle focus-visible:outline-none dark:text-brand-400"
                        >
                          <Play className="h-3.5 w-3.5" />
                          Resume Tour (Step {tourState.currentStep}/12)
                        </button>
                      )}

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setHelpOpen(false);
                          tour?.replayFullTour();
                        }}
                        className="mt-1 flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-ink-secondary hover:bg-surface-subtle hover:text-ink focus-visible:bg-surface-subtle focus-visible:text-ink focus-visible:outline-none"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Replay Full Product Tour
                      </button>

                      <div className="my-1 border-t border-line pt-1">
                        <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                          Chapters
                        </p>
                        {TOUR_CHAPTERS.map((ch) => {
                          const done = tourState.completedChapters.includes(ch.chapter);
                          return (
                            <button
                              key={ch.chapter}
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setHelpOpen(false);
                                if (done) {
                                  tour?.reviewCompletedChapter(ch.chapter);
                                } else {
                                  tour?.startChapter(ch.chapter);
                                }
                              }}
                              className="flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-ink-secondary hover:bg-surface-subtle hover:text-ink focus-visible:bg-surface-subtle focus-visible:text-ink focus-visible:outline-none"
                            >
                              <span className="truncate">
                                {ch.chapter}. {ch.title}
                              </span>
                              {done && (
                                <span className="ml-2 text-[10px] text-emerald-500">Done</span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                  </div>
                )}
              </div>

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

              <div ref={profileContainerRef} className="relative">
                <button
                  ref={profileTriggerRef}
                  type="button"
                  onClick={() => {
                    setHelpOpen(false);
                    setProfileOpen((o) => !o);
                  }}
                  aria-label="Account menu"
                  aria-haspopup="menu"
                  aria-expanded={profileOpen}
                  className="flex cursor-pointer items-center gap-2 rounded-lg border border-line bg-surface-elevated px-2.5 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-surface-subtle active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/50"
                >
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-600 text-[11px] font-semibold text-white">
                    {user?.name?.charAt(0).toUpperCase() || 'U'}
                  </span>
                  <span className="hidden max-w-[120px] truncate sm:inline">{user?.name}</span>
                  <ChevronDown className="h-3.5 w-3.5 text-ink-muted" />
                </button>

                {profileOpen && (
                  <div
                    role="menu"
                    aria-label="Account menu"
                    className="absolute right-0 z-40 mt-2 w-52 rounded-xl border border-line bg-surface-elevated p-1.5 shadow-card"
                  >
                      <div className="border-b border-line px-2.5 py-2">
                        <p className="truncate text-xs font-semibold text-ink">{user?.name}</p>
                        <p className="truncate text-[11px] text-ink-muted">{user?.email}</p>
                      </div>
                      <Link
                        to="/settings"
                        role="menuitem"
                        onClick={() => setProfileOpen(false)}
                        className="mt-1 flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-ink-secondary hover:bg-surface-subtle hover:text-ink focus-visible:bg-surface-subtle focus-visible:text-ink focus-visible:outline-none"
                      >
                        <Settings className="h-3.5 w-3.5" />
                        Settings & Theme
                      </Link>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setProfileOpen(false);
                          void handleLogout();
                        }}
                        className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-rose-600 hover:bg-rose-500/10 focus-visible:bg-rose-500/10 focus-visible:outline-none dark:text-rose-400"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        Sign out
                      </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
