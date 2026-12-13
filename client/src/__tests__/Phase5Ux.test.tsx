import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { MarkdownPreview } from '../components/common/MarkdownPreview';
import { ProjectWorkflowNav } from '../components/common/ProjectWorkflowNav';
import { Modal } from '../components/ui/Primitives';
import { Select } from '../components/ui/Select';
import { ToastProvider } from '../contexts/ToastContext';
import { stripMarkdownForEmail } from '../lib/gmail';
import { FinalBriefPage } from '../pages/FinalBriefPage';

const mockGet = vi.fn();

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'u1', name: 'Owner', email: 'owner@example.com' },
    loading: false,
    logout: vi.fn(),
  }),
}));

vi.mock('../contexts/ThemeContext', () => ({
  useTheme: () => ({
    resolvedTheme: 'dark',
    toggleTheme: vi.fn(),
  }),
}));

vi.mock('../lib/api', () => ({
  api: {
    get: (...args: unknown[]) => mockGet(...args),
    post: vi.fn(),
    patch: vi.fn(),
  },
}));

describe('Phase 5 — Frontend UX Restructuring & Polish', () => {
  it('renders safe Markdown preview without raw markers or HTML injection', () => {
    render(
      <MarkdownPreview
        content={'# Project Brief\n\n- **Payments**: Stripe\n<script>alert(1)</script>'}
      />
    );
    expect(screen.getByRole('heading', { name: 'Project Brief' })).toBeInTheDocument();
    expect(screen.getByText('Payments')).toBeInTheDocument();
    expect(document.querySelector('script')).toBeNull();
  });

  it('strips literal Markdown markers for Gmail handoff', () => {
    const clean = stripMarkdownForEmail('## Heading\nHello **Client**, please check `API`.');
    expect(clean).toBe('Heading\nHello Client, please check API.');
  });

  it('supports keyboard interaction and portal rendering in shared Select', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(
      <Select
        ariaLabel="Project role"
        value="EDITOR"
        onChange={onChange}
        options={[
          { value: 'EDITOR', label: 'Editor' },
          { value: 'CLIENT_REVIEWER', label: 'Client / Reviewer' },
          { value: 'VIEWER', label: 'Viewer' },
        ]}
      />
    );

    const trigger = screen.getByRole('combobox', { name: 'Project role' });
    await user.click(trigger);
    expect(screen.getByRole('listbox')).toBeInTheDocument();

    await user.keyboard('{ArrowDown}{Enter}');
    expect(onChange).toHaveBeenCalledWith('CLIENT_REVIEWER');
  });

  it('locks background scroll when Modal is open and keeps footer visible', () => {
    document.body.style.overflow = 'auto';
    const { rerender } = render(
      <Modal open={true} onClose={vi.fn()} title="Composer" footer={<button>Open in Gmail</button>}>
        <p>Body content</p>
      </Modal>
    );
    expect(document.body.style.overflow).toBe('hidden');
    expect(screen.getByRole('button', { name: 'Open in Gmail' })).toBeInTheDocument();

    rerender(
      <Modal open={false} onClose={vi.fn()} title="Composer">
        <p>Body content</p>
      </Modal>
    );
    expect(document.body.style.overflow).toBe('auto');
  });

  it('shows three numbered workflow stages plus separate Project Collaboration link', () => {
    render(
      <MemoryRouter>
        <ProjectWorkflowNav analysisId="a1" active="brief" />
      </MemoryRouter>
    );
    expect(screen.getByRole('link', { name: '1. Requirement Analysis' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '2. Clarification & Scope' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '3. Final Project Brief' })).toHaveAttribute(
      'aria-current',
      'step'
    );
    expect(screen.getByRole('link', { name: 'Project Collaboration' })).toHaveAttribute(
      'href',
      '/analyses/a1/collaboration'
    );
  });

  it('opens FinalBriefPage in Preview mode by default and preserves unsaved edits when switching modes', async () => {
    mockGet.mockResolvedValue({
      analysis: {
        id: 'a1',
        userId: 'u1',
        projectTitle: 'Acme Portal',
        originalRequest: 'Build Acme Portal.',
        status: 'DRAFT',
        finalBrief: '# Acme Portal\n\n- **Auth**: SSO',
        briefSyncStatus: 'SYNCED',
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
        role: 'PROJECT_OWNER',
        permissions: {
          canManageMembers: true,
          canEditRequirements: true,
          canTriggerAi: true,
          canAnswerQuestions: true,
          canApproveScope: true,
          canComment: true,
          canDeleteProject: true,
          canChangeModel: true,
        },
      },
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/analyses/a1/brief']}>
        <ToastProvider>
          <Routes>
            <Route path="/analyses/:id/brief" element={<FinalBriefPage />} />
          </Routes>
        </ToastProvider>
      </MemoryRouter>
    );

    expect((await screen.findAllByRole('heading', { name: 'Acme Portal' })).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByLabelText('Editable final project brief')).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /edit markdown/i }));
    const editor = screen.getByLabelText('Editable final project brief');
    await user.type(editor, '\n- **Billing**: Stripe');

    await user.click(screen.getByRole('tab', { name: /preview/i }));
    await waitFor(() => expect(screen.getByText('Billing')).toBeInTheDocument());
  });
});
