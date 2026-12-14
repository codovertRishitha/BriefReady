import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './components/layout/ProtectedRoute';
import { SpotlightOverlay } from './components/tour/SpotlightOverlay';
import { AuthProvider } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { ToastProvider } from './contexts/ToastContext';
import { TourProvider } from './contexts/TourContext';
import { AcceptInvitePage } from './pages/AcceptInvitePage';
import { LoginPage, RegisterPage } from './pages/AuthPages';
import { ClarificationScopePage } from './pages/ClarificationScopePage';
import { CollaborationHubPage } from './pages/CollaborationHubPage';
import { DashboardPage } from './pages/DashboardPage';
import { FinalBriefPage } from './pages/FinalBriefPage';
import { HistoryPage } from './pages/HistoryPage';
import { LandingPage } from './pages/LandingPage';
import { ProjectCollaborationPage } from './pages/ProjectCollaborationPage';
import { RequirementAnalysisPage } from './pages/RequirementAnalysisPage';
import { SettingsPage } from './pages/SettingsPage';
import { SharedBriefPage } from './pages/SharedBriefPage';
import { WorkspaceDetailPage } from './pages/WorkspaceDetailPage';
import { WorkspaceInviteAcceptPage } from './pages/WorkspaceInviteAcceptPage';
import { WorkspacesPage } from './pages/WorkspacesPage';

export function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <TourProvider>
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/shared/:token" element={<SharedBriefPage />} />
              <Route path="/invite/:token" element={<AcceptInvitePage />} />
              <Route
                path="/workspaces/invite/:token"
                element={<WorkspaceInviteAcceptPage mode="invite" />}
              />
              <Route
                path="/workspaces/join/:token"
                element={<WorkspaceInviteAcceptPage mode="join" />}
              />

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
                path="/collaboration"
                element={
                  <ProtectedRoute>
                    <CollaborationHubPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/workspaces"
                element={
                  <ProtectedRoute>
                    <WorkspacesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/workspaces/:workspaceId"
                element={
                  <ProtectedRoute>
                    <WorkspaceDetailPage />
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
              <Route
                path="/analyses/:id/brief"
                element={
                  <ProtectedRoute>
                    <FinalBriefPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/analyses/:id/collaboration"
                element={
                  <ProtectedRoute>
                    <ProjectCollaborationPage />
                  </ProtectedRoute>
                }
              />

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
            <SpotlightOverlay />
            </TourProvider>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}

export default App;
