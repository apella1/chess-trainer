import { BrowserRouter, Route, Routes } from "react-router-dom";
import AppShell from "@/components/AppShell";
import LandingPage from "@/pages/LandingPage";
import LicensesPage from "@/pages/LicensesPage";
import PublicLayout from "@/components/PublicLayout";
import StatusPage from "@/pages/StatusPage";
import GamesPage from "@/pages/GamesPage";
import GameDetailPage from "@/pages/GameDetailPage";
import RepertoirePage from "@/pages/RepertoirePage";
import PlayPage from "@/pages/PlayPage";
import GuidePage from "@/pages/GuidePage";
import TrainPage from "@/pages/TrainPage";
import TrainingPage from "@/pages/TrainingPage";
import ProgressPage from "@/pages/ProgressPage";
import ExplorerPage from "@/pages/ExplorerPage";
import CoursePage from "@/pages/CoursePage";
import EndgameLessonPage from "@/pages/EndgameLessonPage";
import EndgamePlayPage from "@/pages/EndgamePlayPage";
import ThemePracticePage from "@/pages/ThemePracticePage";
import WeaknessesPage from "@/pages/WeaknessesPage";
import WeeklyReportsPage from "@/pages/WeeklyReportsPage";
import SessionsPage from "@/pages/SessionsPage";
import PlanPage from "@/pages/PlanPage";
import WelcomePage from "@/pages/WelcomePage";
import OnboardingGate from "@/components/OnboardingGate";
import SettingsPage from "@/pages/SettingsPage";
import PlayersPage from "@/pages/PlayersPage";
import { LoginPage, RegisterPage } from "@/pages/AuthPages";
import RequireAuth from "@/components/RequireAuth";
import RedirectIfSignedIn from "@/components/RedirectIfSignedIn";
import { DarkModeSync, TextSizeSync } from "@/lib/preferences";

export default function App() {
  return (
    <BrowserRouter>
      <DarkModeSync />
      <TextSizeSync />
      <Routes>
        <Route path="/" element={<RedirectIfSignedIn><PublicLayout><LandingPage /></PublicLayout></RedirectIfSignedIn>} />
        <Route path="/licenses" element={<PublicLayout><LicensesPage /></PublicLayout>} />
        <Route path="/login" element={<RedirectIfSignedIn><PublicLayout><LoginPage /></PublicLayout></RedirectIfSignedIn>} />
        <Route path="/register" element={<RedirectIfSignedIn><PublicLayout><RegisterPage /></PublicLayout></RedirectIfSignedIn>} />
        <Route element={<RequireAuth><AppShell /></RequireAuth>}>
          <Route path="/welcome" element={<WelcomePage />} />
          <Route path="/plan" element={<OnboardingGate><PlanPage /></OnboardingGate>} />
          <Route path="/sessions" element={<OnboardingGate><SessionsPage /></OnboardingGate>} />
          <Route path="/games" element={<GamesPage />} />
          <Route path="/games/:id" element={<GameDetailPage />} />
          <Route path="/train" element={<TrainPage />} />
          <Route path="/training" element={<TrainingPage />} />
          <Route path="/progress" element={<ProgressPage />} />
          <Route path="/explorer" element={<ExplorerPage />} />
          <Route path="/repertoire" element={<RepertoirePage />} />
          <Route path="/play" element={<PlayPage />} />
          <Route path="/guide" element={<GuidePage />} />
          <Route path="/guide/:topicId" element={<GuidePage />} />
          <Route path="/training/courses/:courseId" element={<CoursePage />} />
          <Route path="/training/themes/:themeId" element={<ThemePracticePage />} />
          <Route path="/training/endgames/play" element={<EndgamePlayPage />} />
          <Route path="/training/endgames/:lessonId" element={<EndgameLessonPage />} />
          <Route path="/weaknesses" element={<WeaknessesPage />} />
          <Route path="/reports" element={<WeeklyReportsPage />} />
          <Route path="/status" element={<StatusPage />} />
          <Route path="/players" element={<PlayersPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
