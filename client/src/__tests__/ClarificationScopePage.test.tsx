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
  it('loads questions, scope, and supports regenerating & saving brief', async () => {
    vi.spyOn(api, 'get').mockResolvedValue(sampleBundle);
    const patchSpy = vi.spyOn(api, 'patch').mockResolvedValue({
      ...sampleBundle.analysis,
      finalBrief: 'updated',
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
    expect(screen.getByText('Stripe Checkout Flow')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /regenerate brief/i }));
    await user.click(screen.getByRole('button', { name: /save brief/i }));

    await waitFor(() =>
      expect(patchSpy).toHaveBeenCalledWith(
        '/analyses/a1',
        expect.objectContaining({ finalBrief: expect.stringContaining('# Project Brief: Storefront Redesign') })
      )
    );
  });
});
