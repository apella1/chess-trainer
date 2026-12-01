import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import TrainingPage from "@/pages/TrainingPage";
import * as trainingApi from "@/api/training";
import type { ThemeCatalogue, TrainingToday } from "@/types/training";

vi.mock("@/api/training", () => ({
  fetchTrainingToday: vi.fn(),
  fetchCourses: vi.fn(),
  fetchThemes: vi.fn(),
  fetchMasterGames: vi.fn(),
}));
const api = vi.mocked(trainingApi);

const today: TrainingToday = {
  kind: "course", courseId: "ruy-lopez", courseTitle: "The Ruy Lopez", stepId: "main-line",
  stepTitle: "The main line", stepNumber: 2, stepCount: 5, themeId: null, themeTitle: null, themeLevel: null,
};

const theme = (id: string, level: "beginner" | "club", extra = {}) => ({
  id, title: id, level, description: `${id} idea`, puzzleCount: 40, attempts: 0, solvedRecent: 0, recentAttempts: 0,
  mastery: "new" as const, learnNext: false, mistakeTypes: [], ownMistakes: 0, ...extra,
});

const catalogue: ThemeCatalogue = {
  levels: [{ id: "beginner", title: "Beginner" }, { id: "club", title: "Club (1000–1400)" }],
  themes: [
    theme("Forks", "beginner", { mastery: "mastered", attempts: 12, solvedRecent: 9, recentAttempts: 10 }),
    theme("Pins", "club", { learnNext: true, ownMistakes: 7, mistakeTypes: ["missed_pin"] }),
  ],
  learnNextId: "Pins",
  source: "Lichess puzzle database",
  license: "CC0-1.0",
};

function renderAt(url: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}><TrainingPage /></MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("TrainingPage", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.fetchTrainingToday.mockResolvedValue(today);
    api.fetchCourses.mockResolvedValue([{
      id: "ruy-lopez", title: "The Ruy Lopez", level: "club", summary: "The Spanish Opening.", stepCount: 5,
      completedSteps: 1, nextStepId: "main-line", nextStepTitle: "The main line", lastPractisedAt: "2026-12-01T10:00:00Z",
    }]);
    api.fetchThemes.mockResolvedValue(catalogue);
    api.fetchMasterGames.mockResolvedValue([]);
  });

  it("continues the course in progress from today's card and the course card", async () => {
    renderAt("/training");
    const continueLink = await screen.findByRole("link", { name: "Continue where you left off →" });
    expect(continueLink).toHaveAttribute("href", "/training/courses/ruy-lopez?step=main-line");
    expect(await screen.findByText(/1 of 5 steps complete · next: The main line/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Continue →" })).toHaveAttribute("href", "/training/courses/ruy-lopez?step=main-line");
  });

  it("shows themes by level with mastery, the learn-next theme, and the player's own mistakes", async () => {
    renderAt("/training?tab=themes");
    expect(await screen.findByRole("heading", { name: "Beginner" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Club (1000–1400)" })).toBeInTheDocument();
    expect(screen.getByText("Mastered")).toBeInTheDocument();
    expect(screen.getByText("Learn next")).toBeInTheDocument();
    expect(screen.getByText(/7 in your games/)).toBeInTheDocument();
    expect(screen.getByText(/supplementary puzzles from the Lichess puzzle\s+database \(CC0\)/)).toBeInTheDocument();
  });

  it("switches tabs and explains an empty master-game list", async () => {
    renderAt("/training");
    fireEvent.click(await screen.findByRole("tab", { name: "Master games" }));
    expect(await screen.findByText(/imported when the API starts/)).toBeInTheDocument();
  });

  it("offers a retry when the courses fail to load", async () => {
    api.fetchCourses.mockRejectedValue(new Error("down"));
    renderAt("/training");
    expect(await screen.findByText("Could not load the courses")).toBeInTheDocument();
  });
});
