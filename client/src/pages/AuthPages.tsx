import { ArrowRight, Check, Copy, Info, Lock, Mail, Moon, Sparkles, Sun, User as UserIcon } from 'lucide-react';
import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { Button, Card } from '../components/ui/Primitives';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { useToast } from '../contexts/ToastContext';

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

const registerSchema = z
  .object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters'),
    email: z.string().trim().email('Enter a valid email address'),
    password: z.string().min(6, 'Password must be at least 6 characters'),
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  const { resolvedTheme, toggleTheme } = useTheme();
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-surface bg-grid-pattern px-4 py-12">
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-brand-500/5 via-transparent to-transparent" />
      <button
        type="button"
        onClick={() => void toggleTheme()}
        className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-surface-elevated text-ink-secondary hover:bg-surface-subtle"
        aria-label="Toggle theme"
      >
        {resolvedTheme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      </button>

      <div className="relative z-10 w-full max-w-md">
        <Link to="/" className="mb-6 flex items-center justify-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-white shadow-sm">
            <Sparkles className="h-4 w-4" />
          </div>
          <span className="text-lg font-semibold tracking-tight text-ink">BriefReady</span>
        </Link>

        <Card className="p-6 sm:p-8 shadow-card">
          <h1 className="text-xl font-semibold text-ink">{title}</h1>
          <p className="mt-1 text-xs text-ink-secondary">{subtitle}</p>
          <div className="mt-6">{children}</div>
        </Card>
      </div>
    </div>
  );
}

export function LoginPage({
  judgeAccessEmail,
  judgeAccessPassword,
}: {
  judgeAccessEmail?: string;
  judgeAccessPassword?: string;
} = {}) {
  const { login } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const viteEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  const isTestEnv = viteEnv?.MODE === 'test';
  const judgeEmail = (
    judgeAccessEmail ??
    (viteEnv?.VITE_JUDGE_ACCESS_EMAIL || (isTestEnv ? '' : 'judge@example.com'))
  ).trim();
  const judgePassword = (
    judgeAccessPassword ??
    (viteEnv?.VITE_JUDGE_ACCESS_PASSWORD || (isTestEnv ? '' : '123456'))
  ).trim();
  const hasJudgeCreds = Boolean(judgeEmail && judgePassword);
  const [copiedField, setCopiedField] = useState<'email' | 'password' | null>(null);

  const handleCopyJudgeField = async (value: string, field: 'email' | 'password') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      toast(`Judge ${field} copied to clipboard`);
      window.setTimeout(() => setCopiedField((prev) => (prev === field ? null : prev)), 1500);
    } catch {
      toast(`Copy failed — please select and copy the ${field} manually`, 'error');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setError(parsed.error.errors[0]?.message || 'Invalid input');
      return;
    }

    setLoading(true);
    try {
      await login(parsed.data.email, parsed.data.password);
      toast('Welcome back to BriefReady');
      navigate('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell title="Sign in to BriefReady" subtitle="Access your saved analyses and briefs.">
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-400">
            {error}
          </div>
        )}

        <div>
          <label htmlFor="login-email" className="block text-xs font-medium text-ink-secondary mb-1.5">
            Email address
          </label>
          <div className="relative">
            <Mail className="absolute left-3 top-2.5 h-4 w-4 text-ink-muted" />
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@studio.com"
              className="w-full rounded-lg border border-line bg-surface pl-9 pr-3 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-brand-500 focus:outline-none"
              required
            />
          </div>
        </div>

        <div>
          <label htmlFor="login-password" className="block text-xs font-medium text-ink-secondary mb-1.5">
            Password
          </label>
          <div className="relative">
            <Lock className="absolute left-3 top-2.5 h-4 w-4 text-ink-muted" />
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-lg border border-line bg-surface pl-9 pr-3 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-brand-500 focus:outline-none"
              required
            />
          </div>
        </div>

        <Button type="submit" className="w-full" size="lg" loading={loading}>
          Sign in <ArrowRight className="h-4 w-4" />
        </Button>

        <p className="text-center text-xs text-ink-secondary">
          Don&apos;t have an account?{' '}
          <Link to="/register" className="font-medium text-brand-600 hover:underline dark:text-brand-400">
            Create one
          </Link>
        </p>
      </form>

      {/* Judge Access & Browser Session Guidance */}
      <div className="mt-6 rounded-xl border border-brand-500/25 bg-brand-500/5 p-4 text-xs">
        <div className="flex items-center gap-2 font-semibold text-ink">
          <Info className="h-4 w-4 text-brand-500 shrink-0" />
          <span>Judge Access</span>
        </div>
        <p className="mt-1.5 leading-relaxed text-ink-secondary">
          Hackathon judges can sign in with the shared judge account below, or create their own account.
        </p>

        {hasJudgeCreds ? (
          <div className="mt-3 space-y-2 rounded-lg border border-line bg-surface p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="block text-[10px] font-medium uppercase tracking-wider text-ink-muted">
                  Judge Email
                </span>
                <span className="block truncate font-mono text-xs text-ink">{judgeEmail}</span>
              </div>
              <button
                type="button"
                onClick={() => void handleCopyJudgeField(judgeEmail, 'email')}
                aria-label="Copy judge email"
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border border-line bg-surface-elevated px-2 py-1 text-[11px] font-medium text-ink-secondary hover:bg-surface-subtle hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/50"
              >
                {copiedField === 'email' ? (
                  <Check className="h-3 w-3 text-emerald-500" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                Copy
              </button>
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-line pt-2">
              <div className="min-w-0">
                <span className="block text-[10px] font-medium uppercase tracking-wider text-ink-muted">
                  Judge Password
                </span>
                <span className="block truncate font-mono text-xs text-ink">{judgePassword}</span>
              </div>
              <button
                type="button"
                onClick={() => void handleCopyJudgeField(judgePassword, 'password')}
                aria-label="Copy judge password"
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border border-line bg-surface-elevated px-2 py-1 text-[11px] font-medium text-ink-secondary hover:bg-surface-subtle hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/50"
              >
                {copiedField === 'password' ? (
                  <Check className="h-3 w-3 text-emerald-500" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                Copy
              </button>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="mt-1 w-full"
              onClick={() => {
                setEmail(judgeEmail);
                setPassword(judgePassword);
                setError(null);
              }}
            >
              Fill Judge Credentials
            </Button>
          </div>
        ) : (
          <p className="mt-2 rounded-lg border border-line bg-surface px-3 py-2 text-[11px] text-ink-secondary">
            Sign in using the judge email and password supplied by the team.
          </p>
        )}

        <p className="mt-3 border-t border-line pt-2.5 text-[11px] leading-relaxed text-ink-muted">
          For the Gmail clarification workflow, sign into the Google account supplied for judging in this browser. BriefReady will open the prepared message using that existing Google session.
        </p>
      </div>
    </AuthShell>
  );
}

export function RegisterPage() {
  const { register } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = registerSchema.safeParse({ name, email, password, confirmPassword });
    if (!parsed.success) {
      setError(parsed.error.errors[0]?.message || 'Invalid input');
      return;
    }

    setLoading(true);
    try {
      await register(
        parsed.data.name,
        parsed.data.email,
        parsed.data.password,
        parsed.data.confirmPassword
      );
      toast('Account created! Welcome to BriefReady');
      navigate('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Create your BriefReady account"
      subtitle="Turn vague client requests into development-ready briefs."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-400">
            {error}
          </div>
        )}

        <div>
          <label htmlFor="reg-name" className="block text-xs font-medium text-ink-secondary mb-1.5">
            Full name
          </label>
          <div className="relative">
            <UserIcon className="absolute left-3 top-2.5 h-4 w-4 text-ink-muted" />
            <input
              id="reg-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Alex Rivera"
              className="w-full rounded-lg border border-line bg-surface pl-9 pr-3 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-brand-500 focus:outline-none"
              required
            />
          </div>
        </div>

        <div>
          <label htmlFor="reg-email" className="block text-xs font-medium text-ink-secondary mb-1.5">
            Email address
          </label>
          <div className="relative">
            <Mail className="absolute left-3 top-2.5 h-4 w-4 text-ink-muted" />
            <input
              id="reg-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="alex@studio.com"
              className="w-full rounded-lg border border-line bg-surface pl-9 pr-3 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-brand-500 focus:outline-none"
              required
            />
          </div>
        </div>

        <div>
          <label htmlFor="reg-password" className="block text-xs font-medium text-ink-secondary mb-1.5">
            Password
          </label>
          <div className="relative">
            <Lock className="absolute left-3 top-2.5 h-4 w-4 text-ink-muted" />
            <input
              id="reg-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 6 characters"
              className="w-full rounded-lg border border-line bg-surface pl-9 pr-3 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-brand-500 focus:outline-none"
              required
            />
          </div>
        </div>

        <div>
          <label htmlFor="reg-confirm" className="block text-xs font-medium text-ink-secondary mb-1.5">
            Confirm password
          </label>
          <div className="relative">
            <Lock className="absolute left-3 top-2.5 h-4 w-4 text-ink-muted" />
            <input
              id="reg-confirm"
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Repeat password"
              className="w-full rounded-lg border border-line bg-surface pl-9 pr-3 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-brand-500 focus:outline-none"
              required
            />
          </div>
        </div>

        <Button type="submit" className="w-full" size="lg" loading={loading}>
          Create Account <ArrowRight className="h-4 w-4" />
        </Button>

        <p className="text-center text-xs text-ink-secondary">
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-brand-600 hover:underline dark:text-brand-400">
            Sign in
          </Link>
        </p>

        <div className="rounded-lg border border-brand-500/20 bg-brand-500/5 px-3 py-2.5 text-center text-[11px] text-ink-secondary">
          Already have a judge account?{' '}
          <Link to="/login" className="font-medium text-brand-600 hover:underline dark:text-brand-400">
            Sign in using the credentials supplied by the team
          </Link>
          .
        </div>
      </form>
    </AuthShell>
  );
}
