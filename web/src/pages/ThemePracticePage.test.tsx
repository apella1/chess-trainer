import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import type { ReactNode } from "react";
import ThemePracticePage from "@/pages/ThemePracticePage";
import * as trainingApi from "@/api/training";
import type { Theme, ThemePractice } from "@/types/training";
import type { PuzzleDto } from "@/types/puzzles";

vi.mock("@/api/training", () => ({ fetchThemePractice: vi.fn(), fetchThemes: vi.fn() }));
vi.mock("@/api/tactics", () => ({ fetchTacticsRating: vi.fn().mockResolvedValue({ systemVersion: "glicko2-v1", minAttempts: 5, ratings: [], history: [] }) }));
vi.mock("@/components/PuzzleBoard", () => ({
  default: ({ puzzle, footer }: { puzzle: PuzzleDto; footer?: ReactNode }) => <div data-testid="puzzle" data-id={puzzle.id}>{footer}</div>,
}));
const api = vi.mocked(trainingApi);

const forks: Theme = {
  id: "fork", title: "Forks", level: "beginner", description: "One piece attacks two.", puzzleCount: 40, attempts: 3,
  solvedRecent: 2, recentAttempts: 3, mastery: "learning", learnNext: true, mistakeTypes: ["missed_fork"], ownMistakes: 5,
};
const pins: Theme = { ...forks, id: "pin", title: "Pins", learnNext: true, mastery: "new" };
const lichessPuzzle: PuzzleDto = {
  id: "p1", fen: "8/8/8/8/8/8/8/K6k w - - 0 1", sideToMove: "white", solutionLength: 2, themes: ["fork"], source: "lichess",
  gameId: null, ply: null, rating: 812, sourceUrl: "https://lichess.org/training/00008", license: "CC0-1.0",
};

function renderAt(practice: ThemePractice) {
  api.fetchThemePractice.mockResolvedValue(practice);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/training/themes/fork"]}>
        <Routes><Route path="/training/themes/:themeId" element={<ThemePracticePage />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("ThemePracticePage", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.fetchThemes.mockResolvedValue({ levels: [], themes: [forks, pins], learnNextId: "fork", source: "Lichess", license: "CC0-1.0" });
  });

  it("labels supplementary puzzles with their source and license and links to the player's own", async () => {
    renderAt({ theme: forks, puzzles: [lichessPuzzle], solved: 3, total: 40 });
    expect(await screen.findByText(/From the Lichess puzzle database \(CC0-1.0\)/)).toBeInTheDocument();
    expect(screen.getByText(/not counted in your weaknesses/)).toBeInTheDocument();
    expect(screen.getByText(/Lichess rating 812/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Source" })).toHaveAttribute("href", "https://lichess.org/training/00008");
    expect(screen.getByRole("link", { name: "Train your own →" })).toHaveAttribute("href", "/train?theme=missed_fork");
  });

  it("points to the next theme when every puzzle is solved", async () => {
    renderAt({ theme: { ...forks, learnNext: false, mastery: "mastered" }, puzzles: [], solved: 40, total: 40 });
    expect(await screen.findByText("You have solved every puzzle in Forks.")).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "Learn next: Pins →" })).toHaveAttribute("href", "/training/themes/pin");
  });
});
