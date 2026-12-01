import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import type { ReactNode } from "react";
import CoursePage from "@/pages/CoursePage";
import * as trainingApi from "@/api/training";
import type { Course, CourseStep } from "@/types/training";
import type { PuzzleDto } from "@/types/puzzles";

vi.mock("@/api/training", () => ({ fetchCourse: vi.fn() }));
vi.mock("react-chessboard", () => ({ Chessboard: () => <div data-testid="board" /> }));
// The board stand-in reports a solve and shows the page's actions for a solved puzzle.
vi.mock("@/components/PuzzleBoard", () => ({
  default: ({ puzzle, actions }: { puzzle: PuzzleDto; actions?: (s: "playing" | "solved") => ReactNode }) => (
    <div data-testid="puzzle" data-id={puzzle.id}>{actions?.("solved")}</div>
  ),
}));
const api = vi.mocked(trainingApi);

const puzzle = (id: string): PuzzleDto => ({
  id, fen: "8/8/8/8/8/8/8/K6k w - - 0 1", sideToMove: "white", solutionLength: 1, themes: [], source: "course",
  gameId: null, ply: null,
});
const step = (id: string, title: string, complete: boolean, solved: boolean[]): CourseStep => ({
  id, kind: "ideas", title, paragraphs: [`About ${title}.`], complete,
  lines: [{ id: `${id}-line`, name: `${title} line`, moves: "1.e4 e5 2.Nf3 Nc6 3.Bb5" }],
  practice: solved.map((s, i) => ({ id: `p${i + 1}`, prompt: `White to play ${id} ${i + 1}.`, puzzle: puzzle(`${id}-${i}`), attempted: s, solved: s })),
});
const course: Course = {
  id: "ruy-lopez", title: "The Ruy Lopez", level: "club", summary: "The Spanish Opening.", license: "GPL-3.0-or-later",
  linesSource: "Lines: lichess-org/chess-openings (CC0-1.0).",
  steps: [step("idea", "The idea", true, [true, true]), step("main-line", "The main line", false, [true, false]), step("plans", "Plans", false, [false])],
  currentStepId: "main-line",
};

function renderAt(url: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <Routes><Route path="/training/courses/:courseId" element={<CoursePage />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("CoursePage", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.fetchCourse.mockResolvedValue(course);
  });

  it("resumes at the first incomplete step and its first unsolved position", async () => {
    renderAt("/training/courses/ruy-lopez");
    expect(await screen.findByRole("heading", { name: "The main line" })).toBeInTheDocument();
    expect(screen.getByText("Step 2 of 3")).toBeInTheDocument();
    expect(screen.getByText("1 of 2 solved")).toBeInTheDocument();
    expect(screen.getByText(/White to play main-line 2\./)).toBeInTheDocument();
    expect(screen.getByTestId("puzzle")).toHaveAttribute("data-id", "main-line-1");
    expect(screen.getByRole("button", { name: /The idea.*\(complete\)/ })).toBeInTheDocument();
  });

  it("offers the next step once the step's last position is solved", async () => {
    renderAt("/training/courses/ruy-lopez?step=main-line");
    expect(await screen.findByRole("button", { name: "Next step: Plans →" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Next step: Plans →" }));
    expect(await screen.findByRole("heading", { name: "Plans" })).toBeInTheDocument();
  });

  it("links a finished course to the themes", async () => {
    api.fetchCourse.mockResolvedValue({ ...course, currentStepId: null, steps: course.steps.map((s) => ({ ...s, complete: true })) });
    renderAt("/training/courses/ruy-lopez?step=plans");
    expect(await screen.findByRole("link", { name: "Course complete: practise a theme →" })).toHaveAttribute("href", "/training?tab=themes");
  });

  it("explains a course that cannot be loaded", async () => {
    api.fetchCourse.mockRejectedValue(new Error("Course nope not found"));
    renderAt("/training/courses/nope");
    expect(await screen.findByText("Could not load this course")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to Training" })).toHaveAttribute("href", "/training");
  });
});
