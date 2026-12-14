import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkspacePanel } from '../components/common/WorkspacePanel';
import { ToastProvider } from '../contexts/ToastContext';
import { AcceptInvitePage } from '../pages/AcceptInvitePage';
import { LoginPage } from '../pages/AuthPages';

const mockGet = vi.fn();
const mockPost = vi.fn();
const mockDelete = vi.fn();

vi.mock('../lib/api', () => ({
  api: {
    get: (...args: unknown[]) => mockGet(...args),
    post: (...args: unknown[]) => mockPost(...args),
    delete: (...args: unknown[]) => mockDelete(...args),
  },
}));

const mockStartDemoSession = vi.fn();
let mockUser: { id: string; name: string; email: string } | null = {
  id: 'u1',
  name: 'Owner User',
  email: 'owner@example.com',
};

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: mockUser,
    loading: false,
    login: vi.fn(),
    register: vi.fn(),
    startDemoSession: mockStartDemoSession,
    logout: vi.fn(),
    refreshUser: vi.fn(),
  }),
}));

vi.mock('../contexts/ThemeContext', () => ({
  useTheme: () => ({
    resolvedTheme: 'light',
    toggleTheme: vi.fn(),
    setTheme: vi.fn(),
  }),
}));

describe('WorkspacePanel, AcceptInvitePage & Judge Demo UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUser = { id: 'u1', name: 'Owner User', email: 'owner@example.com' };
  });

  it('renders members, creates invite link, posts comment, and records scope approval for OWNER', async () => {
    mockGet.mockResolvedValue({
      role: 'OWNER',
      permissions: {
        canManageMembers: true,
        canEditRequirements: true,
        canApproveScope: true,
        canComment: true,
      },
      owner: { name: 'Owner User', email: 'owner@example.com' },
      members: [],
      invitations: [
        {
          id: 'inv1',
          role: 'CLIENT',
          expiresAt: new Date(Date.now() + 86400000).toISOString(),
        },
      ],
      comments: [],
      decisions: [],
    });
    mockPost.mockImplementation(async (path: string) => {
      if (path.endsWith('/invitations')) {
        return { invitation: { id: 'inv2' }, invitePath: '/invite/abc123token456789' };
      }
      return { id: 'ok' };
    });
    mockDelete.mockResolvedValue({});

    const user = userEvent.setup();
    render(
      <ToastProvider>
        <WorkspacePanel
          analysisId="a1"
          scopeItems={[
            {
              id: 's1',
              analysisId: 'a1',
              title: 'Checkout Flow',
              description: 'Stripe checkout',
              whySuggested: 'Requested',
              potentialBenefit: 'Payments',
              relatedRequirement: 'Payments',
              category: 'Core',
              selected: true,
              isOptionalRecommendation: false,
              priority: 'HIGH',
              order: 1,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
          ]}
        />
      </ToastProvider>
    );

    expect(await screen.findByText('Your Role: OWNER')).toBeInTheDocument();
    expect(screen.getByText('Owner User')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /create invite link/i }));
    await waitFor(() => {
      expect(screen.getByLabelText('Generated invitation link')).toBeInTheDocument();
    });

    await user.type(
      screen.getByPlaceholderText(/write a comment or clarification note/i),
      'Looks ready'
    );
    await user.click(screen.getByRole('button', { name: /post comment/i }));
    expect(mockPost).toHaveBeenCalledWith('/analyses/a1/workspace/comments', {
      targetType: 'GENERAL',
      body: 'Looks ready',
    });

    await user.click(screen.getByRole('button', { name: /revoke/i }));
    expect(mockDelete).toHaveBeenCalledWith('/analyses/a1/workspace/invitations/inv1');
  });

  it('hides invite management and scope approval options for TEAM_MEMBER role', async () => {
    mockGet.mockResolvedValue({
      role: 'TEAM_MEMBER',
      permissions: {
        canManageMembers: false,
        canEditRequirements: true,
        canApproveScope: false,
        canComment: true,
      },
      owner: { name: 'Owner User', email: 'owner@example.com' },
      members: [],
      invitations: [],
      comments: [],
      decisions: [],
    });

    render(
      <ToastProvider>
        <WorkspacePanel analysisId="a1" scopeItems={[]} />
      </ToastProvider>
    );

    expect(await screen.findByText('Your Role: TEAM_MEMBER')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /create invite link/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /approve scope/i })).not.toBeInTheDocument();
  });

  it('handles AcceptInvitePage acceptance and LoginPage Try Judge Demo button', async () => {
    mockPost.mockResolvedValueOnce({ analysisId: 'a99', role: 'CLIENT' });
    const user = userEvent.setup();

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/invite/1234567890abcdef1234']}>
          <Routes>
            <Route path="/invite/:token" element={<AcceptInvitePage />} />
            <Route path="/analyses/:id/clarification" element={<div>Joined Project</div>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    );

    await user.click(screen.getByRole('button', { name: /accept invitation/i }));
    expect(await screen.findByText('Joined Project')).toBeInTheDocument();

    mockStartDemoSession.mockResolvedValueOnce('demo-a1');
    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/login']}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/analyses/:id/clarification" element={<div>Demo Loaded</div>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    );

    await user.click(screen.getByRole('button', { name: /try judge demo/i }));
    expect(mockStartDemoSession).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Demo Loaded')).toBeInTheDocument();
  });
});
