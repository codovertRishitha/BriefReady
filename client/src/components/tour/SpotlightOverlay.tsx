import { ArrowLeft, ArrowRight, CheckCircle2, ChevronUp, Play, RotateCcw, Sparkles, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTour } from '../../contexts/TourContext';
import { getChapterDef, TOUR_CHAPTERS, TOUR_STEPS } from '../../tour/tourConfig';
import { Badge, Button } from '../ui/Primitives';

interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export function SpotlightOverlay() {
  const {
    tourState,
    isOverlayOpen,
    isPaused,
    chapterPauseMessage,
    emptyAnalysisNotice,
    activeStep,
    isReviewing,
    reviewChapterNumber,
    nextStep,
    prevStep,
    pauseAndClose,
    skipTour,
    exitTour,
    continueTutorial,
    restartCurrentChapter,
    reviewCompletedChapter,
    startChapter,
    dismissChapterPause,
  } = useTour();

  const [targetRect, setTargetRect] = useState<TargetRect | null>(null);
  const [targetMissing, setTargetMissing] = useState(false);
  const [continueMenuOpen, setContinueMenuOpen] = useState(false);
  const rafRef = useRef<number | null>(null);
  const observedElRef = useRef<HTMLElement | null>(null);

  const measureTarget = useCallback(
    (shouldScroll = false): HTMLElement | null => {
      if (!isOverlayOpen || emptyAnalysisNotice) {
        setTargetRect(null);
        return null;
      }
      const el = document.querySelector(`[data-tour="${activeStep.target}"]`) as HTMLElement | null;
      if (!el) {
        return null;
      }

      if (shouldScroll && typeof el.scrollIntoView === 'function') {
        const prefersReduced =
          typeof window.matchMedia === 'function' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        el.scrollIntoView({ block: 'nearest', behavior: prefersReduced ? 'auto' : 'smooth' });
      }

      const rect = el.getBoundingClientRect();
      setTargetRect((prev) => {
        if (
          prev &&
          Math.abs(prev.top - rect.top) < 0.5 &&
          Math.abs(prev.left - rect.left) < 0.5 &&
          Math.abs(prev.width - rect.width) < 0.5 &&
          Math.abs(prev.height - rect.height) < 0.5
        ) {
          return prev;
        }
        return {
          top: rect.top,
          left: rect.left,
          width: rect.width,
          height: rect.height,
        };
      });
      setTargetMissing(false);
      return el;
    },
    [isOverlayOpen, emptyAnalysisNotice, activeStep.target]
  );

  // Bounded target lookup after route transitions (scrolls into view once per step)
  useEffect(() => {
    if (!isOverlayOpen || emptyAnalysisNotice) {
      observedElRef.current = null;
      setTargetRect(null);
      setTargetMissing(false);
      return;
    }

    setTargetMissing(false);
    const found = measureTarget(true);
    if (found) {
      observedElRef.current = found;
      return;
    }

    let attempts = 0;
    const interval = window.setInterval(() => {
      attempts += 1;
      const el = measureTarget(true);
      if (el) {
        observedElRef.current = el;
        window.clearInterval(interval);
      } else if (attempts >= 16) {
        observedElRef.current = null;
        window.clearInterval(interval);
        setTargetRect(null);
        setTargetMissing(true);
      }
    }, 150);

    return () => window.clearInterval(interval);
  }, [isOverlayOpen, emptyAnalysisNotice, activeStep.step, measureTarget]);

  // Keep spotlight synchronized via rAF on scroll (including nested scroll containers), resize, and target layout changes
  useEffect(() => {
    if (!isOverlayOpen || emptyAnalysisNotice) return;

    const scheduleMeasure = () => {
      if (rafRef.current !== null) return;
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null;
        measureTarget(false);
      });
    };

    window.addEventListener('resize', scheduleMeasure);
    window.addEventListener('orientationchange', scheduleMeasure);
    window.addEventListener('scroll', scheduleMeasure, { capture: true, passive: true });

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      const el =
        observedElRef.current ??
        (document.querySelector(`[data-tour="${activeStep.target}"]`) as HTMLElement | null);
      if (el) {
        resizeObserver = new ResizeObserver(scheduleMeasure);
        resizeObserver.observe(el);
      }
    }

    return () => {
      window.removeEventListener('resize', scheduleMeasure);
      window.removeEventListener('orientationchange', scheduleMeasure);
      window.removeEventListener('scroll', scheduleMeasure, true);
      if (resizeObserver) {
        resizeObserver.disconnect();
      }
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [isOverlayOpen, emptyAnalysisNotice, activeStep.target, activeStep.step, measureTarget]);

  // Escape closes/pauses overlay
  useEffect(() => {
    if (!isOverlayOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        pauseAndClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOverlayOpen, pauseAndClose]);

  const chapterDef = getChapterDef(activeStep.chapter);
  const isChapterEnd = activeStep.step === chapterDef.steps[chapterDef.steps.length - 1];

  // Calculate desktop/tablet card position avoiding covering target
  const cardStyle: React.CSSProperties = (() => {
    if (typeof window === 'undefined' || window.innerWidth < 640 || !targetRect) {
      return {};
    }
    const cardWidth = Math.min(380, window.innerWidth - 32);
    const spaceBelow = window.innerHeight - (targetRect.top + targetRect.height);
    const placeBelow = spaceBelow >= 230 || targetRect.top < 230;
    const top = placeBelow
      ? Math.min(window.innerHeight - 250, targetRect.top + targetRect.height + 14)
      : Math.max(16, targetRect.top - 240);
    const left = Math.max(16, Math.min(targetRect.left, window.innerWidth - cardWidth - 16));
    return { top, left, width: cardWidth };
  })();

  return (
    <>
      {/* Chapter completion / pause toast banner */}
      {chapterPauseMessage && !isOverlayOpen && (
        <div
          role="status"
          className="fixed bottom-20 right-4 z-40 max-w-sm rounded-xl border border-brand-500/30 bg-surface-elevated p-4 shadow-card sm:bottom-16 sm:right-6"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-ink">
              <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
              <span>Progress Saved</span>
            </div>
            <button
              type="button"
              onClick={dismissChapterPause}
              aria-label="Dismiss notification"
              className="text-ink-muted hover:text-ink"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">{chapterPauseMessage}</p>
        </div>
      )}

      {/* Persistent Continue Tutorial Pill when paused */}
      {isPaused && (
        <div
          className="fixed bottom-4 right-4 z-40 sm:bottom-6 sm:right-6"
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        >
          {continueMenuOpen && (
            <div
              role="menu"
              aria-label="Tutorial options"
              className="mb-2 w-64 rounded-xl border border-line bg-surface-elevated p-1.5 shadow-card text-xs"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setContinueMenuOpen(false);
                  continueTutorial();
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left font-medium text-ink hover:bg-surface-subtle"
              >
                <Play className="h-3.5 w-3.5 text-brand-500" />
                Continue Tutorial (Step {tourState.currentStep}/{TOUR_STEPS.length})
              </button>

              {tourState.completedChapters.length > 0 && (
                <div className="my-1 border-t border-line pt-1">
                  <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                    Review Completed Chapter
                  </div>
                  {tourState.completedChapters.map((cNum) => {
                    const cDef = getChapterDef(cNum);
                    return (
                      <button
                        key={cNum}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setContinueMenuOpen(false);
                          reviewCompletedChapter(cNum);
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-ink-secondary hover:bg-surface-subtle hover:text-ink"
                      >
                        <span>
                          Ch. {cNum}: {cDef.title}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setContinueMenuOpen(false);
                  restartCurrentChapter();
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-ink-secondary hover:bg-surface-subtle hover:text-ink"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Restart Current Chapter
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setContinueMenuOpen(false);
                  exitTour();
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-rose-600 hover:bg-rose-500/10 dark:text-rose-400"
              >
                <X className="h-3.5 w-3.5" />
                Exit Tutorial
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setContinueMenuOpen((o) => !o)}
            aria-expanded={continueMenuOpen}
            className="inline-flex items-center gap-2 rounded-full border border-brand-500/40 bg-brand-600 px-4 py-2 text-xs font-medium text-white shadow-card hover:bg-brand-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Continue Tutorial</span>
            <ChevronUp className={`h-3.5 w-3.5 transition-transform ${continueMenuOpen ? 'rotate-180' : ''}`} />
          </button>
        </div>
      )}

      {/* Active Tour Spotlight + Card */}
      {isOverlayOpen && (
        <div className="fixed inset-0 z-50 pointer-events-none">
          {/* Subtle non-blocking backdrop */}
          <div className="fixed inset-0 bg-slate-950/45 pointer-events-auto" onClick={pauseAndClose} />

          {/* Spotlight highlight ring */}
          {targetRect && (
            <div
              aria-hidden="true"
              className="fixed rounded-xl ring-2 ring-brand-500 shadow-[0_0_0_9999px_rgba(2,6,23,0.45)] pointer-events-none"
              style={{
                top: Math.max(0, targetRect.top - 4),
                left: Math.max(0, targetRect.left - 4),
                width: targetRect.width + 8,
                height: targetRect.height + 8,
              }}
            />
          )}

          {/* Contextual Card (desktop/tablet floating) or Bottom Sheet (mobile) */}
          <div
            role="dialog"
            aria-modal="false"
            aria-label={`Product Tour: ${activeStep.title}`}
            style={cardStyle}
            className="pointer-events-auto fixed bottom-0 left-0 right-0 z-10 max-h-[85dvh] overflow-y-auto rounded-t-2xl border border-line bg-surface-elevated p-5 shadow-card sm:bottom-auto sm:rounded-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="brand">
                  Chapter {activeStep.chapter} of {TOUR_CHAPTERS.length}
                </Badge>
                <Badge variant="neutral">
                  Step {activeStep.step} of {TOUR_STEPS.length}
                </Badge>
                {isReviewing && (
                  <Badge variant="amber">Reviewing Ch. {reviewChapterNumber}</Badge>
                )}
              </div>
              <button
                type="button"
                onClick={pauseAndClose}
                aria-label="Close tour"
                className="rounded-lg p-1 text-ink-muted hover:bg-surface-subtle hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <h3 className="mt-2.5 text-sm font-semibold text-ink">{activeStep.title}</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
              {activeStep.description}
            </p>

            {emptyAnalysisNotice && (
              <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300 space-y-2">
                <p>{emptyAnalysisNotice}</p>
                <Button size="sm" variant="secondary" onClick={() => startChapter(4)}>
                  Jump to Chapter 4 (Workspaces &amp; Settings)
                </Button>
              </div>
            )}

            {targetMissing && !emptyAnalysisNotice && (
              <p className="mt-2 text-[11px] text-amber-600 dark:text-amber-400">
                This element is not currently visible for your role or current page state. You can continue to the next step.
              </p>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
              <button
                type="button"
                onClick={skipTour}
                className="text-[11px] font-medium text-ink-muted hover:text-ink hover:underline"
              >
                Skip Tutorial
              </button>

              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={activeStep.step === 1 && !isReviewing}
                  onClick={prevStep}
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back
                </Button>
                <Button size="sm" onClick={nextStep}>
                  <span>
                    {isReviewing && isChapterEnd
                      ? 'Finish Review'
                      : isChapterEnd && activeStep.chapter === 4
                      ? 'Finish Tour'
                      : isChapterEnd
                      ? `Complete Chapter ${activeStep.chapter}`
                      : 'Next'}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
