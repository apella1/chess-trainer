import { BrowserRouter, Route, Routes } from "react-router-dom";
import AppShell from "@/components/AppShell";
import LandingPage from "@/pages/LandingPage";
import LicensesPage from "@/pages/LicensesPage";
import PublicLayout from "@/components/PublicLayout";
import StatusPage from "@/pages/StatusPage";
import GamesPage from "@/pages/GamesPage";
import GameDetailPage from "@/pages/GameDetailPage";
import TrainPage from "@/pages/TrainPage";
import WeaknessesPage from "@/pages/WeaknessesPage";
import SessionsPage from "@/pages/SessionsPage";
import SettingsPage from "@/pages/SettingsPage";
import PlayersPage from "@/pages/PlayersPage";
import { LoginPage, RegisterPage } from "@/pages/AuthPages";
import RequireAuth from "@/components/RequireAuth";
import { DarkModeSync } from "@/lib/preferences";

export default function App() {
  return (
    <BrowserRouter>
      <DarkModeSync />
      <Routes>
        <Route path="/" element={<PublicLayout><LandingPage /></PublicLayout>} />
        <Route path="/licenses" element={<PublicLayout><LicensesPage /></PublicLayout>} />
        <Route path="/login" element={<PublicLayout><LoginPage /></PublicLayout>} />
        <Route path="/register" element={<PublicLayout><RegisterPage /></PublicLayout>} />
        <Route element={<RequireAuth><AppShell /></RequireAuth>}>
          <Route path="/sessions" element={<SessionsPage />} />
          <Route path="/games" element={<GamesPage />} />
          <Route path="/games/:id" element={<GameDetailPage />} />
          <Route path="/train" element={<TrainPage />} />
          <Route path="/weaknesses" element={<WeaknessesPage />} />
          <Route path="/status" element={<StatusPage />} />
          <Route path="/players" element={<PlayersPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
