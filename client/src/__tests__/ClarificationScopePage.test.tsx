import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { ClarificationScopePage } from '../pages/ClarificationScopePage';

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

const sampleBundle = {
  analysis: {
    id: 'a1',
    userId: 'u1',
    projectTitle: 'Storefront Redesign',
    originalRequest: 'Build a clothing store with Stripe checkout.',
    status: 'DRAFT',
    confirmedRequirements: [
      {
        id: 'r1',
        title: 'Checkout',
        description: 'Stripe checkout',
        evidence: 'Stripe checkout',
        category: 'Payments',
        status: 'CONFIRMED',
      },
    ],
    unclearRequirements: [],
    missingInformation: [],
    ambiguityAnalysis: [],
    assumptionAnalysis: [],
    dependencyAnalysis: [],
    finalBrief: '# Project Brief: Storefront Redesign',
    briefSyncStatus: 'SYNCED',
    briefManualOverride: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  questions: [
    {
      id: 'q1',
      analysisId: 'a1',
      question: 'Which currencies are supported?',
      category: 'Payments',
      relatedRequirement: 'Checkout',
      whyItMatters: 'Needed for Stripe config',
      priority: 'HIGH',
      resolved: false,
      order: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  ],
  deletedQuestions: [],
  scopeItems: [
    {
      id: 's1',
      analysisId: 'a1',
      title: 'Stripe Checkout Flow',
      description: 'Integrate Stripe payment intent',
      whySuggested: 'Core',
      potentialBenefit: 'Payments',
      relatedRequirement: 'Checkout',
      category: 'Core',
      selected: true,
      isOptionalRecommendation: false,
      priority: 'HIGH',
      order: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  ],
  shareLinks: [],
};

describe('ClarificationScopePage', () => {
  it('shows synced badge, regenerates via sync endpoint, and protects manual edits', async () => {
    vi.spyOn(api, 'get').mockResolvedValue(sampleBundle);
    const postSpy = vi.spyOn(api, 'post').mockResolvedValue({
      updated: true,
      reason: 'SYNCED',
      status: 'SYNCED',
      analysis: {
        ...sampleBundle.analysis,
        finalBrief: '# Project Brief: Storefront Redesign\n\nSynced content',
      },
    });
    const patchSpy = vi.spyOn(api, 'patch').mockResolvedValue({
      ...sampleBundle.analysis,
      finalBrief: '# Manual Edit',
      briefManualOverride: true,
      briefSyncStatus: 'MANUAL_OVERRIDE',
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/analyses/a1/clarification']}>
        <ToastProvider>
          <Routes>
            <Route path="/analyses/:id/clarification" element={<ClarificationScopePage />} />
          </Routes>
        </ToastProvider>
      </MemoryRouter>
    );

    await waitFor(() =>
      expect(screen.getByText('Which currencies are supported?')).toBeInTheDocument()
    );
    expect(screen.getByText('Brief up to date')).toBeInTheDocument();

    // Regenerate calls server brief sync endpoint
    await user.click(screen.getByRole('button', { name: /regenerate brief/i }));
    await waitFor(() =>
      expect(postSpy).toHaveBeenCalledWith('/analyses/a1/brief/sync', { force: true })
    );

    // Manual edit sets manual override protection and saves with flag
    const editor = screen.getByLabelText(/editable final project brief/i);
    await user.clear(editor);
    await user.type(editor, '# Manual Edit');
    expect(screen.getByText('Manual edits preserved')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /save brief/i }));

    await waitFor(() =>
      expect(patchSpy).toHaveBeenCalledWith('/analyses/a1', {
        finalBrief: '# Manual Edit',
        briefManualOverride: true,
      })
    );
  });

  it('shows failure state and allows retry when brief sync fails', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({
      ...sampleBundle,
      analysis: {
        ...sampleBundle.analysis,
        briefSyncStatus: 'FAILED',
        briefLastError: 'Generator timeout',
      },
    });
    const postSpy = vi.spyOn(api, 'post').mockResolvedValue({
      updated: true,
      reason: 'SYNCED',
      status: 'SYNCED',
      analysis: {
        ...sampleBundle.analysis,
        briefSyncStatus: 'SYNCED',
      },
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/analyses/a1/clarification']}>
        <ToastProvider>
          <Routes>
            <Route path="/analyses/:id/clarification" element={<ClarificationScopePage />} />
          </Routes>
        </ToastProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('Sync failed')).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: /retry sync/i }));
    await waitFor(() =>
      expect(postSpy).toHaveBeenCalledWith('/analyses/a1/brief/sync', { force: false })
    );
    await waitFor(() => expect(screen.getByText('Brief up to date')).toBeInTheDocument());
  });
});
