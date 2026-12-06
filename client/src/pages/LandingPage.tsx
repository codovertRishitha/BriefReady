import { motion } from 'framer-motion';
import {
  ArrowRight,
  CheckCircle2,
  GitBranch,
  HelpCircle,
  ListChecks,
  Moon,
  ShieldAlert,
  Sparkles,
  Sun,
} from 'lucide-react';
import React, { Suspense } from 'react';
import { Link } from 'react-router-dom';
import { Button, SpotlightCard } from '../components/ui/Primitives';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';

const HeroScene3D = React.lazy(() =>
  import('../components/visuals/HeroScene3D').then((m) => ({ default: m.HeroScene3D }))
);

export function LandingPage() {
  const { user } = useAuth();
  const { resolvedTheme, toggleTheme } = useTheme();

  const features = [
    {
      icon: CheckCircle2,
      title: 'Confirmed vs. Unclear Split',
      desc: 'Separates explicitly stated facts from vague adjectives like "modern" or "ASAP" with supporting evidence.',
    },
    {
      icon: ShieldAlert,
      title: 'Ambiguity & Assumption Guard',
      desc: 'Flags unverified interpretations before they silently turn into scope creep and unpaid rework.',
    },
    {
      icon: GitBranch,
      title: 'Dependency Impact Analysis',
      desc: 'Maps how one unresolved decision—like payment gateway or auth—ripples across checkout, profiles, and admin.',
    },
    {
      icon: HelpCircle,
      title: 'Editable Clarification Questions',
      desc: 'Generates prioritized client questions you can refine, reorder, copy, or share in seconds.',
    },
    {
      icon: ListChecks,
      title: 'Two-Column Scope Checklist',
      desc: 'Keeps core scope considerations strictly separated from optional AI-recommended features.',
    },
    {
      icon: Sparkles,
      title: 'Shareable Read-Only Briefs',
      desc: 'Send clients a clean, structured brief link without exposing your private workspace or account data.',
    },
  ];

  const pipelineSteps = [
    {
      step: '01',
      title: 'Paste Informal Request',
      desc: 'Drop in messy emails, WhatsApp messages, or Slack threads.',
    },
    {
      step: '02',
      title: 'Detect Risks & Dependencies',
      desc: 'Surface hidden assumptions, missing decisions, and ripple effects.',
    },
    {
      step: '03',
      title: 'Confirm Scope & Share',
      desc: 'Send editable clarification questions and a confirmable brief.',
    },
  ];

  return (
    <div className="min-h-screen bg-surface text-ink overflow-x-hidden">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-line bg-surface-elevated/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-white shadow-sm">
              <Sparkles className="h-4 w-4" />
            </div>
            <span className="text-base font-semibold tracking-tight">BriefReady</span>
          </Link>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => void toggleTheme()}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-surface-elevated text-ink-secondary hover:bg-surface-subtle hover:text-ink transition-colors"
              aria-label="Toggle theme"
            >
              {resolvedTheme === 'dark' ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>

            {user ? (
              <Link to="/dashboard">
                <Button>
                  Open Workspace <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
            ) : (
              <>
                <Link to="/login">
                  <Button variant="ghost">Sign in</Button>
                </Link>
                <Link to="/register">
                  <Button>
                    Get Started <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-line bg-grid-pattern">
        <div className="pointer-events-none absolute -top-24 left-1/2 h-96 w-[720px] -translate-x-1/2 rounded-full bg-brand-500/10 blur-3xl" />
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:py-24">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: 'easeOut' }}
          >
            <div className="inline-flex items-center gap-2 rounded-full border border-line bg-surface-elevated/90 px-3.5 py-1 text-xs font-medium text-ink-secondary shadow-sm backdrop-blur-sm">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Less Confusion, More Precision.
            </div>
            <h1 className="mt-5 text-4xl font-bold tracking-tight text-ink sm:text-5xl lg:text-[3.35rem] lg:leading-[1.08]">
              From Vague Requests to{' '}
              <span className="bg-gradient-to-r from-brand-500 via-indigo-400 to-emerald-400 bg-clip-text text-transparent">
                Development-Ready
              </span>{' '}
              Briefs.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-ink-secondary sm:text-lg">
              Paste any informal client email or chat message. BriefReady detects hidden
              assumptions, maps dependency impacts, generates clarification questions, and builds a
              confirmable scope checklist.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link to={user ? '/dashboard' : '/register'}>
                <Button size="lg">
                  Start Analyzing Free <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <Link to="/login">
                <Button variant="secondary" size="lg">
                  Sign in to Workspace
                </Button>
              </Link>
            </div>
            <p className="mt-4 text-xs text-ink-muted">
              Core philosophy: Never turn an assumption into a project commitment.
            </p>
          </motion.div>

          <Suspense
            fallback={
              <div className="h-[430px] rounded-2xl border border-line bg-surface-elevated/60" />
            }
          >
            <HeroScene3D />
          </Suspense>
        </div>
      </section>

      {/* 3-Step Workflow Strip */}
      <section className="border-b border-line bg-surface-elevated/50">
        <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
          <div className="grid gap-6 md:grid-cols-3">
            {pipelineSteps.map((s, idx) => (
              <motion.div
                key={s.step}
                initial={{ opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.3 }}
                transition={{ duration: 0.35, delay: idx * 0.08 }}
                className="relative flex items-start gap-4 rounded-xl border border-line bg-surface p-5"
              >
                <span className="font-mono text-xs font-bold text-brand-500 bg-brand-500/10 px-2.5 py-1 rounded-md">
                  {s.step}
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-ink">{s.title}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-ink-secondary">{s.desc}</p>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Features Grid with Spotlight Cards */}
      <section className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.35 }}
          className="max-w-2xl"
        >
          <h2 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Built for freelancers & product teams who hate scope creep
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-ink-secondary sm:text-base">
            The system suggests. You review and confirm—turning messy client messages into clear,
            defensible engineering briefs.
          </p>
        </motion.div>

        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f, idx) => (
            <motion.div
              key={f.title}
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.35, delay: idx * 0.05 }}
            >
              <SpotlightCard className="h-full p-6">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-600/10 text-brand-600 dark:text-brand-400">
                  <f.icon className="h-4 w-4" />
                </div>
                <h3 className="mt-4 text-sm font-semibold text-ink">{f.title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-ink-secondary">{f.desc}</p>
              </SpotlightCard>
            </motion.div>
          ))}
        </div>
      </section>

      <footer className="border-t border-line py-8 text-center text-xs text-ink-muted">
        BriefReady — Less Confusion, More Precision.
      </footer>
    </div>
  );
}
