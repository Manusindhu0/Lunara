import React, { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { CitizenProvider } from './context/CitizenContext';
import { ColonyProvider } from './context/ColonyContext';
import { RealtimeProvider } from './context/RealtimeContext';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { captureAndTrackReferralCode } from './lib/referralAttribution';
import WorldPage from './pages/WorldPage';
import CitizenDirectoryPage from './pages/CitizenDirectoryPage';
import CitizenProfilePage from './pages/CitizenProfilePage';
import CitizenshipPage from './pages/CitizenshipPage';
import JoinPage from './pages/JoinPage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import VerifyEmailPage from './pages/VerifyEmailPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import ResetPasswordPage from './pages/ResetPasswordPage';
import MissionsPage from './pages/MissionsPage';
import ColonyExpansionPage from './pages/ColonyExpansionPage';
import LeaderboardPage from './pages/LeaderboardPage';
import ActivityPage from './pages/ActivityPage';
import DepartmentsPage from './pages/DepartmentsPage';
import RecruitmentPage from './pages/RecruitmentPage';
import AdminPage from './pages/AdminPage';
import CivilizationHubPage from './pages/CivilizationHubPage';
import EventsCenterPage from './pages/EventsCenterPage';
import EventDetailPage from './pages/EventDetailPage';

const ReferralUrlWatcher: React.FC = () => {
  const location = useLocation();

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const ref = params.get('ref')?.trim();
    if (ref && ref.length >= 3) {
      void captureAndTrackReferralCode(ref, `${location.pathname}${location.search}`);
    }
  }, [location.pathname, location.search]);

  return null;
};

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <AuthProvider>
        <CitizenProvider>
          <ColonyProvider>
            <RealtimeProvider>
            <ReferralUrlWatcher />
            <Routes>
              <Route path="/" element={<Navigate to="/world" replace />} />
              <Route path="/world" element={<WorldPage />} />
              <Route path="/citizens" element={<CitizenDirectoryPage />} />
              <Route path="/directory" element={<Navigate to="/citizens" replace />} />
              <Route path="/citizen/:citizenId" element={<CitizenProfilePage />} />
              <Route path="/citizenship" element={<CitizenshipPage />} />
              <Route element={<ProtectedRoute requireVerified />}>
                <Route path="/citizenship/apply" element={<CitizenshipPage />} />
              </Route>
              <Route path="/missions" element={<MissionsPage />} />
              <Route path="/projects" element={<ColonyExpansionPage />} />
              <Route path="/leaderboard" element={<LeaderboardPage />} />
              <Route path="/activity" element={<ActivityPage />} />
              <Route path="/hub" element={<CivilizationHubPage />} />
              <Route path="/civilization" element={<CivilizationHubPage />} />
              <Route path="/events" element={<EventsCenterPage />} />
              <Route path="/events/:idOrSlug" element={<EventDetailPage />} />
              <Route path="/departments" element={<DepartmentsPage />} />
              <Route path="/recruitment" element={<RecruitmentPage />} />
              <Route element={<ProtectedRoute />}>
                <Route path="/admin" element={<AdminPage />} />
              </Route>
              <Route path="/join" element={<JoinPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/verify-email" element={<VerifyEmailPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />
              <Route path="*" element={<Navigate to="/world" replace />} />
            </Routes>
            </RealtimeProvider>
          </ColonyProvider>
        </CitizenProvider>
      </AuthProvider>
    </BrowserRouter>
  );
};

export default App;
