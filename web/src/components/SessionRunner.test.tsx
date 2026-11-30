import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { useState, type ReactNode } from "react";
import SessionRunner from "@/components/SessionRunner";
import * as sessionsApi from "@/api/sessions";
import type { PuzzleDto } from "@/types/puzzles";
import type { BoardStatus } from "@/components/PuzzleBoard";

vi.mock("@/api/sessions", () => ({ recordSession: vi.fn() }));

// The real board needs a browser layout; this stand-in exposes Solve/Fail buttons that report a
// result like a first move would.
vi.mock("@/components/PuzzleBoard", () => ({
  default: function FakeBoard({ puzzle, onResult, actions }: {
    puzzle: PuzzleDto;
    onResult?: (solved: boolean) => void;
    actions?: (status: BoardStatus) => ReactNode;
  }) {
    const [status, setStatus] = useState<BoardStatus>("playing");
    return (
      <div>
        <p>board {puzzle.id}</p>
        {status === "playing" && (
          <>
            <button onClick={() => { setStatus("solved"); onResult?.(true); }}>Solve</button>
            <button onClick={() => { setStatus("failed"); onResult?.(false); }}>Fail</button>
          </>
        )}
        {actions?.(status)}
      </div>
    );
  },
}));

const api = vi.mocked(sessionsApi);

const puzzle = (id: string): PuzzleDto => ({
  id, fen: "8/8/8/8/8/8/8/K6k w - - 0 1", sideToMove: "white", solutionLength: 1,
  themes: ["missed_fork", "blunder"], source: "own_game", gameId: null, ply: null,
});

function renderRunner(props: Partial<Parameters<typeof SessionRunner>[0]> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const onClose = vi.fn();
  const utils = render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <SessionRunner
          username="alice"
          puzzles={[puzzle("p1"), puzzle("p2"), puzzle("p3")]}
          focusTypes={["missed_fork"]}
          onClose={onClose}
          onNextSession={vi.fn()}
          {...props}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...utils, onClose };
}

describe("SessionRunner", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.recordSession.mockResolvedValue({
      id: "s1", startedAt: "", finishedAt: "", puzzlesTotal: 3, puzzlesSolved: 2,
      focusTypes: ["missed_fork"], durationMs: 1000, successRate: 66.7,
    });
  });

  it("advances through the queue in order and records the session once", async () => {
    const { unmount } = renderRunner();

    expect(screen.getByText("Puzzle 1 of 3")).toBeInTheDocument();
    expect(screen.getByText("board p1")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Solve"));
    fireEvent.click(screen.getByText("Next puzzle →"));

    expect(screen.getByText("Puzzle 2 of 3")).toBeInTheDocument();
    expect(screen.getByText("board p2")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Fail"));
    fireEvent.click(screen.getByText("Next puzzle →"));

    expect(screen.getByText("board p3")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Solve"));
    fireEvent.click(screen.getByText("Finish session"));

    expect(await screen.findByText("Session complete")).toBeInTheDocument();
    expect(screen.getByText("2 of 3")).toBeInTheDocument();
    expect(await screen.findByText("Saved to your session history.")).toBeInTheDocument();

    unmount(); // leaving the summary must not record again
    expect(api.recordSession).toHaveBeenCalledTimes(1);
    expect(api.recordSession).toHaveBeenCalledWith("alice", expect.objectContaining({
      puzzlesTotal: 3, puzzlesSolved: 2, focusTypes: ["missed_fork"],
    }));
  });

  it("records only the attempted puzzles when the session is ended early", async () => {
    renderRunner();

    fireEvent.click(screen.getByText("Fail"));
    fireEvent.click(screen.getByText("End session"));

    expect(await screen.findByText("Session complete")).toBeInTheDocument();
    await waitFor(() => expect(api.recordSession).toHaveBeenCalledTimes(1));
    expect(api.recordSession).toHaveBeenCalledWith("alice", expect.objectContaining({
      puzzlesTotal: 1, puzzlesSolved: 0,
    }));
  });

  it("records the attempted puzzles when the page is left mid-session", async () => {
    const { unmount } = renderRunner();

    fireEvent.click(screen.getByText("Solve"));
    unmount();

    await waitFor(() => expect(api.recordSession).toHaveBeenCalledTimes(1));
    expect(api.recordSession).toHaveBeenCalledWith("alice", expect.objectContaining({
      puzzlesTotal: 1, puzzlesSolved: 1,
    }));
  });

  it("records nothing when no puzzle was attempted", () => {
    const { unmount, onClose } = renderRunner();

    fireEvent.click(screen.getByText("End session"));
    expect(onClose).toHaveBeenCalledTimes(1);
    unmount();

    expect(api.recordSession).not.toHaveBeenCalled();
  });
});
