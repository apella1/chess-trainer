import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import EndgamesTab from "@/components/EndgamesTab";
import * as endgamesApi from "@/api/endgames";
import type { Endgames } from "@/types/endgames";

vi.mock("@/api/endgames", () => ({ fetchEndgames: vi.fn(), fetchConversions: vi.fn() }));
const api = vi.mocked(endgamesApi);

const position = (id: string, learned: boolean) => ({
  key: `lib:opposition:${id}`, id, title: id, prompt: "White to play.", fen: "4k3/8/4K3/4P3/8/8/8/8 w - - 0 1",
  goal: "promote" as const, moveLimit: 25, keyMoveSan: "Kd6",
  progress: learned ? { box: 2, dueAt: "2026-12-05T00:00:00Z", due: false, lastResult: "success" as const, attempts: 1, successes: 1, learned: true } : null,
});
const endgames: Endgames = {
  lessons: [{ id: "opposition", title: "The opposition", summary: "Kings.", paragraphs: [], positions: [position("win", true), position("hold", false)], learned: 1 }],
  due: [{ key: "game:g1:41", source: "game", title: "Save it: a position from your game", goal: "draw", dueAt: "2026-12-04T00:00:00Z", gameId: "g1" }],
  learned: 1,
  total: 2,
};

function renderTab() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><MemoryRouter><EndgamesTab /></MemoryRouter></QueryClientProvider>);
}

describe("EndgamesTab", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.fetchEndgames.mockResolvedValue(endgames);
  });

  it("shows lesson progress, what is due again, and positions from your games", async () => {
    api.fetchConversions.mockResolvedValue({
      windowDays: 90,
      positions: [{
        key: "game:g2:33", gameId: "g2", ply: 33, kind: "convert", goal: "win", moveLimit: 40, fen: "f", playedSan: "Rxe5",
        playerWinPctBefore: 88, playerWinPctAfter: 40, playedAt: "2026-12-01T00:00:00Z", timeClass: "rapid", opponent: "rival",
        result: "draw", progress: null,
      }],
    });
    renderTab();
    expect(await screen.findByText("1 of 2 positions done")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Continue →" })).toHaveAttribute("href", "/training/endgames/opposition");
    expect(screen.getByText("Due again")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "The game" })).toHaveAttribute("href", "/games/g1");
    expect(await screen.findByText("Convert it")).toBeInTheDocument();
    expect(screen.getByText(/You played Rxe5 at 88% → 40%/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See the game" })).toHaveAttribute("href", "/games/g2?ply=33");
    const plays = screen.getAllByRole("link", { name: "Play it out →" }).map((a) => a.getAttribute("href"));
    expect(plays).toContain("/training/endgames/play?key=game%3Ag2%3A33");
  });

  it("explains what to do when your games give no positions yet", async () => {
    api.fetchConversions.mockResolvedValue({ windowDays: 90, positions: [] });
    renderTab();
    expect(await screen.findByText(/No positions yet/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sync and analyze your games" })).toHaveAttribute("href", "/games");
  });
});
