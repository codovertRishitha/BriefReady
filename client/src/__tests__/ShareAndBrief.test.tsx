import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ShareModal } from '../components/common/ShareModal';
import { ToastProvider } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { SharedBriefPage } from '../pages/SharedBriefPage';

vi.mock('../contexts/ThemeContext', () => ({
  useTheme: () => ({ theme: 'light', resolvedTheme: 'light', setTheme: vi.fn(), toggleTheme: vi.fn() }),
}));

describe('SharedBriefPage & ShareModal', () => {
  it('displays unavailable message when share link API fails', async () => {
    vi.spyOn(api, 'get').mockRejectedValue(new Error('This share link has expired'));

    render(
      <MemoryRouter initialEntries={['/shared/expired-token']}>
        <Routes>
          <Route path="/shared/:token" element={<SharedBriefPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('Link Unavailable')).toBeInTheDocument());
    expect(screen.getByText('This share link has expired')).toBeInTheDocument();
  });

  it('generates and revokes a read-only share link in ShareModal', async () => {
    const onLinksChange = vi.fn();
    vi.spyOn(api, 'post').mockResolvedValue({
      id: 'sh1',
      analysisId: 'a1',
      token: 'tok-123',
      scope: 'FULL',
      createdAt: new Date().toISOString(),
    });
    vi.spyOn(api, 'delete').mockResolvedValue({ message: 'Share link revoked' });

    const user = userEvent.setup();
    render(
      <ToastProvider>
        <ShareModal
          open={true}
          onClose={vi.fn()}
          analysisId="a1"
          existingLinks={[
            {
              id: 'sh-existing',
              analysisId: 'a1',
              token: 'existing-tok',
              scope: 'QUESTIONS',
              createdAt: new Date().toISOString(),
            },
          ]}
          onLinksChange={onLinksChange}
        />
      </ToastProvider>
    );

    await user.click(screen.getByRole('button', { name: /generate share link/i }));
    await waitFor(() => expect(screen.getByDisplayValue(/\/shared\/tok-123/)).toBeInTheDocument());
    expect(onLinksChange).toHaveBeenCalled();

    const revokeBtn = screen.getByTitle('Revoke link');
    await user.click(revokeBtn);
    await waitFor(() =>
      expect(api.delete).toHaveBeenCalledWith('/analyses/a1/share/sh-existing')
    );
  });
});
