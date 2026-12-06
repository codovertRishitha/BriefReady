import { Monitor, Moon, Save, Sun } from 'lucide-react';
import React, { useState } from 'react';
import { AppShell } from '../components/layout/AppShell';
import { Button, Card, cn } from '../components/ui/Primitives';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { ThemePreference } from '../types';

export function SettingsPage() {
  const { user, refreshUser } = useAuth();
  const { theme, setTheme } = useTheme();
  const { toast } = useToast();

  const [name, setName] = useState(user?.name || '');
  const [saving, setSaving] = useState(false);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      toast('Name must be at least 2 characters', 'error');
      return;
    }
    setSaving(true);
    try {
      await api.patch('/settings', { name: name.trim() });
      await refreshUser();
      toast('Profile updated');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update profile', 'error');
    } finally {
      setSaving(false);
    }
  };

  const themeOptions: Array<{
    value: ThemePreference;
    label: string;
    desc: string;
    icon: typeof Sun;
  }> = [
    { value: 'light', label: 'Light', desc: 'Crisp daylight workspace', icon: Sun },
    { value: 'dark', label: 'Dark', desc: 'Low-glare studio mode', icon: Moon },
    { value: 'system', label: 'System', desc: 'Follows OS preference', icon: Monitor },
  ];

  return (
    <AppShell title="Settings" subtitle="Manage your profile and workspace appearance.">
      <div className="max-w-2xl space-y-6">
        <Card className="p-6">
          <h2 className="text-base font-semibold text-ink">Profile</h2>
          <p className="mt-0.5 text-xs text-ink-secondary">
            Your account details used across BriefReady.
          </p>

          <form onSubmit={handleSaveProfile} className="mt-5 space-y-4">
            <div>
              <label htmlFor="settings-name" className="block text-xs font-medium text-ink-secondary mb-1.5">
                Full Name
              </label>
              <input
                id="settings-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-lg border border-line bg-surface px-3.5 py-2 text-sm text-ink focus:border-brand-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1.5">
                Email Address
              </label>
              <input
                type="email"
                value={user?.email || ''}
                disabled
                className="w-full rounded-lg border border-line bg-surface-subtle px-3.5 py-2 text-sm text-ink-muted cursor-not-allowed"
              />
            </div>

            <div className="flex justify-end">
              <Button type="submit" loading={saving}>
                <Save className="h-3.5 w-3.5" />
                Save Profile
              </Button>
            </div>
          </form>
        </Card>

        <Card className="p-6">
          <h2 className="text-base font-semibold text-ink">Appearance</h2>
          <p className="mt-0.5 text-xs text-ink-secondary">
            Your theme preference is saved to your account and synced across sessions.
          </p>

          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            {themeOptions.map((opt) => {
              const active = theme === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    void setTheme(opt.value, true);
                    toast(`Theme set to ${opt.label}`);
                  }}
                  className={cn(
                    'flex flex-col items-start rounded-xl border p-4 text-left transition-all',
                    active
                      ? 'border-brand-500 bg-brand-500/10'
                      : 'border-line bg-surface hover:border-line-strong'
                  )}
                >
                  <opt.icon
                    className={cn(
                      'h-4 w-4',
                      active ? 'text-brand-600 dark:text-brand-400' : 'text-ink-secondary'
                    )}
                  />
                  <span className="mt-2.5 text-sm font-medium text-ink">{opt.label}</span>
                  <span className="mt-0.5 text-[11px] text-ink-muted">{opt.desc}</span>
                </button>
              );
            })}
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
