import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../contexts/ToastContext';
import { DashboardPage } from '../pages/DashboardPage';
import { RequirementAnalysisPage } from '../pages/RequirementAnalysisPage';
import { SettingsPage } from '../pages/SettingsPage';

const mockGet = vi.fn();
const mockPost = vi.fn();
const mockPatch = vi.fn();

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'u1', name: 'Test User', email: 'test@example.com' },
    loading: false,
    logout: vi.fn(),
    refreshUser: vi.fn(),
  }),
}));

vi.mock('../contexts/ThemeContext', () => ({
  useTheme: () => ({
    theme: 'light',
    resolvedTheme: 'light',
    setTheme: vi.fn(),
    toggleTheme: vi.fn(),
  }),
}));

vi.mock('../lib/api', () => ({
  api: {
    get: (...args: unknown[]) => mockGet(...args),
    post: (...args: unknown[]) => mockPost(...args),
    patch: (...args: unknown[]) => mockPatch(...args),
    postForm: vi.fn(),
  },
}));

describe('Milestone 3 — AI Model Selection UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('displays and persists default AI model in SettingsPage', async () => {
    mockGet.mockResolvedValue({ settings: { defaultAiModel: 'asi1-mini' } });
    mockPatch.mockResolvedValue({ settings: { defaultAiModel: 'asi1-ultra' } });

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <ToastProvider>
          <SettingsPage />
        </ToastProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText('Default AI Model')).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: /asi:one ultra/i }));

    await waitFor(() => {
      expect(mockPatch).toHaveBeenCalledWith('/settings', { defaultAiModel: 'asi1-ultra' });
    });
  });

  it('preselects user default on DashboardPage and sends chosen model on creation', async () => {
    mockGet.mockImplementation(async (path: string) => {
      if (path === '/settings') return { settings: { defaultAiModel: 'asi1' } };
      if (path === '/health') return { aiProvider: 'mock' };
      return [];
    });
    mockPost.mockResolvedValue({ analysis: { id: 'a-new' } });

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <ToastProvider>
          <DashboardPage />
        </ToastProvider>
      </MemoryRouter>
    );

    const select = await screen.findByRole('combobox', { name: /ai model for this analysis/i });
    await waitFor(() => expect(select).toHaveTextContent('ASI:One (asi1)'));

    await user.click(select);
    await user.click(screen.getByRole('option', { name: /gemini \(gemini-3\.5-flash-lite\)/i }));
    await user.type(
      screen.getByLabelText(/informal client request/i),
      'Build a SaaS dashboard with authentication and billing.'
    );
    await user.click(screen.getByRole('button', { name: /analyze request/i }));

    await waitFor(() => {
      expect(mockPost).toHaveBeenCalledWith(
        '/analyses',
        expect.objectContaining({ aiModel: 'gemini-3.5-flash-lite' })
      );
    });
  });

  it('shows read-only model explanation for non-owners on workspace analyses', async () => {
    mockGet.mockResolvedValue({
      analysis: {
        id: 'a1',
        userId: 'owner-1',
        workspaceId: 'ws-1',
        projectTitle: 'Shared Project',
        originalRequest: 'Build a shared client portal.',
        status: 'DRAFT',
        aiModel: 'asi1-ultra',
        confirmedRequirements: [],
        unclearRequirements: [],
        missingInformation: [],
        ambiguityAnalysis: [],
        assumptionAnalysis: [],
        dependencyAnalysis: [],
        createdAt: '',
        updatedAt: '',
      },
      questions: [],
      scopeItems: [],
      access: {
        role: 'EDITOR',
        permissions: {
          canManageMembers: false,
          canEditRequirements: true,
          canTriggerAi: true,
          canAnswerQuestions: true,
          canApproveScope: false,
          canComment: true,
          canDeleteProject: false,
          canChangeModel: false,
        },
      },
    });

    render(
      <MemoryRouter initialEntries={['/analyses/a1/requirements']}>
        <ToastProvider>
          <Routes>
            <Route path="/analyses/:id/requirements" element={<RequirementAnalysisPage />} />
          </Routes>
        </ToastProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText('AI Configuration')).toBeInTheDocument();
    expect(screen.getByText(/model selection is managed by the project owner/i)).toBeInTheDocument();
    expect(screen.queryByLabelText('Selected Model')).not.toBeInTheDocument();
  });
});

