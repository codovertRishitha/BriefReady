import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { AnalysisSummary, ProductTourState } from '../types';
import { useAuth } from './AuthContext';
import { getChapterDef, getStepDef, TOUR_STEPS, TourStepDef } from '../tour/tourConfig';

interface ReviewSession {
  chapter: number;
  stepIndex: number; // index inside chapter.steps
  returnToState: ProductTourState;
}

interface TourContextValue {
  tourState: ProductTourState;
  isOverlayOpen: boolean;
  isPaused: boolean;
  chapterPauseMessage: string | null;
  emptyAnalysisNotice: string | null;
  activeStep: TourStepDef;
  isReviewing: boolean;
  reviewChapterNumber: number | null;
  targetUnavailableReason: string | null;
  nextStep: () => void;
  prevStep: () => void;
  pauseAndClose: () => void;
  skipTour: () => void;
  exitTour: () => void;
  continueTutorial: () => void;
  restartCurrentChapter: () => void;
  startChapter: (chapter: number) => void;
  reviewCompletedChapter: (chapter: number) => void;
  replayFullTour: () => void;
  dismissChapterPause: () => void;
  clearNotices: () => void;
}

const DEFAULT_TOUR: ProductTourState = {
  hasSeen: false,
  status: 'not_started',
  currentChapter: 1,
  currentStep: 1,
  completedChapters: [],
};

const TourContext = createContext<TourContextValue | undefined>(undefined);

export function TourProvider({ children }: { children: React.ReactNode }) {
  const { user, settings } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [tourState, setTourState] = useState<ProductTourState>(DEFAULT_TOUR);
  const [isOverlayOpen, setIsOverlayOpen] = useState(false);
  const [chapterPauseMessage, setChapterPauseMessage] = useState<string | null>(null);
  const [emptyAnalysisNotice, setEmptyAnalysisNotice] = useState<string | null>(null);
  const [targetUnavailableReason, setTargetUnavailableReason] = useState<string | null>(null);
  const [reviewSession, setReviewSession] = useState<ReviewSession | null>(null);

  const autoStartedUserIdRef = useRef<string | null>(null);
  const cachedAnalysisIdRef = useRef<string | null>(null);

  // Sync tour state from authenticated user's server-persisted settings
  useEffect(() => {
    if (!user) {
      setTourState(DEFAULT_TOUR);
      setIsOverlayOpen(false);
      setChapterPauseMessage(null);
      setEmptyAnalysisNotice(null);
      setReviewSession(null);
      autoStartedUserIdRef.current = null;
      cachedAnalysisIdRef.current = null;
      return;
    }

    const serverTour = settings?.productTour ?? DEFAULT_TOUR;
    setTourState({
      hasSeen: Boolean(serverTour.hasSeen),
      status: serverTour.status || 'not_started',
      currentChapter: serverTour.currentChapter || 1,
      currentStep: serverTour.currentStep || 1,
      completedChapters: Array.isArray(serverTour.completedChapters)
        ? serverTour.completedChapters
        : [],
    });
  }, [user, settings]);

  const persistTourState = useCallback(
    async (next: ProductTourState) => {
      setTourState(next);
      if (!user) return;
      try {
        await api.patch('/settings', { productTour: next });
      } catch {
        // Non-blocking; state remains active in memory for this session
      }
    },
    [user]
  );

  // Automatic first-login launch once Dashboard & required target are mounted
  useEffect(() => {
    if (!user || !settings) return;
    if (autoStartedUserIdRef.current === user.id) return;

    const pt = settings.productTour ?? DEFAULT_TOUR;
    if (pt.status === 'not_started' && !pt.hasSeen) {
      if (location.pathname !== '/dashboard') {
        // Wait until navigation reaches /dashboard without marking auto-start as done
        return;
      }
      const checkReady = () => {
        const el = document.querySelector('[data-tour="sidebar-nav"]');
        if (el) {
          autoStartedUserIdRef.current = user.id;
          setIsOverlayOpen(true);
          void persistTourState({
            hasSeen: true,
            status: 'in_progress',
            currentChapter: 1,
            currentStep: 1,
            completedChapters: [],
          });
          return true;
        }
        return false;
      };

      if (!checkReady()) {
        let attempts = 0;
        const timer = window.setInterval(() => {
          attempts += 1;
          if (checkReady() || attempts >= 15) {
            window.clearInterval(timer);
          }
        }, 120);
        return () => window.clearInterval(timer);
      }
      return;
    }

    // Restore unfinished active tour if user refreshed mid-step (never auto-advance past chapter pause)
    if (pt.status === 'in_progress') {
      autoStartedUserIdRef.current = user.id;
      setIsOverlayOpen(true);
    } else if (pt.status === 'paused') {
      autoStartedUserIdRef.current = user.id;
      setIsOverlayOpen(false);
    } else {
      autoStartedUserIdRef.current = user.id;
    }
  }, [user, settings, location.pathname, persistTourState]);

  const resolveUserAnalysisId = useCallback(async (): Promise<string | null> => {
    // Check if currently viewing an /analyses/:id/... route first
    const match = location.pathname.match(/^\/analyses\/([^/]+)/);
    if (match) {
      cachedAnalysisIdRef.current = match[1];
      return match[1];
    }
    if (cachedAnalysisIdRef.current) return cachedAnalysisIdRef.current;

    try {
      const list = await api.get<AnalysisSummary[]>('/analyses?sort=updated');
      if (Array.isArray(list) && list.length > 0) {
        cachedAnalysisIdRef.current = list[0].id;
        return list[0].id;
      }
    } catch {
      // Ignore
    }
    return null;
  }, [location.pathname]);

  const navigateForStep = useCallback(
    async (stepDef: TourStepDef): Promise<boolean> => {
      setTargetUnavailableReason(null);
      setEmptyAnalysisNotice(null);

      let targetPath: string;
      if (typeof stepDef.route === 'function') {
        const analysisId = await resolveUserAnalysisId();
        if (!analysisId) {
          setEmptyAnalysisNotice(
            `Create a real project analysis first to walk through Step ${stepDef.step} (${stepDef.title}). Your tour progress is saved — you can continue once an analysis exists or jump to Chapter 4 (Workspaces & Settings).`
          );
          return false;
        }
        targetPath = stepDef.route(analysisId);
      } else {
        targetPath = stepDef.route;
      }

      if (location.pathname !== targetPath) {
        navigate(targetPath);
      }
      return true;
    },
    [location.pathname, navigate, resolveUserAnalysisId]
  );

  const activeStepNumber = reviewSession
    ? getChapterDef(reviewSession.chapter).steps[reviewSession.stepIndex]
    : tourState.currentStep;
  const activeStep = getStepDef(activeStepNumber);

  // Navigate when overlay opens or active step changes
  useEffect(() => {
    if (!isOverlayOpen) return;
    void navigateForStep(activeStep);
  }, [isOverlayOpen, activeStep, navigateForStep]);

  const nextStep = useCallback(() => {
    if (reviewSession) {
      const ch = getChapterDef(reviewSession.chapter);
      if (reviewSession.stepIndex + 1 < ch.steps.length) {
        setReviewSession({ ...reviewSession, stepIndex: reviewSession.stepIndex + 1 });
      } else {
        // End of review: return cleanly to previously saved state without corrupting progress
        const saved = reviewSession.returnToState;
        setReviewSession(null);
        setTourState(saved);
        setIsOverlayOpen(saved.status === 'in_progress');
      }
      return;
    }

    const current = getStepDef(tourState.currentStep);
    const ch = getChapterDef(current.chapter);
    const isEndOfChapter = current.step === ch.steps[ch.steps.length - 1];

    if (isEndOfChapter) {
      const completed = Array.from(
        new Set([...tourState.completedChapters, current.chapter])
      ).sort();

      if (current.chapter === 4) {
        setIsOverlayOpen(false);
        setChapterPauseMessage(
          'Tour completed! You can replay any chapter anytime from Help → Product Tour.'
        );
        void persistTourState({
          hasSeen: true,
          status: 'completed',
          currentChapter: 4,
          currentStep: 12,
          completedChapters: [1, 2, 3, 4],
        });
        return;
      }

      // Pause at chapter boundary; user must click Continue Tutorial to start next chapter
      const nextChapter = current.chapter + 1;
      const nextFirstStep = getChapterDef(nextChapter).steps[0];
      setIsOverlayOpen(false);
      setChapterPauseMessage(
        `Chapter ${current.chapter} (${ch.title}) complete! Click Continue Tutorial when you're ready for Chapter ${nextChapter}.`
      );
      void persistTourState({
        hasSeen: true,
        status: 'paused',
        currentChapter: nextChapter,
        currentStep: nextFirstStep,
        completedChapters: completed,
      });
      return;
    }

    const nextNum = Math.min(12, current.step + 1);
    const nextDef = getStepDef(nextNum);
    void persistTourState({
      ...tourState,
      hasSeen: true,
      status: 'in_progress',
      currentChapter: nextDef.chapter,
      currentStep: nextNum,
    });
  }, [reviewSession, tourState, persistTourState]);

  const prevStep = useCallback(() => {
    if (reviewSession) {
      if (reviewSession.stepIndex > 0) {
        setReviewSession({ ...reviewSession, stepIndex: reviewSession.stepIndex - 1 });
      }
      return;
    }
    const prevNum = Math.max(1, tourState.currentStep - 1);
    const prevDef = getStepDef(prevNum);
    void persistTourState({
      ...tourState,
      hasSeen: true,
      status: 'in_progress',
      currentChapter: prevDef.chapter,
      currentStep: prevNum,
    });
  }, [reviewSession, tourState, persistTourState]);

  const pauseAndClose = useCallback(() => {
    setIsOverlayOpen(false);
    setEmptyAnalysisNotice(null);
    if (reviewSession) {
      const saved = reviewSession.returnToState;
      setReviewSession(null);
      setTourState(saved);
      return;
    }
    if (tourState.status === 'in_progress') {
      void persistTourState({
        ...tourState,
        hasSeen: true,
        status: 'paused',
      });
    }
  }, [reviewSession, tourState, persistTourState]);

  const skipTour = useCallback(() => {
    setIsOverlayOpen(false);
    setReviewSession(null);
    setChapterPauseMessage(null);
    setEmptyAnalysisNotice(null);
    void persistTourState({
      ...tourState,
      hasSeen: true,
      status: 'skipped',
    });
  }, [tourState, persistTourState]);

  const exitTour = useCallback(() => {
    setIsOverlayOpen(false);
    setReviewSession(null);
    setChapterPauseMessage(null);
    setEmptyAnalysisNotice(null);
    void persistTourState({
      ...tourState,
      hasSeen: true,
      status: 'exited',
    });
  }, [tourState, persistTourState]);

  const continueTutorial = useCallback(() => {
    setChapterPauseMessage(null);
    setEmptyAnalysisNotice(null);
    setReviewSession(null);
    setIsOverlayOpen(true);
    void persistTourState({
      ...tourState,
      hasSeen: true,
      status: 'in_progress',
    });
  }, [tourState, persistTourState]);

  const restartCurrentChapter = useCallback(() => {
    const ch = getChapterDef(tourState.currentChapter);
    setChapterPauseMessage(null);
    setEmptyAnalysisNotice(null);
    setReviewSession(null);
    setIsOverlayOpen(true);
    void persistTourState({
      ...tourState,
      hasSeen: true,
      status: 'in_progress',
      currentStep: ch.steps[0],
    });
  }, [tourState, persistTourState]);

  const startChapter = useCallback(
    (chapterNum: number) => {
      const ch = getChapterDef(chapterNum);
      setChapterPauseMessage(null);
      setEmptyAnalysisNotice(null);
      setReviewSession(null);
      setIsOverlayOpen(true);
      void persistTourState({
        ...tourState,
        hasSeen: true,
        status: 'in_progress',
        currentChapter: ch.chapter,
        currentStep: ch.steps[0],
      });
    },
    [tourState, persistTourState]
  );

  const reviewCompletedChapter = useCallback(
    (chapterNum: number) => {
      setChapterPauseMessage(null);
      setEmptyAnalysisNotice(null);
      setReviewSession({
        chapter: chapterNum,
        stepIndex: 0,
        returnToState: { ...tourState },
      });
      setIsOverlayOpen(true);
    },
    [tourState]
  );

  const replayFullTour = useCallback(() => {
    setChapterPauseMessage(null);
    setEmptyAnalysisNotice(null);
    setReviewSession(null);
    setIsOverlayOpen(true);
    void persistTourState({
      hasSeen: true,
      status: 'in_progress',
      currentChapter: 1,
      currentStep: 1,
      completedChapters: tourState.completedChapters,
    });
  }, [tourState.completedChapters, persistTourState]);

  const isPaused = tourState.status === 'paused' && !isOverlayOpen;

  return (
    <TourContext.Provider
      value={{
        tourState,
        isOverlayOpen,
        isPaused,
        chapterPauseMessage,
        emptyAnalysisNotice,
        activeStep,
        isReviewing: Boolean(reviewSession),
        reviewChapterNumber: reviewSession?.chapter ?? null,
        targetUnavailableReason,
        nextStep,
        prevStep,
        pauseAndClose,
        skipTour,
        exitTour,
        continueTutorial,
        restartCurrentChapter,
        startChapter,
        reviewCompletedChapter,
        replayFullTour,
        dismissChapterPause: () => setChapterPauseMessage(null),
        clearNotices: () => {
          setChapterPauseMessage(null);
          setEmptyAnalysisNotice(null);
        },
      }}
    >
      {children}
      {/* Expose total steps constant for consumers */}
      <span className="sr-only" data-tour-total-steps={TOUR_STEPS.length} />
    </TourContext.Provider>
  );
}

export function useOptionalTour(): TourContextValue | null {
  return useContext(TourContext) ?? null;
}

export function useTour(): TourContextValue {
  const ctx = useContext(TourContext);
  if (!ctx) throw new Error('useTour must be used within TourProvider');
  return ctx;
}
