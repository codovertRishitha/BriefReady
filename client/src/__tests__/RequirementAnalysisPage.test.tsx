import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { RequirementAnalysisPage } from '../pages/RequirementAnalysisPage';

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
    projectTitle: 'Clothing Store',
    originalRequest: 'Build a modern e-commerce website with product pages.',
    status: 'DRAFT',
    confirmedRequirements: [
      {
        id: 'req-1',
        title: 'Product Pages',
        description: 'Display product listings.',
        evidence: 'product pages',
        evidenceVerified: true,
        category: 'Catalog',
        status: 'CONFIRMED',
      },
    ],
    unclearRequirements: [],
    missingInformation: [],
    ambiguityAnalysis: [],
    assumptionAnalysis: [],
    dependencyAnalysis: [],
    briefSyncStatus: 'SYNCED',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  questions: [],
  scopeItems: [],
  shareLinks: [],
};

describe('RequirementAnalysisPage individual editing', () => {
  it('enters edit mode, validates empty title, cancels, and saves reclassified requirement', async () => {
    vi.spyOn(api, 'get').mockResolvedValue(sampleBundle);
    const patchSpy = vi.spyOn(api, 'patch').mockResolvedValue({
      ...sampleBundle.analysis,
      confirmedRequirements: [],
      unclearRequirements: [
        {
          id: 'req-1',
          title: 'Product Pages (Clarify)',
          originalWording: 'product pages',
          evidenceVerified: true,
          whyUnclear: 'Need filter specs.',
          ambiguityCategory: 'Catalog',
          unresolvedDetails: [],
          potentialAssumptions: [],
        },
      ],
      briefSyncStatus: 'SYNCED',
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/analyses/a1/requirements']}>
        <ToastProvider>
          <Routes>
            <Route path="/analyses/:id/requirements" element={<RequirementAnalysisPage />} />
          </Routes>
        </ToastProvider>
      </MemoryRouter>
    );

    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Product Pages' })).toBeInTheDocument()
    );

    // Enter edit mode & cancel
    await user.click(screen.getByRole('button', { name: /edit product pages/i }));
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^cancel$/i }));
    expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument();

    // Edit again, validate empty title
    await user.click(screen.getByRole('button', { name: /edit product pages/i }));
    const titleInput = screen.getByLabelText(/requirement title/i);
    await user.clear(titleInput);
    await user.click(screen.getByRole('button', { name: /save requirement/i }));
    expect(screen.getByText(/title cannot be empty/i)).toBeInTheDocument();
    expect(patchSpy).not.toHaveBeenCalled();

    // Fill valid title, description, reclassify to UNCLEAR, and save
    await user.type(titleInput, 'Product Pages (Clarify)');
    const descInput = screen.getByLabelText(/requirement description/i);
    await user.clear(descInput);
    await user.type(descInput, 'Need filter specs.');
    await user.selectOptions(screen.getByLabelText(/requirement classification/i), 'UNCLEAR');
    await user.click(screen.getByRole('button', { name: /save requirement/i }));

    await waitFor(() =>
      expect(patchSpy).toHaveBeenCalledWith('/analyses/a1/requirements/req-1', {
        currentClassification: 'CONFIRMED',
        targetClassification: 'UNCLEAR',
        title: 'Product Pages (Clarify)',
        description: 'Need filter specs.',
        category: 'Catalog',
        priority: undefined,
      })
    );
    await waitFor(() =>
      expect(
        screen.getByRole('heading', { name: 'Product Pages (Clarify)' })
      ).toBeInTheDocument()
    );
  });

  it('displays API error and preserves unsaved changes on failure', async () => {
    vi.spyOn(api, 'get').mockResolvedValue(sampleBundle);
    vi.spyOn(api, 'patch').mockRejectedValue(new Error('Network unavailable'));

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/analyses/a1/requirements']}>
        <ToastProvider>
          <Routes>
            <Route path="/analyses/:id/requirements" element={<RequirementAnalysisPage />} />
          </Routes>
        </ToastProvider>
      </MemoryRouter>
    );

    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Product Pages' })).toBeInTheDocument()
    );
    await user.click(screen.getByRole('button', { name: /edit product pages/i }));
    const titleInput = screen.getByLabelText(/requirement title/i);
    await user.clear(titleInput);
    await user.type(titleInput, 'Updated Draft Title');
    await user.click(screen.getByRole('button', { name: /save requirement/i }));

    await waitFor(() =>
      expect(screen.getAllByText('Network unavailable').length).toBeGreaterThanOrEqual(1)
    );
    expect(screen.getByLabelText(/requirement title/i)).toHaveValue('Updated Draft Title');
  });

  it('renders expanded dependency metadata and remains compatible with legacy dependency items', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({
      ...sampleBundle,
      analysis: {
        ...sampleBundle.analysis,
        dependencyAnalysis: [
          {
            id: 'dep-payment-provider',
            category: 'Payments & Transactions',
            unresolvedDecision: 'Unspecified Payment Gateway & Currency Rules',
            affectedRequirements: ['Checkout Flow'],
            impactExplanation: 'Select a payment provider.',
            severity: 'HIGH',
            ruleBasis: 'Deterministic Rule: Payment',
            certainty: 'EXPLICIT',
            sourceRequirements: ['Product Pages'],
          },
          {
            id: 'dep-legacy',
            unresolvedDecision: 'Legacy Dependency Item',
            affectedRequirements: ['Old Area'],
            impactExplanation: 'Legacy explanation without optional metadata.',
            severity: 'MEDIUM',
            ruleBasis: 'Legacy Rule',
          },
        ],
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

    await waitFor(() =>
      expect(screen.getByText('Payments & Transactions')).toBeInTheDocument()
    );
    expect(screen.getByText('Explicit')).toBeInTheDocument();
    expect(screen.getByText(/Triggered by: Product Pages/)).toBeInTheDocument();
    expect(screen.getByText('Legacy Dependency Item')).toBeInTheDocument();
  });
});
