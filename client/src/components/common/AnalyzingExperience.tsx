import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, Sparkles, Target, Zap } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Badge, Card } from '../ui/Primitives';

interface BubbleItem {
  id: number;
  label: string;
  isTrap: boolean;
  x: number;
  y: number;
}

const TRAP_LABELS = [
  '"ASAP"',
  '"Make it pop"',
  '"Just a quick tweak"',
  '"Like Amazon"',
  '"Modern & clean"',
  '"Unlimited revisions"',
  '"Should be easy"',
  '"Add AI somewhere"',
];

const FACT_LABELS = ['Signed Spec', 'Clear Budget', 'Fixed Deadline'];

const STAGES = [
  'Reading informal client request...',
  'Separating confirmed facts from vague wishes...',
  'Detecting hidden assumptions & contradictions...',
  'Mapping technical dependencies...',
  'Generating clarification questions & scope...',
];

export function AnalyzingExperience({ modelLabel }: { modelLabel?: string }) {
  const [stageIndex, setStageIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bubbles, setBubbles] = useState<BubbleItem[]>([]);
  const [feedback, setFeedback] = useState<{ id: number; text: string; good: boolean } | null>(
    null
  );

  useEffect(() => {
    const stageTimer = window.setInterval(() => {
      setStageIndex((prev) => (prev + 1) % STAGES.length);
    }, 2600);
    return () => window.clearInterval(stageTimer);
  }, []);

  useEffect(() => {
    let nextId = 1;
    const spawn = () => {
      const isTrap = Math.random() < 0.72;
      const pool = isTrap ? TRAP_LABELS : FACT_LABELS;
      const label = pool[Math.floor(Math.random() * pool.length)];
      const item: BubbleItem = {
        id: nextId++,
        label,
        isTrap,
        x: 8 + Math.random() * 68,
        y: 12 + Math.random() * 64,
      };
      setBubbles((prev) => [...prev.slice(-5), item]);
    };

    spawn();
    const spawnTimer = window.setInterval(spawn, 1150);
    return () => window.clearInterval(spawnTimer);
  }, []);

  const handleTapBubble = (bubble: BubbleItem) => {
    setBubbles((prev) => prev.filter((b) => b.id !== bubble.id));
    if (bubble.isTrap) {
      const bonus = streak >= 2 ? 15 : 10;
      setScore((s) => s + bonus);
      setStreak((st) => st + 1);
      setFeedback({ id: bubble.id, text: `+${bonus} Caught!`, good: true });
    } else {
      setScore((s) => Math.max(0, s - 5));
      setStreak(0);
      setFeedback({ id: bubble.id, text: '-5 Keep facts!', good: false });
    }
  };

  return (
    <Card className="overflow-hidden border-brand-500/30 bg-surface-elevated p-5 sm:p-6 shadow-card">
      {/* Top Animated AI Progress */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <motion.div
            animate={{ rotate: 360 }}
            transition={{ duration: 3, repeat: Infinity, ease: 'linear' }}
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-white shadow-sm"
          >
            <Sparkles className="h-4 w-4" />
          </motion.div>
          <div>
            <h3 className="text-sm font-semibold text-ink">
              {modelLabel ? `${modelLabel} is analyzing your brief...` : 'AI is analyzing your brief...'}
            </h3>
            <AnimatePresence mode="wait">
              <motion.p
                key={stageIndex}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.2 }}
                className="text-xs text-brand-600 dark:text-brand-400 font-medium"
              >
                {STAGES[stageIndex]}
              </motion.p>
            </AnimatePresence>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Badge variant="brand">
            <Target className="h-3 w-3" />
            Score: {score}
          </Badge>
          {streak >= 2 && (
            <Badge variant="green">
              <Zap className="h-3 w-3" />
              {streak}x Streak
            </Badge>
          )}
        </div>
      </div>

      {/* Shimmering Progress Bar */}
      <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle">
        <motion.div
          className="h-full w-1/3 rounded-full bg-gradient-to-r from-brand-500 via-sky-400 to-emerald-400"
          animate={{ x: ['-100%', '350%'] }}
          transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
        />
      </div>

      {/* Mini-Game Arena */}
      <div className="mt-5">
        <div className="mb-2 flex items-center justify-between text-[11px] text-ink-secondary">
          <span>
            <strong className="text-ink">Mini-Game:</strong> Zap vague scope traps! Leave{' '}
            <span className="text-emerald-600 dark:text-emerald-400 font-medium">
              green facts
            </span>{' '}
            alone.
          </span>
          {feedback && (
            <motion.span
              key={feedback.id}
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              className={`font-semibold ${
                feedback.good
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {feedback.text}
            </motion.span>
          )}
        </div>

        <div className="relative h-52 w-full overflow-hidden rounded-2xl border border-line bg-grid-pattern bg-surface-subtle/50 select-none">
          <AnimatePresence>
            {bubbles.map((b) => (
              <motion.button
                key={b.id}
                type="button"
                onClick={() => handleTapBubble(b)}
                initial={{ opacity: 0, scale: 0.5, y: 12 }}
                animate={{
                  opacity: 1,
                  scale: 1,
                  y: [0, -6, 0],
                }}
                exit={{ opacity: 0, scale: 1.25 }}
                transition={{
                  opacity: { duration: 0.2 },
                  scale: { duration: 0.2 },
                  y: { duration: 2.2, repeat: Infinity, ease: 'easeInOut' },
                }}
                style={{ left: `${b.x}%`, top: `${b.y}%` }}
                className={`absolute flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium shadow-sm transition-transform hover:scale-105 active:scale-95 ${
                  b.isTrap
                    ? 'border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                    : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                }`}
              >
                {b.isTrap ? (
                  <Zap className="h-3 w-3 text-amber-500" />
                ) : (
                  <CheckCircle2 className="h-3 w-3 text-emerald-500" />
                )}
                {b.label}
              </motion.button>
            ))}
          </AnimatePresence>
        </div>
      </div>
    </Card>
  );
}
