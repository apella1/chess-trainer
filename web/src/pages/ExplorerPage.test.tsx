import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import ExplorerPage from "@/pages/ExplorerPage";
import type { ExplorerReport } from "@/types/explorer";

vi.mock("react-chessboard", () => ({ Chessboard: () => <div data-testid="board" /> }));
vi.mock("@/api/explorer", () => ({ fetchExplorer: vi.fn() }));
import { fetchExplorer } from "@/api/explorer";

const BASE: ExplorerReport = {
  bandMin: 1000, bandMax: 1400, classifierVersion: "7", gameSides: 0, otherSourceGames: 0,
  minGames: 10, minRepeats: 2, openingPlies: 24, families: [],
};

const ITALIAN: ExplorerReport = {
  ...BASE,
  gameSides: 42,
  otherSourceGames: 3,
  families: [{
    name: "Italian Game", gameSides: 12, moves: 140, mistakes: 9, mistakesPer100: 6.4,
    variations: [{ name: "Italian Game: Two Knights Defense", gameSides: 10, moves: 120, mistakes: 8, mistakesPer100: 6.7 }],
    commonMistakes: [{
      // After 1.e4 e5 2.Nf3 Nc6 3.Bc4 Nf6: White to move; Ng5 is played, d4 is best here.
      fen: "r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4",
      ply: 7, san: "Ng5", uci: "f3g5", bestUci: "d2d4", times: 4, reached: 9, avgWinPctLoss: 11.5,
      exampleGameId: "g-1",
    }],
  }],
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter><ExplorerPage /></MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("ExplorerPage", () => {
  beforeEach(() => vi.clearAllMocks());

  it("shows families, variations, and a common mistake with its evidence and links", async () => {
    vi.mocked(fetchExplorer).mockResolvedValue(ITALIAN);
    renderPage();
    expect(await screen.findByText("Italian Game")).toBeInTheDocument();
    expect(screen.getByText(/from 42 analyzed games played by you, the players you follow, and their opponents/)).toBeInTheDocument();
    expect(screen.getByText("Italian Game: Two Knights Defense")).toBeInTheDocument();
    expect(screen.getByText("4. Ng5")).toBeInTheDocument();
    expect(screen.getByText("d4")).toBeInTheDocument();
    expect(screen.getByText(/in 4 of the 9 games that reached this position/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /See it in a game/ })).toHaveAttribute("href", "/games/g-1?ply=7");
    expect(screen.getByRole("link", { name: /Practise opening mistakes/ })).toHaveAttribute("href", "/sessions?focus=opening_error");
    expect(screen.getByText(/3 Lichess or uploaded games are left out/)).toBeInTheDocument();
  });

  it("explains an empty explorer and links to what fills it", async () => {
    vi.mocked(fetchExplorer).mockResolvedValue({ ...BASE, gameSides: 6 });
    renderPage();
    expect(await screen.findByText("Not enough games in this rating range yet")).toBeInTheDocument();
    expect(screen.getByText(/6 analyzed games have a player rated 1000–1399/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sync games" })).toHaveAttribute("href", "/games");
    expect(screen.getByRole("link", { name: "Follow players" })).toHaveAttribute("href", "/players");
  });
});
