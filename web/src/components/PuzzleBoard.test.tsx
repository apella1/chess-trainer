import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, act, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import PuzzleBoard from "@/components/PuzzleBoard";
import * as puzzlesApi from "@/api/puzzles";
import type { PuzzleDto } from "@/types/puzzles";

vi.mock("@/api/puzzles", () => ({
  fetchPuzzleSolution: vi.fn(),
  submitAttempt: vi.fn(),
}));

// The real board needs browser layout. This stand-in exposes the drop handler as a button that
// plays e2e4.
vi.mock("react-chessboard", () => ({
  Chessboard: ({ options }: { options: { onPieceDrop: (a: { sourceSquare: string; targetSquare: string }) => boolean } }) => (
    <button onClick={() => options.onPieceDrop({ sourceSquare: "e2", targetSquare: "e4" })}>play e2e4</button>
  ),
}));

const api = vi.mocked(puzzlesApi);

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
      <PuzzleBoard puzzle={puzzle} username="alice" onResult={onResult} {...props} />
    </QueryClientProvider>,
  );
  return { onResult };
}

describe("PuzzleBoard timed drill", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    // Fake only the interval and the clock, so promises and waitFor keep working.
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    api.fetchPuzzleSolution.mockResolvedValue({ puzzleId: "p1", solutionUci: ["e2e4"] });
    api.submitAttempt.mockResolvedValue({ id: "a1", puzzleId: "p1", solved: false, attemptedAt: "" });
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
    expect(api.submitAttempt).toHaveBeenCalledWith("p1", "alice", expect.objectContaining({
      solved: false, timeMs: 20_000, timeLimitMs: 20_000,
    }));
    expect(onResult).toHaveBeenCalledWith(false);
    expect(await screen.findByText("e2e4")).toBeInTheDocument(); // the solution is shown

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
    const [, , attempt] = api.submitAttempt.mock.calls[0];
    expect(attempt).toMatchObject({ solved: true, timeLimitMs: 20_000 });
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
    expect(api.submitAttempt.mock.calls[0][2]).not.toHaveProperty("timeLimitMs");
  });
});
