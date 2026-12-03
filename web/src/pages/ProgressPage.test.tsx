import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import ProgressPage from "@/pages/ProgressPage";
import * as progressApi from "@/api/progress";
import * as diagnosisApi from "@/api/diagnosis";
import * as tacticsApi from "@/api/tactics";
import type { ProgressReport, WeaknessProgress } from "@/types/progress";

vi.mock("@/api/progress", () => ({ fetchProgress: vi.fn(), fetchRecommendations: vi.fn() }));
vi.mock("@/api/diagnosis", () => ({ fetchTrends: vi.fn() }));
vi.mock("@/api/tactics", () => ({ fetchTacticsRating: vi.fn() }));
const api = vi.mocked(progressApi);
const trendsApi = vi.mocked(diagnosisApi);
const ratingApi = vi.mocked(tacticsApi);

const gates = { minGames: 10, minMoves: 300, windowGames: 50, recentGames: 20, minPractice: 5, strugglingAccuracy: 0.6, zThreshold: 1.96 };
const win = (games: number, moves: number, mistakes: number) => ({
  games, moves, mistakes, ratePerHundred: moves ? Math.round((mistakes * 10000) / moves) / 100 : 0,
  enough: games >= 10 && moves >= 300, from: null, to: null,
});
const practised: WeaknessProgress = {
  type: "hanging_piece", practiceStartedAt: "2026-11-30T10:00:00Z", attempts: 13, recentAttempts: 13, recentSolved: 9,
  recent: win(20, 720, 12), baseline: win(50, 1800, 47), since: win(0, 0, 0), direction: "not_enough_data",
  persistent: false, struggling: false,
};
const report: ProgressReport = {
  username: "me", classifierVersion: "7", includedGames: 650, excludedGames: 0, gates,
  weaknesses: [practised, { ...practised, type: "missed_fork", practiceStartedAt: null, attempts: 0, recentAttempts: 0, recentSolved: 0, baseline: null, since: null, direction: "not_practised" }],
  priorityTypes: [], focusOrder: ["hanging_piece", "missed_fork"],
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><MemoryRouter><ProgressPage /></MemoryRouter></QueryClientProvider>);
}

describe("ProgressPage", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.fetchProgress.mockResolvedValue(report);
    ratingApi.fetchTacticsRating.mockResolvedValue({
      systemVersion: "glicko2-v1", minAttempts: 5,
      ratings: [
        { mode: "move", motif: "*", rating: 1512, rd: 90, attempts: 30, provisional: false },
        { mode: "move", motif: "hanging_piece", rating: 1430, rd: 150, attempts: 9, provisional: true },
        { mode: "move", motif: "discovered-attack", rating: 1600, rd: 200, attempts: 3, provisional: true },
      ],
      history: [
        { mode: "move", motif: "*", rating: 1490, solved: false, at: "2026-12-01T10:00:00Z" },
        { mode: "move", motif: "*", rating: 1512, solved: true, at: "2026-12-02T10:00:00Z" },
      ],
    });
    trendsApi.fetchTrends.mockResolvedValue({
      ratings: [
        { playedAt: "2026-11-01T10:00:00Z", timeClass: "rapid", rating: 1150 },
        { playedAt: "2026-11-20T10:00:00Z", timeClass: "rapid", rating: 1190 },
        { playedAt: "2026-11-21T10:00:00Z", timeClass: "blitz", rating: 1000 },
      ],
      accuracy: [{ gameId: "g1", playedAt: "2026-11-20T10:00:00Z", timeClass: "rapid", avgLossPct: 3.2 }],
      conversionByMonth: [{ month: "2026-11", winningGames: 4, converted: 3, losingGames: 2, saved: 1 }],
    });
    api.fetchRecommendations.mockResolvedValue({
      username: "me",
      recommendations: [{
        kind: "theme", type: "hanging_piece", themeId: "hanging-piece", themeTitle: "Hanging pieces", courseId: null, courseTitle: null,
        gameId: null, gameTitle: null, followedUsername: null,
        evidence: { reason: "recent_mistakes", count: 12, windowGames: 20, attempts: null, solved: null, baselineRate: null, sinceRate: null,
          games: [{ gameId: "g1", ply: 23, playedAt: "2026-11-29T10:00:00Z", player: "me", opponent: "bob" }] },
      }],
    });
  });

  it("states that there is not enough data yet and what is missing", async () => {
    renderPage();
    expect(await screen.findAllByText("Not enough data yet")).not.toHaveLength(0);
    expect(screen.getByText(/0 of 10 games and 0 of 300 of your moves since you started/)).toBeInTheDocument();
    expect(screen.getAllByText("2.61").length).toBeGreaterThan(0); // the baseline, per 100 moves
  });

  it("shows each recommendation with the games it is based on", async () => {
    renderPage();
    expect(await screen.findByText("Learn Hanging pieces")).toBeInTheDocument();
    expect(screen.getByText("12 hanging piece mistakes in your last 20 games.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /me vs bob, .*move 12/ })).toHaveAttribute("href", "/games/g1?ply=23");
    expect(screen.getByRole("link", { name: "Practise the theme →" })).toHaveAttribute("href", "/training/themes/hanging-piece");
  });

  it("labels the puzzles-to-games view as correlation and lists types not practised yet", async () => {
    renderPage();
    expect(await screen.findByText(/Correlation, not cause/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Not practised yet" })).toBeInTheDocument();
    expect(screen.getByText(/never claims practice caused it/)).toBeInTheDocument();
  });

  it("explains an empty report and links to the games", async () => {
    api.fetchProgress.mockResolvedValue({ ...report, classifierVersion: null, includedGames: 0, weaknesses: [], focusOrder: [] });
    renderPage();
    expect(await screen.findByText("No analyzed games yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to your games →" })).toHaveAttribute("href", "/games");
  });

  it("says when there is no recommendation yet and why", async () => {
    api.fetchRecommendations.mockResolvedValue({ username: "me", recommendations: [] });
    renderPage();
    expect(await screen.findByText(/each one needs evidence from your games or puzzles/)).toBeInTheDocument();
  });

  it("shows rating, accuracy, and conversion over time, rapid first (ADR 0033)", async () => {
    renderPage();
    expect(await screen.findByText("1150 → 1190 (+40) over 2 games")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "rapid (2)" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("row", { name: /2026-11 3 of 4 1 of 2/ })).toBeInTheDocument();
  });

  it("shows the tactics rating per mode and motif, each motif linked to its practice (ADR 0034)", async () => {
    renderPage();
    expect(await screen.findByText("1512")).toBeInTheDocument();
    expect(screen.getByText("30 rated puzzles")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Calculate a mate in two →" })).toHaveAttribute("href", "/training/themes/mate-in-two");
    expect(screen.getByText("1430?")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Practise Hanging Piece" })).toHaveAttribute("href", "/sessions?focus=hanging_piece");
    expect(screen.getByRole("link", { name: "Practise Discovered attack" })).toHaveAttribute("href", "/training/themes/discovered-attack");
  });
});
