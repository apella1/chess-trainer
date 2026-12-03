import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import CostingYouMost from "@/components/CostingYouMost";
import * as diagnosisApi from "@/api/diagnosis";
import type { Diagnosis } from "@/types/diagnosis";

vi.mock("@/api/diagnosis", () => ({ fetchDiagnosis: vi.fn() }));
const api = vi.mocked(diagnosisApi);

const diagnosis: Diagnosis = {
  username: "me",
  scope: "serious",
  games: 50,
  classifierVersion: "7",
  modelVersion: "1",
  byType: [
    {
      key: "hanging_piece",
      mistakes: 9,
      games: 7,
      pointsLost: 6.0,
      pointsPerGame: 0.12,
      resultTurningGames: 3,
      evidence: [{ gameId: "g1", ply: 31, playedAt: "2026-11-20T10:00:00Z", opponent: "carol", pointsLost: 0.62 }],
    },
    { key: "missed_check", mistakes: 4, games: 4, pointsLost: 1.0, pointsPerGame: 0.02, resultTurningGames: 0, evidence: [] },
  ],
  byPhase: [{ key: "endgame", mistakes: 5, games: 4, pointsLost: 3.0, pointsPerGame: 0.06, resultTurningGames: 2, evidence: [{ gameId: "g2", ply: 70, playedAt: null, opponent: null, pointsLost: 0.5 }] }],
  byOpening: [],
  clock: {
    games: 48, excludedGames: 2, moves: 1500, medianSecondsPerMove: { opening: 4, middlegame: 12.5, endgame: 6 },
    timeTroubleMovesPct: 8.2, timeTroublePointsPerGame: 0.05, lossesOnTime: 3, lossesInTimeTrouble: 5, losses: 20,
  },
  conversion: { winningGames: 20, converted: 14, conversionPct: 70, losingGames: 15, saved: 3, savePct: 20 },
  blunders: { moves: 900, blunders: 27, ratePerHundred: 3 },
};

function renderIt() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><MemoryRouter><CostingYouMost /></MemoryRouter></QueryClientProvider>);
}

describe("CostingYouMost (ADR 0033)", () => {
  beforeEach(() => vi.resetAllMocks());

  it("ranks by points per game in plain words, with the moves behind it and a practice link", async () => {
    api.fetchDiagnosis.mockResolvedValue(diagnosis);
    renderIt();
    expect(await screen.findByText(/From your last 50 rapid and daily games/)).toBeInTheDocument();
    const items = screen.getAllByRole("listitem").filter((li) => li.querySelector("h3"));
    expect(items[0]).toHaveTextContent("Hanging Piece");
    expect(items[0]).toHaveTextContent("costs you about a win every 8 games");
    expect(items[0]).toHaveTextContent("Turned the result of 3 games");
    expect(screen.getByRole("link", { name: /vs carol.*move 16/ })).toHaveAttribute("href", "/games/g1?ply=31");
    expect(screen.getByRole("link", { name: "Practise it: Hanging Piece" })).toHaveAttribute("href", "/sessions?focus=hanging_piece");
    expect(screen.getByText(/You won 14 of 20 games where you reached a winning position \(70%\)/)).toBeInTheDocument();
    expect(screen.getByText(/3 of 20 losses were on time/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Drill under time pressure/ })).toHaveAttribute("href", "/sessions?tag=time_pressure");
  });

  it("switches to phases, whose action opens the costliest move", async () => {
    api.fetchDiagnosis.mockResolvedValue(diagnosis);
    renderIt();
    fireEvent.click(await screen.findByRole("button", { name: "Phase" }));
    expect(screen.getByRole("heading", { name: "Endgame" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See the costliest move: Endgame" })).toHaveAttribute("href", "/games/g2?ply=70");
    fireEvent.click(screen.getByRole("button", { name: "Opening" }));
    expect(screen.getByText(/No mistakes in these games/)).toBeInTheDocument();
  });

  it("explains what to do with no analyzed games", async () => {
    api.fetchDiagnosis.mockResolvedValue({ ...diagnosis, games: 0, byType: [], byPhase: [] });
    renderIt();
    expect(await screen.findByRole("link", { name: "Sync and analyze your games" })).toHaveAttribute("href", "/games");
  });
});
