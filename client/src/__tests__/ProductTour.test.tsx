import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SpotlightOverlay } from '../components/tour/SpotlightOverlay';
import { TourProvider, useTour } from '../contexts/TourContext';
import { TOUR_CHAPTERS, TOUR_STEPS } from '../tour/tourConfig';
import { ProductTourState } from '../types';

const mockGet = vi.fn();
const mockPatch = vi.fn();
const mockPost = vi.fn();

let mockUser: { id: string; name: string; email: string } | null = {
  id: 'u1',
  name: 'Kavish',
  email: 'kavish@example.com',
};
let mockSettings: {
  theme: 'light' | 'dark';
  defaultAiModel: 'asi1-mini';
  productTour: ProductTourState;
} | null = null;

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: mockUser,
    settings: mockSettings,
    loading: false,
    logout: vi.fn(),
  }),
}));

vi.mock('../lib/api', () => ({
  api: {
    get: (...args: unknown[]) => mockGet(...args),
    patch: (...args: unknown[]) => mockPatch(...args),
    post: (...args: unknown[]) => mockPost(...args),
  },
}));

function DashboardStub() {
  return (
    <div>
      <aside data-tour="sidebar-nav">Sidebar</aside>
      <button type="button" data-tour="help-menu">
        Help
      </button>
      <div data-tour="create-analysis-card">Create Analysis</div>
      <textarea data-tour="client-request-input" aria-label="Client Request" />
    </div>
  );
}

function TourTriggerHarness() {
  const { replayFullTour, startChapter } = useTour();
  return (
    <div>
      <button type="button" onClick={replayFullTour}>
        Trigger Replay
      </button>
      <button type="button" onClick={() => startChapter(2)}>
        Jump Chapter 2
      </button>
    </div>
  );
}

function renderWithTour(initialEntry = '/dashboard') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <TourProvider>
        <TourTriggerHarness />
        <Routes>
          <Route path="/dashboard" element={<DashboardStub />} />
          <Route
            path="/analyses/:id/requirements"
            element={
              <div>
                <div data-tour="requirement-findings">Findings</div>
                <div data-tour="analysis-insights">Insights</div>
              </div>
            }
          />
          <Route
            path="/analyses/:id/clarification"
            element={
              <div>
                <div data-tour="clarification-questions">Questions</div>
                <div data-tour="scope-checklist">Scope</div>
                <button type="button" data-tour="compose-email-btn">
                  Compose Message
                </button>
              </div>
            }
          />
          <Route
            path="/analyses/:id/brief"
            element={<div data-tour="final-brief-card">Brief</div>}
          />
          <Route
            path="/analyses/:id/collaboration"
            element={<div data-tour="collaboration-tabs">Collaboration</div>}
          />
          <Route
            path="/workspaces"
            element={<div data-tour="workspaces-overview">Workspaces</div>}
          />
          <Route path="/settings" element={<div data-tour="settings-ai-model">Settings</div>} />
        </Routes>
        <SpotlightOverlay />
      </TourProvider>
    </MemoryRouter>
  );
}

describe('Phase 6 — Guided Product Tour', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUser = { id: 'u1', name: 'Kavish', email: 'kavish@example.com' };
    mockSettings = {
      theme: 'light',
      defaultAiModel: 'asi1-mini',
      productTour: {
        hasSeen: false,
        status: 'not_started',
        currentChapter: 1,
        currentStep: 1,
        completedChapters: [],
      },
    };
    mockPatch.mockResolvedValue({ data: {} });
    mockGet.mockResolvedValue({ data: { analyses: [] } });
  });

  it('defines 4 chapters and 12 steps matching Phase 5 structure without obsolete features', () => {
    expect(TOUR_CHAPTERS).toHaveLength(4);
    expect(TOUR_STEPS).toHaveLength(12);

    const allCopy = TOUR_STEPS.map((s) => `${s.title} ${s.description}`).join(' ');
    expect(allCopy).not.toMatch(/Slack/i);
    expect(allCopy).not.toMatch(/Judge Demo/i);
    expect(allCopy).toContain('PDF, DOCX, or TXT');
    expect(allCopy).toContain('Gmail');
    expect(allCopy).toContain('Project Collaboration');

    const step10 = TOUR_STEPS.find((s) => s.step === 10);
    expect(step10?.title).toContain('Project Collaboration');
    expect(step10?.title).not.toMatch(/Step 4/i);
  });

  it('auto-launches on first login to /dashboard and persists in_progress state', async () => {
    renderWithTour('/dashboard');

    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });
    expect(screen.getByText('Dashboard & Navigation')).toBeInTheDocument();
    expect(screen.getByText(/Step 1 of 12/i)).toBeInTheDocument();

    expect(mockPatch).toHaveBeenCalledWith('/settings', {
      productTour: {
        hasSeen: true,
        status: 'in_progress',
        currentChapter: 1,
        currentStep: 1,
        completedChapters: [],
      },
    });
  });

  it('pauses at chapter end (Step 3), shows Continue Tutorial pill, and supports reviewing completed chapter without losing progress', async () => {
    const user = userEvent.setup();
    renderWithTour('/dashboard');

    await waitFor(() => {
      expect(screen.getByText('Dashboard & Navigation')).toBeInTheDocument();
    });

    // Step 1 -> Step 2
    await user.click(screen.getByRole('button', { name: /Next/i }));
    expect(screen.getByText('Creating an Analysis')).toBeInTheDocument();

    // Step 2 -> Step 3
    await user.click(screen.getByRole('button', { name: /Next/i }));
    expect(screen.getByText('Providing Client Requirements')).toBeInTheDocument();

    // Step 3 -> Complete Chapter 1 (pauses before Chapter 2)
    await user.click(screen.getByRole('button', { name: /Complete Chapter 1/i }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(screen.getByText(/Chapter 1 \(Getting Started\) complete!/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Continue Tutorial/i })).toBeInTheDocument();

    // Verify persisted state paused at Chapter 2, Step 4
    expect(mockPatch).toHaveBeenLastCalledWith('/settings', {
      productTour: {
        hasSeen: true,
        status: 'paused',
        currentChapter: 2,
        currentStep: 4,
        completedChapters: [1],
      },
    });

    // Open Continue Tutorial menu and review Chapter 1
    await user.click(screen.getByRole('button', { name: /Continue Tutorial/i }));
    await user.click(screen.getByRole('menuitem', { name: /Ch\. 1: Getting Started/i }));

    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });
    expect(screen.getByText(/Reviewing Ch\. 1/i)).toBeInTheDocument();

    // Close review -> should still be paused at Chapter 2 (Continue Tutorial pill remains)
    await user.click(screen.getByRole('button', { name: /Close tour/i }));
    expect(screen.getByRole('button', { name: /Continue Tutorial/i })).toBeInTheDocument();
  });

  it('handles empty analysis list gracefully without creating fake data or calling AI', async () => {
    const user = userEvent.setup();
    mockSettings = {
      theme: 'light',
      defaultAiModel: 'asi1-mini',
      productTour: {
        hasSeen: true,
        status: 'paused',
        currentChapter: 2,
        currentStep: 4,
        completedChapters: [1],
      },
    };
    mockGet.mockResolvedValue({ data: { analyses: [] } });

    renderWithTour('/dashboard');

    await user.click(screen.getByRole('button', { name: /Jump Chapter 2/i }));

    await waitFor(() => {
      expect(screen.getByText(/Create a real project analysis first to walk through/i)).toBeInTheDocument();
    });
    expect(mockPost).not.toHaveBeenCalled();
  });

  it('navigates across routes when an existing analysis is available and supports Skip Tutorial', async () => {
    const user = userEvent.setup();
    mockSettings = {
      theme: 'light',
      defaultAiModel: 'asi1-mini',
      productTour: {
        hasSeen: true,
        status: 'paused',
        currentChapter: 2,
        currentStep: 4,
        completedChapters: [1],
      },
    };
    mockGet.mockResolvedValue({
      data: { analyses: [{ id: 'analysis-123', title: 'Real Project' }] },
    });

    renderWithTour('/dashboard');

    await user.click(screen.getByRole('button', { name: /Jump Chapter 2/i }));

    await waitFor(() => {
      expect(screen.getByText('Requirement Findings')).toBeInTheDocument();
    });
    expect(screen.queryByTestId('tour-target-fallback')).toBeNull(); // real target found

    await user.click(screen.getByRole('button', { name: /Skip Tutorial/i }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(mockPatch).toHaveBeenLastCalledWith('/settings', {
      productTour: {
        hasSeen: true,
        status: 'skipped',
        currentChapter: 2,
        currentStep: 4,
        completedChapters: [1],
      },
    });
  });
});
