import { useEffect, useState } from "react";
import { BrowserRouter, Link, NavLink, Route, Routes } from "react-router-dom";
import { Moon, Sun } from "lucide-react";
import LandingPage from "@/pages/LandingPage";
import StatusPage from "@/pages/StatusPage";
import GamesPage from "@/pages/GamesPage";
import GameDetailPage from "@/pages/GameDetailPage";
import TrainPage from "@/pages/TrainPage";
import WeaknessesPage from "@/pages/WeaknessesPage";
import SessionsPage from "@/pages/SessionsPage";
import { APP } from "@/lib/brand";

// Legacy "tempo-" prefix kept so existing dark-mode preferences survive the rename.
const DARK_MODE_KEY = "tempo-dark-mode";

function useDarkMode() {
  const [dark, setDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem(DARK_MODE_KEY) === "true";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (dark) {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    try {
      localStorage.setItem(DARK_MODE_KEY, String(dark));
    } catch {
      // ignore
    }
  }, [dark]);

  return [dark, setDark] as const;
}

function Nav() {
  const [dark, setDark] = useDarkMode();

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `text-sm font-medium transition-colors hover:text-foreground ${
      isActive ? "text-foreground" : "text-muted-foreground"
    }`;

  return (
    <header className="border-b">
      <div className="mx-auto flex max-w-5xl items-center gap-6 px-4 py-3.5">
        <Link
          to="/"
          className="flex items-center gap-2 border-l-2 border-primary pl-3 text-base font-semibold transition hover:opacity-80"
        >
          <span>{APP.icon}</span>
          <span>{APP.name}</span>
        </Link>
        <nav className="flex gap-4">
          <NavLink to="/games" className={linkClass}>Games</NavLink>
          <NavLink to="/train" className={linkClass}>Train</NavLink>
          <NavLink to="/weaknesses" className={linkClass}>Weaknesses</NavLink>
          <NavLink to="/sessions" className={linkClass}>Sessions</NavLink>
          <NavLink to="/status" className={linkClass}>Status</NavLink>
        </nav>
        <div className="ml-auto">
          <button
            onClick={() => setDark(!dark)}
            aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
            className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
          >
            {dark ? <Sun size={16} /> : <Moon size={16} />}
          </button>
        </div>
      </div>
    </header>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <div className="min-h-screen bg-background text-foreground">
        <Nav />
        <main>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/games" element={<GamesPage />} />
            <Route path="/games/:id" element={<GameDetailPage />} />
            <Route path="/train" element={<TrainPage />} />
            <Route path="/weaknesses" element={<WeaknessesPage />} />
            <Route path="/sessions" element={<SessionsPage />} />
            <Route path="/status" element={<StatusPage />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  );
}
