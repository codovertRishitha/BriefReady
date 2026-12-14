import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './components/layout/ProtectedRoute';
import { AuthProvider } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { ToastProvider } from './contexts/ToastContext';
import { AcceptInvitePage } from './pages/AcceptInvitePage';
import { LoginPage, RegisterPage } from './pages/AuthPages';
import { ClarificationScopePage } from './pages/ClarificationScopePage';
import { DashboardPage } from './pages/DashboardPage';
import { HistoryPage } from './pages/HistoryPage';
import { LandingPage } from './pages/LandingPage';
import { RequirementAnalysisPage } from './pages/RequirementAnalysisPage';
import { SettingsPage } from './pages/SettingsPage';
import { SharedBriefPage } from './pages/SharedBriefPage';

export function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/shared/:token" element={<SharedBriefPage />} />
              <Route path="/invite/:token" element={<AcceptInvitePage />} />

              <Route
                path="/dashboard"
                element={
                  <ProtectedRoute>
                    <DashboardPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/history"
                element={
                  <ProtectedRoute>
                    <HistoryPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/settings"
                element={
                  <ProtectedRoute>
                    <SettingsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/analyses/:id/requirements"
                element={
                  <ProtectedRoute>
                    <RequirementAnalysisPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/analyses/:id/clarification"
                element={
                  <ProtectedRoute>
                    <ClarificationScopePage />
                  </ProtectedRoute>
                }
              />

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}

export default App;
