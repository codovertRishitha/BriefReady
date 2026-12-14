import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { CollaborationHubPage } from '../pages/CollaborationHubPage';

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'u1', name: 'Kavish', email: 'kavish@example.com', createdAt: '', updatedAt: '' },
    settings: { id: 's1', userId: 'u1', theme: 'light' },
    loading: false,
    logout: vi.fn(),
  }),
}));

vi.mock('../contexts/ThemeContext', () => ({
  useTheme: () => ({ theme: 'light', resolvedTheme: 'light', setTheme: vi.fn(), toggleTheme: vi.fn() }),
}));

describe('CollaborationHubPage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders empty state when user has no accessible projects or pending requests', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({
      projects: [],
      pendingAccessRequests: [],
    });

    render(
      <MemoryRouter initialEntries={['/collaboration']}>
        <ToastProvider>
          <CollaborationHubPage />
        </ToastProvider>
      </MemoryRouter>
    );

    expect(screen.getByText(/loading collaboration hub/i)).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByText(/no accessible projects yet/i)).toBeInTheDocument()
    );
    expect(screen.getByText(/no pending access requests to review/i)).toBeInTheDocument();
  });

  it('filters owned, shared, and workspace projects and displays authorized pending requests', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({
      projects: [
        {
          id: 'p1',
          projectTitle: 'Owned Private Brief',
          status: 'DRAFT',
          memberRole: 'PROJECT_OWNER',
          isOwner: true,
          workspaceId: null,
          workspaceName: null,
          memberCount: 0,
          pendingRequestCount: 0,
          createdAt: '2026-12-01T00:00:00.000Z',
          updatedAt: '2026-12-02T00:00:00.000Z',
        },
        {
          id: 'p2',
          projectTitle: 'Shared Workspace Brief',
          status: 'IN_REVIEW',
          memberRole: 'EDITOR',
          isOwner: false,
          workspaceId: 'w1',
          workspaceName: 'Product Studio',
          memberCount: 2,
          pendingRequestCount: 0,
          createdAt: '2026-12-01T00:00:00.000Z',
          updatedAt: '2026-12-03T00:00:00.000Z',
        },
      ],
      pendingAccessRequests: [
        {
          id: 'r1',
          analysisId: 'p1',
          projectTitle: 'Owned Private Brief',
          workspaceId: 'w1',
          workspaceName: 'Product Studio',
          message: 'Need editor access',
          createdAt: '2026-12-03T00:00:00.000Z',
          user: { id: 'u2', name: 'Rishi', email: 'rishi@example.com' },
        },
      ],
    });

    render(
      <MemoryRouter initialEntries={['/collaboration']}>
        <ToastProvider>
          <CollaborationHubPage />
        </ToastProvider>
      </MemoryRouter>
    );

    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Owned Private Brief' })).toBeInTheDocument()
    );
    expect(screen.getByRole('heading', { name: 'Shared Workspace Brief' })).toBeInTheDocument();
    expect(screen.getByText('Rishi')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /review in access & members/i })
    ).toHaveAttribute('href', '/analyses/p1/collaboration');

    // Filter: Owned by me
    fireEvent.click(screen.getByRole('tab', { name: /owned by me/i }));
    expect(screen.getByRole('heading', { name: 'Owned Private Brief' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Shared Workspace Brief' })).not.toBeInTheDocument();

    // Filter: Shared with me
    fireEvent.click(screen.getByRole('tab', { name: /shared with me/i }));
    expect(screen.queryByRole('heading', { name: 'Owned Private Brief' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Shared Workspace Brief' })).toBeInTheDocument();

    // Filter: Workspace projects
    fireEvent.click(screen.getByRole('tab', { name: /workspace projects/i }));
    expect(screen.getByRole('heading', { name: 'Shared Workspace Brief' })).toBeInTheDocument();
  });
});
