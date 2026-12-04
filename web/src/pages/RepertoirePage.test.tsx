import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import RepertoirePage from "@/pages/RepertoirePage";
import * as repertoireApi from "@/api/repertoire";
import * as trainingApi from "@/api/training";
import { START_KEY } from "@/lib/repertoire";
import type { LinePreview, Repertoire, RepertoireMove } from "@/types/repertoire";

vi.mock("@/api/repertoire", () => ({
  fetchRepertoire: vi.fn(), previewLine: vi.fn(), saveLine: vi.fn(), removeMove: vi.fn(), fetchDrill: vi.fn(),
  answerDrill: vi.fn(), makeDue: vi.fn(), fetchDeviations: vi.fn(),
}));
vi.mock("@/api/training", () => ({ fetchCourses: vi.fn(), fetchCourse: vi.fn() }));
// The board is chess UI; the drill only needs "a move was played".
vi.mock("@/components/MoveBoard", () => ({
  default: ({ onMove, disabled }: { onMove: (m: { uci: string; san: string; fenAfter: string }) => void; disabled?: boolean }) => (
    <div>
      <button type="button" disabled={disabled} onClick={() => onMove({ uci: "d7d5", san: "d5", fenAfter: "" })}>play d5</button>
      <button type="button" disabled={disabled} onClick={() => onMove({ uci: "e7e5", san: "e5", fenAfter: "" })}>play e5</button>
    </div>
  ),
}));
const api = vi.mocked(repertoireApi);

const E4 = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -";
const rmove = (over: Partial<RepertoireMove>): RepertoireMove => ({
  id: "m1", positionKey: START_KEY, afterKey: E4, fenBefore: "", fenAfter: "", uci: "e2e4", san: "e4", by: "player", ply: 1, path: [],
  source: "course", sourceRef: "course:italian-game:idea:piano", check: { loss: 0.5, bestUci: "e2e4", bestSan: "e4", verdict: "ok" },
  flagged: false, createdAt: "2026-12-04T00:00:00Z", ...over,
});
const repertoire = (moves: RepertoireMove[]): Repertoire => ({ color: "white", rating: 1250, maxPlayerMoves: 6, moves, positions: 1, due: 1 });

const preview = (over: Partial<LinePreview>): LinePreview => ({
  color: "white", source: "game", sourceRef: "game:g1:3", maxPlayerMoves: 6, cutAt: null, conflicts: 0, mistakes: 0, added: 3, canSave: true,
  engine: "Stockfish 17, depth 16",
  moves: [
    { uci: "e2e4", san: "e4", by: "player", ply: 1, fenBefore: "", fenAfter: "", status: "existing", check: null, conflictWith: null },
    { uci: "e7e5", san: "e5", by: "opponent", ply: 2, fenBefore: "", fenAfter: "", status: "new", check: null, conflictWith: null },
    { uci: "h2h4", san: "h4", by: "player", ply: 3, fenBefore: "", fenAfter: "", status: "new",
      check: { loss: 14.2, bestUci: "g1f3", bestSan: "Nf3", verdict: "mistake" }, conflictWith: null },
  ],
  ...over,
});

function renderPage(url: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[url]}><RepertoirePage /></MemoryRouter></QueryClientProvider>);
}

describe("RepertoirePage", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(trainingApi).fetchCourses.mockResolvedValue([]);
    api.fetchRepertoire.mockResolvedValue(repertoire([rmove({}), rmove({ id: "m2", positionKey: E4, afterKey: "x", uci: "e7e5", san: "e5", by: "opponent", ply: 2, check: null })]));
  });

  it("shows the tree with your moves and the replies, and how much is due", async () => {
    renderPage("/repertoire");
    expect(await screen.findByText("1. e4")).toBeInTheDocument();
    expect(screen.getByText("1... e5")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "1 due in the drill" })).toHaveAttribute("href", "/repertoire?tab=drill");
    expect(screen.getByText(/lines keep up to 6 of your moves at 1250/)).toBeInTheDocument();
    expect(api.fetchRepertoire).toHaveBeenCalledWith("white");
  });

  it("explains an empty repertoire and offers to add a line", async () => {
    api.fetchRepertoire.mockResolvedValue({ ...repertoire([]), positions: 0, due: 0 });
    renderPage("/repertoire?color=black");
    expect(await screen.findByText(/No lines as black yet/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Add a line" })).toBeInTheDocument();
    expect(api.fetchRepertoire).toHaveBeenCalledWith("black");
  });

  it("checks a line from a game and saves a mistake only on purpose", async () => {
    api.previewLine.mockResolvedValue(preview({ mistakes: 1, canSave: false, added: 2 }));
    api.saveLine.mockResolvedValue({ preview: preview({ added: 2 }), repertoire: repertoire([]) });
    renderPage("/repertoire?add=game&game=g1&ply=3");
    expect(await screen.findByText(/mistake, −14.2% · best Nf3/)).toBeInTheDocument();
    expect(api.previewLine).toHaveBeenCalledWith({ color: "white", source: "game", gameId: "g1", ply: 3 });
    const add = screen.getByRole("button", { name: "Add 2 moves" });
    expect(add).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(add);
    await waitFor(() => expect(api.saveLine).toHaveBeenCalledWith({ color: "white", source: "game", gameId: "g1", ply: 3, acceptFlagged: true }));
    expect(await screen.findByText("Saved 2 moves.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Drill them →" })).toHaveAttribute("href", "/repertoire?tab=drill");
  });

  it("will not save over a move you already play", async () => {
    api.previewLine.mockResolvedValue(preview({
      conflicts: 1, canSave: false, added: 1, mistakes: 0,
      moves: [{ uci: "d2d4", san: "d4", by: "player", ply: 1, fenBefore: "", fenAfter: "", status: "conflict", check: null, conflictWith: { id: "m1", san: "e4" } }],
    }));
    renderPage("/repertoire?add=explorer&game=g1&ply=1");
    expect(await screen.findByText("you play e4 here")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(/Remove it in the tree first/);
    expect(screen.getByRole("button", { name: "Add 1 move" })).toBeDisabled();
  });

  it("drills a due position and shows the course plan after the answer", async () => {
    api.fetchDrill.mockResolvedValue({
      dueCount: 1, positions: 3,
      items: [{ color: "black", positionKey: E4, fen: `${E4} 0 1`, path: ["e2e4"], box: 1, dueAt: "2026-12-04T00:00:00Z" }],
    });
    api.answerDrill.mockResolvedValue({
      correct: false, expectedUci: "e7e5", expectedSan: "e5", progress: { box: 1, dueAt: "2026-12-05T00:00:00Z", attempts: 1, correct: 0 },
      plan: { courseId: "italian-game", courseTitle: "Italian Game", stepId: "idea", stepTitle: "The idea", text: "Fight for the centre." },
    });
    renderPage("/repertoire?tab=drill");
    expect(await screen.findByText("1. e4")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "play d5" }));
    expect(await screen.findByText("Your repertoire plays e5, not d5")).toBeInTheDocument();
    expect(api.answerDrill).toHaveBeenCalledWith({ color: "black", positionKey: E4, uci: "d7d5" }, expect.anything());
    expect(screen.getByText("Fight for the centre.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Italian Game course →" })).toHaveAttribute("href", "/training/courses/italian-game");
    fireEvent.click(screen.getByRole("button", { name: "Finish" }));
    expect(await screen.findByText("Done: 1 position drilled.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Your deviations →" })).toHaveAttribute("href", "/repertoire?tab=deviations");
  });

  it("lists deviations with Drill this for yours and Add to repertoire for theirs", async () => {
    api.fetchDeviations.mockResolvedValue({
      color: "white", windowDays: 90, gamesExamined: 4,
      deviations: [
        { gameId: "g1", ply: 2, by: "opponent", playedUci: "c7c5", playedSan: "c5", expected: [{ uci: "e7e5", san: "e5" }], positionKey: E4,
          fen: "", costPoints: 0.18, winPctLoss: 18, bestReplyUci: "g1f3", playedAt: "2026-12-01T00:00:00Z", opponent: "rival", timeClass: "rapid" },
        { gameId: "g2", ply: 1, by: "player", playedUci: "d2d4", playedSan: "d4", expected: [{ uci: "e2e4", san: "e4" }], positionKey: START_KEY,
          fen: "", costPoints: 0.02, winPctLoss: 2, bestReplyUci: null, playedAt: null, opponent: null, timeClass: null },
      ],
    });
    api.makeDue.mockResolvedValue(undefined);
    renderPage("/repertoire?tab=deviations");
    expect(await screen.findByText("They left it")).toBeInTheDocument();
    expect(screen.getByText("−0.18 pts")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "See the game" })[0]).toHaveAttribute("href", "/games/g1?ply=2");
    fireEvent.click(screen.getByRole("button", { name: "Drill this" }));
    await waitFor(() => expect(api.makeDue).toHaveBeenCalledWith({ color: "white", positionKey: START_KEY }, expect.anything()));
    expect(await screen.findByRole("button", { name: "Due now in the drill" })).toBeDisabled();
    api.previewLine.mockResolvedValue(preview({ mistakes: 0 }));
    fireEvent.click(screen.getByRole("button", { name: "Add to repertoire" }));
    await waitFor(() => expect(api.previewLine).toHaveBeenCalledWith({ color: "white", source: "deviation", gameId: "g1", ply: 2 }));
  });
});
