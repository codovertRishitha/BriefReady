import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { DashboardPage } from '../pages/DashboardPage';

const mockNavigate = vi.fn();

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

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

describe('DashboardPage', () => {
  it('shows validation error for short request, hides demo badge in gemini mode, and prevents duplicate submissions', async () => {
    const getSpy = vi.spyOn(api, 'get').mockImplementation(async (path: string) => {
      if (path === '/health') return { status: 'ok', aiProvider: 'gemini' };
      return [];
    });
    let resolvePost!: (v: unknown) => void;
    const postSpy = vi.spyOn(api, 'post').mockImplementation(
      () =>
        new Promise((res) => {
          resolvePost = res;
        })
    );

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <ToastProvider>
          <DashboardPage />
        </ToastProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(getSpy).toHaveBeenCalledWith('/analyses?sort=updated'));
    expect(screen.queryByText(/Demo Mode · Mock AI/i)).not.toBeInTheDocument();

    const submitBtn = screen.getByRole('button', { name: /analyze request/i });
    await user.click(submitBtn);
    expect(
      screen.getByText(/please enter at least 10 characters or upload a pdf, docx, or txt document/i)
    ).toBeInTheDocument();
    expect(postSpy).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /load example/i }));
    const analyzeBtn = screen.getByRole('button', { name: /analyze request/i });
    await user.dblClick(analyzeBtn);

    expect(postSpy).toHaveBeenCalledTimes(1);
    resolvePost({ analysis: { id: 'a1' } });
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/analyses/a1/requirements'));
  });

  it('displays Demo Mode indicator when backend reports aiProvider: mock', async () => {
    vi.spyOn(api, 'get').mockImplementation(async (path: string) => {
      if (path === '/health') return { status: 'ok', aiProvider: 'mock' };
      return [];
    });

    render(
      <MemoryRouter>
        <ToastProvider>
          <DashboardPage />
        </ToastProvider>
      </MemoryRouter>
    );

    await waitFor(() =>
      expect(screen.getByText(/Demo Mode · Mock AI/i)).toBeInTheDocument()
    );
  });

  it('supports selecting, removing, and uploading a TXT document via postForm', async () => {
    vi.spyOn(api, 'get').mockResolvedValue([]);
    const postFormSpy = vi.spyOn(api, 'postForm').mockResolvedValue({
      analysis: { id: 'a-doc' },
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <ToastProvider>
          <DashboardPage />
        </ToastProvider>
      </MemoryRouter>
    );

    const fileInput = screen.getByLabelText(/upload project document/i) as HTMLInputElement;
    const file = new File(['Build an e-commerce store with Stripe checkout.'], 'client-brief.txt', {
      type: 'text/plain',
    });

    await user.upload(fileInput, file);
    expect(screen.getByText('client-brief.txt')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /analyze document/i })).toBeInTheDocument();

    // Remove and re-attach
    await user.click(screen.getByRole('button', { name: /remove uploaded file/i }));
    expect(screen.queryByText('client-brief.txt')).not.toBeInTheDocument();

    await user.upload(fileInput, file);
    await user.click(screen.getByRole('button', { name: /analyze document/i }));

    await waitFor(() => expect(postFormSpy).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/analyses/a-doc/requirements'));
  });
});
