import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, act, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import PuzzleBoard from "@/components/PuzzleBoard";
import * as puzzlesApi from "@/api/puzzles";
import * as coachApi from "@/api/coach";
import type { PuzzleDto } from "@/types/puzzles";

vi.mock("@/api/puzzles", () => ({
  fetchPuzzleSolution: vi.fn(),
  fetchPuzzleHint: vi.fn(),
  submitAttempt: vi.fn(),
}));

vi.mock("@/api/coach", () => ({ fetchCoachThread: vi.fn(), askCoach: vi.fn() }));

// The real board needs browser layout. This stand-in exposes the drop handler as a button that
// plays e2e4, and lists the highlighted squares.
vi.mock("react-chessboard", () => ({
  Chessboard: ({ options }: {
    options: {
      onPieceDrop: (a: { sourceSquare: string; targetSquare: string }) => boolean;
      squareStyles?: Record<string, unknown>;
    };
  }) => (
    <>
      <button onClick={() => options.onPieceDrop({ sourceSquare: "e2", targetSquare: "e4" })}>play e2e4</button>
      <button onClick={() => options.onPieceDrop({ sourceSquare: "e7", targetSquare: "e8" })}>play e7e8</button>
      <button onClick={() => options.onPieceDrop({ sourceSquare: "e7", targetSquare: "e5" })}>play e7e5</button>
      <button onClick={() => options.onPieceDrop({ sourceSquare: "f1", targetSquare: "c4" })}>play f1c4</button>
      <span data-testid="position">{(options as { position?: string }).position}</span>
      <span data-testid="highlighted">{Object.keys(options.squareStyles ?? {}).sort().join(",")}</span>
    </>
  ),
}));

const api = vi.mocked(puzzlesApi);
const coach = vi.mocked(coachApi);
const emptyThread = { id: null, gameId: null, ply: null, puzzleId: "p1", messages: [], pending: false };

/** The server's judgement (ADR 0023): solved when the first move is e2e4, in time. */
function serverJudges() {
  api.submitAttempt.mockImplementation(async (puzzleId, a) => ({
    id: "a1", puzzleId, attemptedAt: "", solutionUci: ["e2e4"],
    solved: a.movesTried[0] === "e2e4" && (!a.timeLimitMs || (a.timeMs ?? Infinity) <= a.timeLimitMs),
  }));
}

const puzzle: PuzzleDto = {
  id: "p1",
  fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
  sideToMove: "white",
  solutionLength: 1,
  themes: ["hanging_piece", "blunder"],
  source: "own_game",
  gameId: null,
  ply: null,
};

function renderBoard(props: Partial<Parameters<typeof PuzzleBoard>[0]> = {}) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const onResult = vi.fn();
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <PuzzleBoard puzzle={puzzle} onResult={onResult} {...props} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { onResult };
}

describe("PuzzleBoard timed drill", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    coach.fetchCoachThread.mockResolvedValue(emptyThread);
    // Fake only the interval and the clock, so promises and waitFor keep working.
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    serverJudges();
  });
  afterEach(() => vi.useRealTimers());

  it("shows the countdown, then records a failure with timeMs when it runs out", async () => {
    const { onResult } = renderBoard({ timeLimitMs: 20_000 });
    expect(screen.getByText("20s")).toBeInTheDocument();

    act(() => { vi.advanceTimersByTime(10_000); });
    expect(screen.getByText("10s")).toBeInTheDocument();
    expect(api.submitAttempt).not.toHaveBeenCalled();

    act(() => { vi.advanceTimersByTime(10_200); });

    expect(await screen.findByText("⏱ Time's up")).toBeInTheDocument();
    await waitFor(() => expect(api.submitAttempt).toHaveBeenCalledTimes(1));
    expect(api.submitAttempt).toHaveBeenCalledWith("p1", expect.objectContaining({
      movesTried: [], timeMs: 20_000, timeLimitMs: 20_000,
    }));
    expect(onResult).toHaveBeenCalledWith(false);
    expect(await screen.findByText("e4")).toBeInTheDocument(); // the solution is shown, in SAN

    // A late move does nothing: the attempt is already decided.
    fireEvent.click(screen.getByText("play e2e4"));
    act(() => { vi.advanceTimersByTime(30_000); });
    expect(api.submitAttempt).toHaveBeenCalledTimes(1);
  });

  it("a move in time stops the clock and records the response time", async () => {
    const { onResult } = renderBoard({ timeLimitMs: 20_000 });

    act(() => { vi.advanceTimersByTime(7_000); });
    fireEvent.click(screen.getByText("play e2e4"));

    expect(await screen.findByText("✓ Correct!")).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(30_000); }); // the expired clock must not fire
    expect(api.submitAttempt).toHaveBeenCalledTimes(1);
    const [, attempt] = api.submitAttempt.mock.calls[0];
    expect(attempt).toMatchObject({ movesTried: ["e2e4"], timeLimitMs: 20_000 });
    expect(attempt).not.toHaveProperty("solved");
    expect(attempt.timeMs).toBeGreaterThanOrEqual(7_000);
    expect(attempt.timeMs).toBeLessThan(20_000);
    expect(onResult).toHaveBeenCalledWith(true);
    expect(onResult).toHaveBeenCalledTimes(1);
  });

  it("untimed puzzles show no countdown and send no limit", async () => {
    renderBoard();
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("play e2e4"));
    await waitFor(() => expect(api.submitAttempt).toHaveBeenCalledTimes(1));
    expect(api.submitAttempt.mock.calls[0][1]).not.toHaveProperty("timeLimitMs");
  });
});

describe("PuzzleBoard hint (S7, item 1.5; ADR 0023)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    coach.fetchCoachThread.mockResolvedValue(emptyThread);
    api.fetchPuzzleHint.mockResolvedValue({ puzzleId: "p1", square: "e2" });
  });

  it("highlights only the piece to move, from the hint endpoint, never the solution", async () => {
    renderBoard();
    fireEvent.click(screen.getByRole("button", { name: /hint/i }));
    await waitFor(() => expect(screen.getByTestId("highlighted")).toHaveTextContent("e2"));
    expect(screen.getByTestId("highlighted").textContent).not.toContain("e4");
    expect(api.fetchPuzzleSolution).not.toHaveBeenCalled();
  });
});

describe("PuzzleBoard judging (ADR 0023)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    coach.fetchCoachThread.mockResolvedValue(emptyThread);
    serverJudges();
  });

  it("asks the server, never fetches the solution first, and shows the server's verdict", async () => {
    api.submitAttempt.mockResolvedValueOnce({ id: "a1", puzzleId: "p1", attemptedAt: "", solved: false, solutionUci: ["d2d4"] });
    const { onResult } = renderBoard();

    fireEvent.click(screen.getByText("play e2e4"));

    expect(await screen.findByText("✗ Not quite")).toBeInTheDocument();
    expect(screen.getByText("d4")).toBeInTheDocument();
    expect(onResult).toHaveBeenCalledWith(false);
    expect(api.fetchPuzzleSolution).not.toHaveBeenCalled();
  });

  it("sends a promotion with its piece, as the solution has it", async () => {
    renderBoard({ puzzle: { ...puzzle, fen: "8/4P3/8/8/8/8/8/K6k w - - 0 1" } });

    fireEvent.click(screen.getByText("play e7e8"));

    await waitFor(() => expect(api.submitAttempt).toHaveBeenCalledTimes(1));
    expect(api.submitAttempt.mock.calls[0][1].movesTried).toEqual(["e7e8q"]);
  });

  it("without retries (sessions), a failed puzzle can be practised again without recording", async () => {
    api.submitAttempt.mockResolvedValueOnce({ id: "a1", puzzleId: "p1", attemptedAt: "", solved: false, solutionUci: ["e2e4"] });
    const { onResult } = renderBoard({ allowRetry: false });

    fireEvent.click(screen.getByText("play e2e4"));
    expect(await screen.findByText("✗ Not quite")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "↺ Try Again" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "↺ Practice it again" }));
    fireEvent.click(screen.getByText("play e2e4"));

    expect(await screen.findByText("✓ Correct!")).toBeInTheDocument();
    expect(screen.getByText("Practice: not recorded.")).toBeInTheDocument();
    expect(api.submitAttempt).toHaveBeenCalledTimes(1);
    expect(onResult).toHaveBeenCalledTimes(1);
  });

  it("offers the coach once the attempt is recorded", async () => {
    renderBoard();
    expect(screen.queryByRole("region", { name: "Ask the coach" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("play e2e4"));

    expect(await screen.findByRole("region", { name: "Ask the coach" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Why does this move work?" })).toBeInTheDocument();
  });

  it("takes the move back when it could not be recorded", async () => {
    api.submitAttempt.mockRejectedValueOnce(new Error("offline"));
    const { onResult } = renderBoard();

    fireEvent.click(screen.getByText("play e2e4"));

    expect(await screen.findByRole("alert")).toHaveTextContent("Your move could not be checked. offline");
    expect(onResult).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("play e2e4")); // the move can be played again
    expect(await screen.findByText("✓ Correct!")).toBeInTheDocument();
  });
});

describe("PuzzleBoard calculation mode (ADR 0034)", () => {
  const longer: PuzzleDto = { ...puzzle, id: "p2", solutionLength: 3, source: "lichess", themes: ["mate-in-two"] };

  beforeEach(() => {
    vi.resetAllMocks();
    coach.fetchCoachThread.mockResolvedValue(emptyThread);
  });

  it("is offered only for a line of at least three moves", () => {
    renderBoard();
    expect(screen.queryByRole("button", { name: "Calculate the line" })).not.toBeInTheDocument();
  });

  it("enters the whole line without moving the pieces, then shows where it differs", async () => {
    api.submitAttempt.mockResolvedValueOnce({
      id: "a1", puzzleId: "p2", attemptedAt: "", solved: false, solutionUci: ["e2e4", "e7e5", "g1f3"],
      mode: "line", lineResult: "first_move", differsAt: 2,
      rating: { mode: "line", motif: "missed_mate", before: 1500, after: 1440, motifRating: 1440, provisional: true, puzzleRating: 1400 },
    });
    const { onResult } = renderBoard({ puzzle: longer });

    fireEvent.click(screen.getByRole("button", { name: "Calculate the line" }));
    expect(screen.getByRole("button", { name: "Calculate the line" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByText("play e2e4"));
    fireEvent.click(screen.getByText("play e7e5"));
    fireEvent.click(screen.getByText("play f1c4"));
    // The board still shows the puzzle's position.
    expect(screen.getByTestId("position")).toHaveTextContent(puzzle.fen);
    expect(screen.getByRole("list", { name: "Your line" })).toHaveTextContent("1.e4e52.Bc4");
    expect(api.submitAttempt).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getByRole("list", { name: "Your line" })).toHaveTextContent("1.e4e5");
    fireEvent.click(screen.getByText("play f1c4"));
    fireEvent.click(screen.getByRole("button", { name: "Submit line" }));

    expect(await screen.findByText("Right first move, but the line went wrong later.")).toBeInTheDocument();
    expect(api.submitAttempt.mock.calls[0][1]).toMatchObject({ mode: "line", movesTried: ["e2e4", "e7e5", "f1c4"] });
    expect(screen.getByText("Bc4")).toHaveClass("font-semibold");
    expect(screen.getByText(/Engine line/)).toHaveTextContent("e4 e5 Nf3");
    expect(screen.getByText(/Calculation rating 1440\? \(−60\)/)).toBeInTheDocument();
    expect(onResult).toHaveBeenCalledWith(false);
  });

  it("find the move stays the default and sends no mode", async () => {
    serverJudges();
    renderBoard({ puzzle: longer });
    fireEvent.click(screen.getByText("play e2e4"));
    expect(await screen.findByText("✓ Correct!")).toBeInTheDocument();
    expect(api.submitAttempt.mock.calls[0][1].mode).toBeUndefined();
    expect(screen.queryByRole("button", { name: "Calculate the line" })).not.toBeInTheDocument();
  });
});
