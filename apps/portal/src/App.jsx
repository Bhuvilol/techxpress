import { Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from './components/layout/AppLayout.jsx';
import { AdminShell } from './components/layout/AdminShell.jsx';
import { CoordinatorShell } from './components/layout/CoordinatorShell.jsx';
import { RequireAuth, RedirectIfAuth } from './components/layout/RouteGuards.jsx';

import { LoginPage }           from './pages/public/LoginPage.jsx';
import { RegistrationPage }    from './pages/public/RegistrationPage.jsx';
import { LeaderboardPage }     from './pages/public/LeaderboardPage.jsx';
import { AwardsPage }          from './pages/public/AwardsPage.jsx';
import { ProblemStatementsPage } from './pages/public/ProblemStatementsPage.jsx';
import { JoinTeamPage }        from './pages/public/JoinTeamPage.jsx';
import { VotePage }            from './pages/public/VotePage.jsx';

import { DashboardPage }       from './pages/student/DashboardPage.jsx';
import { TeamFormationPage }   from './pages/student/TeamFormationPage.jsx';

import { JuryDashboardPage }   from './pages/jury/JuryDashboardPage.jsx';
import { DirectoryPage }       from './pages/shared/DirectoryPage.jsx';

import { AdminOverviewPage }     from './pages/admin/AdminOverviewPage.jsx';
import { AdminVerificationPage } from './pages/admin/AdminVerificationPage.jsx';
import { AdminTeamsPage }        from './pages/admin/AdminTeamsPage.jsx';
import { AdminRulesPage }        from './pages/admin/AdminRulesPage.jsx';
import { AdminRoundsPage }       from './pages/admin/AdminRoundsPage.jsx';
import { AdminTaxonomyPage }     from './pages/admin/AdminTaxonomyPage.jsx';
import { AdminBroadcastPage }    from './pages/admin/AdminBroadcastPage.jsx';
import { AdminAuditPage }        from './pages/admin/AdminAuditPage.jsx';
import { AdminTestingPage }      from './pages/admin/AdminTestingPage.jsx';
import { AdminRegistryPage }     from './pages/admin/AdminRegistryPage.jsx';
import { AdminStaffPage }        from './pages/admin/AdminStaffPage.jsx';
import { AdminVotePage }          from './pages/admin/AdminVotePage.jsx';
import { AdminShowtimePage }      from './pages/admin/AdminShowtimePage.jsx';
import { TESTING_ENABLED }       from './lib/features.js';
import { CoordinatorVerificationPage } from './pages/coordinator/CoordinatorVerificationPage.jsx';

export const App = () => (
  <Routes>
    {/* No home page: signed out -> login, signed in -> their dashboard.
        Outside the animated layout, so the redirect is instant. */}
    <Route path="/" element={<RedirectIfAuth><Navigate to="/login" replace /></RedirectIfAuth>} />

    <Route element={<AppLayout />}>

      <Route path="/login"    element={<RedirectIfAuth><LoginPage /></RedirectIfAuth>} />
      <Route path="/register" element={<RedirectIfAuth><RegistrationPage /></RedirectIfAuth>} />

      <Route path="/leaderboard"        element={<LeaderboardPage />} />
      <Route path="/awards"             element={<AwardsPage />} />
      <Route path="/problem-statements" element={<ProblemStatementsPage />} />
      <Route path="/join/:ref"          element={<JoinTeamPage />} />
      <Route path="/vote"               element={<VotePage />} />

      <Route path="/dashboard" element={<RequireAuth role="STUDENT"><DashboardPage /></RequireAuth>} />
      <Route path="/teams"     element={<RequireAuth role="STUDENT"><TeamFormationPage /></RequireAuth>} />
      <Route path="/jury"      element={<RequireAuth role="JURY"><JuryDashboardPage /></RequireAuth>} />
      <Route path="/directory" element={<RequireAuth><DirectoryPage /></RequireAuth>} />
    </Route>

    <Route element={<RequireAuth role="ADMIN"><AdminShell /></RequireAuth>}>
      <Route path="/admin"               element={<AdminOverviewPage />} />
      <Route path="/admin/verification"  element={<AdminVerificationPage />} />
      <Route path="/admin/registry"      element={<AdminRegistryPage />} />
      <Route path="/admin/staff"         element={<AdminStaffPage />} />
      <Route path="/admin/teams"         element={<AdminTeamsPage />} />
      <Route path="/admin/rules"         element={<AdminRulesPage />} />
      <Route path="/admin/rounds"        element={<AdminRoundsPage />} />
      <Route path="/admin/showtime"      element={<AdminShowtimePage />} />
      <Route path="/admin/taxonomy"      element={<AdminTaxonomyPage />} />
      <Route path="/admin/broadcast"     element={<AdminBroadcastPage />} />
      <Route path="/admin/audit"         element={<AdminAuditPage />} />
      <Route path="/admin/vote"          element={<AdminVotePage />} />
      {TESTING_ENABLED && <Route path="/admin/testing" element={<AdminTestingPage />} />}
    </Route>

    <Route element={<RequireAuth role="COORDINATOR"><CoordinatorShell /></RequireAuth>}>
      <Route path="/coordinator" element={<CoordinatorVerificationPage />} />
    </Route>

    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes>
);
