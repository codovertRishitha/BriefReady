import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { HistoryPage } from '../pages/HistoryPage';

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

describe('HistoryPage', () => {
  it('renders loading state and then empty state when no briefs exist', async () => {
    vi.spyOn(api, 'get').mockResolvedValue([]);

    render(
      <MemoryRouter>
        <ToastProvider>
          <HistoryPage />
        </ToastProvider>
      </MemoryRouter>
    );

    expect(screen.getByText(/loading your analysis history/i)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText(/no matching analyses/i)).toBeInTheDocument());
  });
});
