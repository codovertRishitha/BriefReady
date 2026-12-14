import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AnalyzingExperience } from '../components/common/AnalyzingExperience';
import { ClarificationComposerModal } from '../components/common/ClarificationComposerModal';
import { AppShell } from '../components/layout/AppShell';
import { SpotlightOverlay } from '../components/tour/SpotlightOverlay';
import { ToastProvider } from '../contexts/ToastContext';
import { TourProvider, useTour } from '../contexts/TourContext';
import { openGmailComposeWindow } from '../lib/gmail';
import { LoginPage, RegisterPage } from '../pages/AuthPages';

const mockGet = vi.fn();
const mockPatch = vi.fn();

const stableUser = { id: 'u1', name: 'Alex Tester', email: 'alex@example.com' };
const stableSettings = {
  theme: 'light' as const,
  defaultAiModel: 'asi1-mini' as const,
  productTour: {
    hasSeen: true,
    status: 'completed' as const,
    currentChapter: 4,
    currentStep: 12,
    completedChapters: [1, 2, 3, 4],
  },
};
const mockLogin = vi.fn();
const mockRegister = vi.fn();
const mockLogout = vi.fn();

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: stableUser,
    settings: stableSettings,
    loading: false,
    login: mockLogin,
    register: mockRegister,
    logout: mockLogout,
  }),
}));

vi.mock('../contexts/ThemeContext', () => ({
  useTheme: () => ({
    resolvedTheme: 'light',
    toggleTheme: vi.fn(),
  }),
}));

vi.mock('../lib/api', () => ({
  api: {
    get: (...args: unknown[]) => mockGet(...args),
    patch: (...args: unknown[]) => mockPatch(...args),
    post: vi.fn(),
  },
}));

describe('Milestone A — Core Interaction & Onboarding UX', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGet.mockResolvedValue({ data: [] });
    mockPatch.mockResolvedValue({ data: {} });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('Help and Profile popups close on outside pointerdown, Escape, and restore trigger focus', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <ToastProvider>
          <AppShell title="Dashboard">
            <div data-testid="outside-area">Outside Content</div>
          </AppShell>
        </ToastProvider>
      </MemoryRouter>
    );

    const helpBtn = screen.getByRole('button', { name: /Help and Product Tour/i });
    await user.click(helpBtn);
    expect(screen.getByRole('menu', { name: /Product Tour menu/i })).toBeInTheDocument();

    // Outside pointerdown closes menu
    fireEvent.pointerDown(screen.getByTestId('outside-area'));
    await waitFor(() => {
      expect(screen.queryByRole('menu', { name: /Product Tour menu/i })).not.toBeInTheDocument();
    });

    // Escape closes Profile menu and restores focus to trigger
    const profileBtn = screen.getByRole('button', { name: /Account menu/i });
    await user.click(profileBtn);
    expect(screen.getByRole('menu', { name: /Account menu/i })).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('menu', { name: /Account menu/i })).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(document.activeElement).toBe(profileBtn);
    });
  });

  it('Tour spotlight scrolls once on step mount and syncs via rAF on scroll without scrollIntoView loops', async () => {
    const user = userEvent.setup();
    const scrollIntoViewMock = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoViewMock;

    function ReplayBtn() {
      const { replayFullTour } = useTour();
      return (
        <button type="button" onClick={replayFullTour}>
          Start Tour
        </button>
      );
    }

    const { container } = render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <TourProvider>
          <ReplayBtn />
          <Routes>
            <Route
              path="/dashboard"
              element={
                <div>
                  <aside data-tour="sidebar-nav">Sidebar</aside>
                </div>
              }
            />
          </Routes>
          <SpotlightOverlay />
        </TourProvider>
      </MemoryRouter>
    );

    await user.click(screen.getByRole('button', { name: 'Start Tour' }));
    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument());
    expect(scrollIntoViewMock).toHaveBeenCalledTimes(1);

    // Trigger scroll event -> should NOT call scrollIntoView again
    fireEvent.scroll(window);
    expect(scrollIntoViewMock).toHaveBeenCalledTimes(1);

    // Spotlight ring should not have laggy transition-all class
    const ring = container.querySelector('[aria-hidden="true"]');
    expect(ring?.className).not.toContain('transition-all');
  });

  it('AnalyzingExperience displays selected model name or provider-neutral AI copy', () => {
    const { rerender } = render(<AnalyzingExperience modelLabel="ASI:One Mini" />);
    expect(screen.getByText('ASI:One Mini is analyzing your brief...')).toBeInTheDocument();

    rerender(<AnalyzingExperience />);
    expect(screen.getByText('AI is analyzing your brief...')).toBeInTheDocument();
  });

  it('ClarificationComposerModal explains browser Google session and manual send; openGmailComposeWindow severs opener', () => {
    const fakeDoc = { title: '', body: { innerHTML: '' } };
    const fakeWin = {
      closed: false,
      opener: window,
      document: fakeDoc,
      location: { replace: vi.fn(), href: '' },
    };
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(fakeWin as unknown as Window);

    const ok = openGmailComposeWindow('https://mail.google.com/mail/?view=cm&fs=1');
    expect(ok).toBe(true);
    expect(openSpy).toHaveBeenCalledWith('about:blank', '_blank');
    expect(fakeWin.opener).toBeNull();
    expect(fakeDoc.title).toBe('Opening Gmail compose...');
    expect(fakeWin.location.replace).toHaveBeenCalledWith(
      'https://mail.google.com/mail/?view=cm&fs=1'
    );

    render(
      <MemoryRouter>
        <ToastProvider>
          <ClarificationComposerModal
            open
            onClose={vi.fn()}
            analysisId="a1"
            questions={[
              {
                id: 'q1',
                question: 'Which payment gateway?',
                category: 'Integrations',
                priority: 'HIGH',
                whyItMatters: 'Checkout design',
                resolved: false,
                order: 0,
              } as never,
            ]}
          />
        </ToastProvider>
      </MemoryRouter>
    );

    expect(
      screen.getByText(/Google account currently signed into your browser/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/BriefReady never sends emails automatically/i)).toBeInTheDocument();
  });

  it('LoginPage and RegisterPage render Judge Access guidance with fallback and configured synthetic placeholders', async () => {
    const user = userEvent.setup();
    const { rerender, unmount } = render(
      <MemoryRouter>
        <ToastProvider>
          <LoginPage />
        </ToastProvider>
      </MemoryRouter>
    );

    expect(screen.getByText('Judge Access')).toBeInTheDocument();
    expect(
      screen.getByText(/Sign in using the judge email and password supplied by the team/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/sign into the Google account supplied for judging in this browser/i)
    ).toBeInTheDocument();

    rerender(
      <MemoryRouter>
        <ToastProvider>
          <LoginPage
            judgeAccessEmail="judge-sample@example.com"
            judgeAccessPassword="SamplePass123!"
          />
        </ToastProvider>
      </MemoryRouter>
    );

    expect(screen.getByText('judge-sample@example.com')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Fill Judge Credentials/i }));
    expect(screen.getByLabelText(/Email address/i)).toHaveValue('judge-sample@example.com');
    unmount();

    render(
      <MemoryRouter>
        <ToastProvider>
          <RegisterPage />
        </ToastProvider>
      </MemoryRouter>
    );
    expect(
      screen.getByText(/Already have a judge account\?/i)
    ).toBeInTheDocument();
  });
});
