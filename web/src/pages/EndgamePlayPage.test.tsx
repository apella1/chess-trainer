import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import EndgamePlayPage from "@/pages/EndgamePlayPage";
import * as endgamesApi from "@/api/endgames";
import type { Attempt } from "@/types/endgames";

vi.mock("@/api/endgames", () => ({
  fetchAttempt: vi.fn(), startAttempt: vi.fn(), playMove: vi.fn(), resignAttempt: vi.fn(),
  fetchEndgames: vi.fn(), fetchConversions: vi.fn(),
}));
// The board stand-in shows its position and drops the white king from e1 to d2.
vi.mock("react-chessboard", () => ({
  Chessboard: ({ options }: { options: { position: string; allowDragging?: boolean; onPieceDrop?: (a: { sourceSquare: string; targetSquare: string }) => boolean } }) => (
    <div data-testid="board" data-fen={options.position} data-draggable={String(options.allowDragging)}>
      <button type="button" onClick={() => options.onPieceDrop?.({ sourceSquare: "e1", targetSquare: "d2" })}>drop Kd2</button>
      <button type="button" onClick={() => options.onPieceDrop?.({ sourceSquare: "e1", targetSquare: "e3" })}>drop Ke3</button>
    </div>
  ),
}));
const api = vi.mocked(endgamesApi);

const fen = "8/8/8/4k3/8/8/8/3QK3 w - - 0 1";
const attempt: Attempt = {
  id: "a1", positionKey: "lib:mate-queen:box", source: "library", title: "Mating with the queen: Mate with king and queen",
  prompt: "White to play and mate.", gameId: null, ply: null, startFen: fen, fen, playerColor: "white", goal: "mate",
  moveLimit: 25, playerMoves: 0, moves: [], status: "playing", endReason: null, engine: null, depth: null,
  createdAt: "2026-12-04T10:00:00Z", finishedAt: null, progress: null,
};
const afterOne: Attempt = {
  ...attempt, playerMoves: 1, fen: "8/8/8/5k2/8/8/3K4/3Q4 w - - 2 2", engine: "Stockfish 17", depth: 20,
  moves: [
    { uci: "e1d2", san: "Kd2", by: "player", fen: "x", playerWinPct: 97.2 },
    { uci: "e5f5", san: "Kf5", by: "engine", fen: "8/8/8/5k2/8/8/3K4/3Q4 w - - 2 2", playerWinPct: null },
  ],
};

function renderAt(url: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <Routes><Route path="/training/endgames/play" element={<EndgamePlayPage />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("EndgamePlayPage", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("starts the position, shows the goal and plays a move with the engine's reply", async () => {
    api.startAttempt.mockResolvedValue(attempt);
    api.fetchAttempt.mockResolvedValue(attempt);
    api.playMove.mockResolvedValue(afterOne);
    renderAt("/training/endgames/play?key=lib%3Amate-queen%3Abox");

    fireEvent.click(await screen.findByRole("button", { name: "Start" }));
    expect(await screen.findByText("Checkmate")).toBeInTheDocument();
    expect(api.startAttempt.mock.calls[0][0]).toBe("lib:mate-queen:box");
    expect(screen.getByText(/Move 1 of 25/)).toBeInTheDocument();
    expect(screen.getByTestId("board")).toHaveAttribute("data-fen", fen);

    fireEvent.click(screen.getByRole("button", { name: "drop Kd2" }));
    await waitFor(() => expect(api.playMove).toHaveBeenCalledWith("a1", "e1d2"));
    expect(await screen.findByText("Kf5")).toBeInTheDocument();
    expect(screen.getByText(/Move 2 of 25/)).toBeInTheDocument();
    expect(screen.getByText(/97% for you/)).toBeInTheDocument();
    expect(screen.getByTestId("board")).toHaveAttribute("data-fen", afterOne.fen);
  });

  it("does not send an illegal move", async () => {
    api.fetchAttempt.mockResolvedValue(attempt);
    renderAt("/training/endgames/play?key=lib%3Amate-queen%3Abox&attempt=a1");
    fireEvent.click(await screen.findByRole("button", { name: "drop Ke3" }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(api.playMove).not.toHaveBeenCalled();
  });

  it("shows a success, when it comes back, and links back to the lesson", async () => {
    api.fetchAttempt.mockResolvedValue({
      ...afterOne, status: "success", endReason: "goal", finishedAt: "2026-12-04T10:05:00Z",
      progress: { box: 2, dueAt: "2026-12-05T10:05:00Z", due: false, lastResult: "success", attempts: 1, successes: 1, learned: true },
    });
    renderAt("/training/endgames/play?key=lib%3Amate-queen%3Abox&attempt=a1");
    expect(await screen.findByText("Success")).toBeInTheDocument();
    expect(screen.getByText("Goal reached. Well played.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to the lesson" })).toHaveAttribute("href", "/training/endgames/mate-queen");
    expect(screen.getByTestId("board")).toHaveAttribute("data-draggable", "false");
    expect(screen.queryByRole("button", { name: "Resign" })).not.toBeInTheDocument();
  });

  it("explains a failed game position and links back to the game", async () => {
    api.fetchAttempt.mockResolvedValue({
      ...afterOne, positionKey: "game:g1:41", source: "game", gameId: "g1", ply: 41, goal: "draw", title: "Save it",
      status: "failed", endReason: "impossible",
      progress: { box: 1, dueAt: "2026-12-04T10:05:00Z", due: true, lastResult: "failed", attempts: 1, successes: 0, learned: false },
    });
    renderAt("/training/endgames/play?key=game%3Ag1%3A41&attempt=a1");
    expect(await screen.findByText("Not this time")).toBeInTheDocument();
    expect(screen.getByText(/the draw is gone/)).toBeInTheDocument();
    expect(screen.getByText(/stays due today/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to the game" })).toHaveAttribute("href", "/games/g1?ply=41");
  });

  it("says when the engine service is down", async () => {
    api.fetchAttempt.mockResolvedValue(attempt);
    api.playMove.mockRejectedValue(new Error("The engine service is not running, so positions cannot be played out right now."));
    renderAt("/training/endgames/play?key=lib%3Amate-queen%3Abox&attempt=a1");
    fireEvent.click(await screen.findByRole("button", { name: "drop Kd2" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/engine service is not running/);
    expect(screen.getByTestId("board")).toHaveAttribute("data-fen", fen);
  });
});
