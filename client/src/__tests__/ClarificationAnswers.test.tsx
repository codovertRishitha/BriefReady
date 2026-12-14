import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../contexts/ToastContext';
import { ClarificationScopePage } from '../pages/ClarificationScopePage';

const mockGet = vi.fn();
const mockPost = vi.fn();
const mockPatch = vi.fn();
const mockDelete = vi.fn();

let mockUser = { id: 'u-client', name: 'Client Reviewer', email: 'client@example.com' };

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: mockUser,
    loading: false,
    logout: vi.fn(),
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
    post: (...args: unknown[]) => mockPost(...args),
    patch: (...args: unknown[]) => mockPatch(...args),
    delete: (...args: unknown[]) => mockDelete(...args),
  },
}));

function baseBundle(role: 'CLIENT_REVIEWER' | 'VIEWER', resolved = false) {
  return {
    analysis: {
      id: 'a1',
      userId: 'u-owner',
      projectTitle: 'Storefront Redesign',
      originalRequest: 'Redesign storefront with Stripe checkout.',
      status: 'DRAFT',
      confirmedRequirements: [],
      unclearRequirements: [],
      missingInformation: [],
      ambiguityAnalysis: [],
      assumptionAnalysis: [],
      dependencyAnalysis: [],
      finalBrief: '# Project Brief: Storefront Redesign',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    questions: [
      {
        id: 'q1',
        analysisId: 'a1',
        question: 'Which payment methods must be enabled?',
        category: 'Payments',
        relatedRequirement: 'Checkout',
        whyItMatters: 'Determines Stripe integration scope.',
        priority: 'HIGH',
        resolved,
        clientResponse: resolved ? 'Cards and Apple Pay.' : '',
        clientRespondedBy: resolved
          ? { id: 'u-client', name: 'Client Reviewer', email: 'client@example.com' }
          : null,
        clientRespondedAt: resolved ? '2026-12-13T18:00:00.000Z' : null,
        order: 1,
        createdAt: '',
        updatedAt: '',
      },
    ],
    deletedQuestions: [],
    scopeItems: [],
    shareLinks: [],
    access: {
      role,
      permissions: {
        canManageMembers: false,
        canEditRequirements: false,
        canTriggerAi: false,
        canAnswerQuestions: role === 'CLIENT_REVIEWER',
        canApproveScope: role === 'CLIENT_REVIEWER',
        canComment: role === 'CLIENT_REVIEWER',
        canDeleteProject: false,
      },
    },
  };
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/analyses/a1/clarification']}>
      <ToastProvider>
        <Routes>
          <Route path="/analyses/:id/clarification" element={<ClarificationScopePage />} />
        </Routes>
      </ToastProvider>
    </MemoryRouter>
  );
}

describe('ClarificationScopePage — CLIENT_REVIEWER Answer UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUser = { id: 'u-client', name: 'Client Reviewer', email: 'client@example.com' };
  });

  it('allows CLIENT_REVIEWER to submit and edit their own answer while unresolved', async () => {
    mockGet.mockImplementation(async (path: string) => {
      if (path === '/analyses/a1') return baseBundle('CLIENT_REVIEWER', false);
      return {
        role: 'CLIENT_REVIEWER',
        permissions: {
          canManageMembers: false,
          canEditRequirements: false,
          canApproveScope: true,
          canComment: true,
        },
        owner: { name: 'Owner', email: 'owner@example.com' },
        members: [],
        invitations: [],
        comments: [],
        decisions: [],
      };
    });

    mockPost.mockResolvedValueOnce({
      ...baseBundle('CLIENT_REVIEWER', false).questions[0],
      clientResponse: 'Stripe cards only.',
      clientRespondedBy: { id: 'u-client', name: 'Client Reviewer', email: 'client@example.com' },
      clientRespondedAt: '2026-12-13T19:00:00.000Z',
    });

    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText('Which payment methods must be enabled?')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /mark resolved/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /compose message/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /submit answer/i }));
    await user.type(screen.getByLabelText('Clarification answer'), 'Stripe cards only.');
    await user.click(screen.getByRole('button', { name: /submit answer/i }));

    await waitFor(() => {
      expect(mockPost).toHaveBeenCalledWith('/analyses/a1/questions/q1/answer', {
        response: 'Stripe cards only.',
      });
    });
    expect(await screen.findByText('Stripe cards only.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /edit answer/i })).toBeInTheDocument();
  });

  it('locks resolved questions and keeps VIEWER read-only', async () => {
    mockUser = { id: 'u-viewer', name: 'Viewer User', email: 'viewer@example.com' };
    mockGet.mockImplementation(async (path: string) => {
      if (path === '/analyses/a1') return baseBundle('VIEWER', true);
      return {
        role: 'VIEWER',
        permissions: {
          canManageMembers: false,
          canEditRequirements: false,
          canApproveScope: false,
          canComment: false,
        },
        owner: { name: 'Owner', email: 'owner@example.com' },
        members: [],
        invitations: [],
        comments: [],
        decisions: [],
      };
    });

    renderPage();

    expect(await screen.findByText('Cards and Apple Pay.')).toBeInTheDocument();
    expect(screen.getByText(/responses are locked/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /submit answer/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /edit answer/i })).not.toBeInTheDocument();
    expect(screen.queryByTitle('Edit question')).not.toBeInTheDocument();
  });
});
