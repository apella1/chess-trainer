import { BrowserRouter, Link, Route, Routes } from "react-router-dom";
import AppShell from "@/components/AppShell";
import LandingPage from "@/pages/LandingPage";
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
import { APP } from "@/lib/brand";
import { DarkModeSync } from "@/lib/preferences";

/**
 * Public pages (landing, sign-in, registration) have a plain header: no activity pill or due
 * badge, so they make no protected calls (AGENTS rule 15). The landing redesign is Phase 9.
 */
function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b">
        <div className="mx-auto flex max-w-5xl items-center gap-6 px-4 py-3.5">
          <Link to="/" className="flex items-center gap-2 text-base font-semibold">
            <span aria-hidden>{APP.icon}</span>
            <span>{APP.name}</span>
          </Link>
          <Link
            to="/sessions"
            className="ml-auto rounded-lg bg-primary px-4 py-1.5 text-sm font-medium text-primary-foreground transition hover:opacity-90"
          >
            Open the app
          </Link>
        </div>
      </header>
      <main>{children}</main>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <DarkModeSync />
      <Routes>
        <Route path="/" element={<PublicLayout><LandingPage /></PublicLayout>} />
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
