import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import GameDetailPage from "@/pages/GameDetailPage";
import * as gamesApi from "@/api/games";
import * as reviewsApi from "@/api/reviews";
import * as coachApi from "@/api/coach";
import * as selfReviewApi from "@/api/selfReview";
import type { SelfReview, TurningPoint } from "@/types/selfReview";
import { Chess } from "chess.js";
import type { GameDetail } from "@/types/games";

vi.mock("@/api/games", () => ({ fetchGame: vi.fn() }));
// The board stand-in shows its position and arrows, and plays two moves by drag.
vi.mock("react-chessboard", () => ({
  Chessboard: ({ options }: {
    options: {
      position: string;
      arrows?: unknown[];
      allowDragging?: boolean;
      onPieceDrop?: (a: { sourceSquare: string; targetSquare: string }) => boolean;
    };
  }) => (
    <div data-testid="board" data-position={options.position} data-arrows={JSON.stringify(options.arrows ?? [])}
      data-draggable={String(!!options.allowDragging)}>
      <button onClick={() => options.onPieceDrop?.({ sourceSquare: "g1", targetSquare: "f3" })}>drag g1f3</button>
      <button onClick={() => options.onPieceDrop?.({ sourceSquare: "d2", targetSquare: "d4" })}>drag d2d4</button>
    </div>
  ),
}));
vi.mock("@/api/coach", () => ({ fetchCoachThread: vi.fn(), askCoach: vi.fn() }));
vi.mock("@/components/ReviewPanel", () => ({ default: () => null }));
vi.mock("@/api/reviews", () => ({ requestReview: vi.fn(), fetchReviewRequests: vi.fn() }));
vi.mock("@/api/selfReview", () => ({ fetchSelfReview: vi.fn(), submitSelfReview: vi.fn(), createDrill: vi.fn(), fetchReviewQueue: vi.fn() }));

const api = vi.mocked(gamesApi);

const game = {
  id: "g1", oppUsername: "bob", userColor: "white", result: "loss", playedAt: null, timeClass: "rapid",
  userRating: 1100, oppRating: 1100, analysisStatus: "pending", eco: null, openingName: null,
  termination: null, moves: [],
  pgn: "1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 *",
} as unknown as GameDetail;

function Where() {
  const l = useLocation();
  return <p data-testid="where">{l.pathname + l.search}</p>;
}

function renderAt(url: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <Routes><Route path="/games/:id" element={<><GameDetailPage /><Where /></>} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const crumbs = () => screen.getByRole("navigation", { name: "Breadcrumb" });

describe("GameDetailPage move in the URL", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.fetchGame.mockResolvedValue(game);
  });

  it("opens at ?ply and shows it in the breadcrumbs", async () => {
    renderAt("/games/g1?ply=4");
    expect(await screen.findByText("4 / 6")).toBeInTheDocument();
    expect(crumbs()).toHaveTextContent("Games›vs bob›Move 2…");
  });

  it("stepping moves updates the URL", async () => {
    renderAt("/games/g1?ply=4");
    await screen.findByText("4 / 6");
    fireEvent.click(screen.getByText("▶"));
    expect(screen.getByText("5 / 6")).toBeInTheDocument();
    expect(screen.getByTestId("where")).toHaveTextContent("/games/g1?ply=5");
    fireEvent.click(screen.getByText("⏮"));
    expect(screen.getByTestId("where")).toHaveTextContent(/^\/games\/g1$/);
  });

  it("the game breadcrumb goes back to the start position", async () => {
    renderAt("/games/g1?ply=4");
    await screen.findByText("4 / 6");
    fireEvent.click(screen.getByRole("link", { name: "vs bob" }));
    expect(screen.getByText("0 / 6")).toBeInTheDocument();
    expect(crumbs()).not.toHaveTextContent("Move");
  });

  it("a ply past the end shows the last move", async () => {
    renderAt("/games/g1?ply=99");
    expect(await screen.findByText("6 / 6")).toBeInTheDocument();
  });
});

// S7, item 1.2: ←/→ previous/next move, ↑/↓ first/last.
describe("GameDetailPage arrow keys", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.fetchGame.mockResolvedValue(game);
  });

  it("← and → step one move, ↑ and ↓ jump to the first and last", async () => {
    renderAt("/games/g1?ply=3");
    await screen.findByText("3 / 6");
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(screen.getByText("4 / 6")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(screen.getByText("2 / 6")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "ArrowDown" });
    expect(screen.getByText("6 / 6")).toBeInTheDocument();
    expect(screen.getByTestId("where")).toHaveTextContent("/games/g1?ply=6");
    fireEvent.keyDown(window, { key: "ArrowUp" });
    expect(screen.getByText("0 / 6")).toBeInTheDocument();
  });

  // Found in the browser check: two presses before a re-render only advanced one move.
  it("counts every press even when they arrive before the page re-renders", async () => {
    renderAt("/games/g1?ply=1");
    await screen.findByText("1 / 6");
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));
    });
    expect(screen.getByText("4 / 6")).toBeInTheDocument();
    expect(screen.getByTestId("where")).toHaveTextContent("/games/g1?ply=4");
  });

  it("ignores the keys while typing, with a modifier, or while a dialog is open", async () => {
    renderAt("/games/g1?ply=3");
    await screen.findByText("3 / 6");
    const input = document.createElement("input");
    document.body.appendChild(input);
    fireEvent.keyDown(input, { key: "ArrowRight" });
    fireEvent.keyDown(window, { key: "ArrowRight", altKey: true });
    const dialog = document.createElement("dialog");
    dialog.setAttribute("open", "");
    document.body.appendChild(dialog);
    fireEvent.keyDown(window, { key: "ArrowDown" });
    expect(screen.getByText("3 / 6")).toBeInTheDocument();
    input.remove();
    dialog.remove();
  });

  it("the buttons are labelled and name their keys", async () => {
    renderAt("/games/g1?ply=3");
    await screen.findByText("3 / 6");
    expect(screen.getByRole("button", { name: "Next move" })).toHaveAttribute("title", "Next move (→)");
    expect(screen.getByRole("button", { name: "First move" })).toHaveAttribute("title", "First move (↑)");
  });
});

// ADR 0020: "Train this game's mistakes" also asks for the review, so it is ready after practice.
describe("GameDetailPage training bridge", () => {
  const move = (ply: number, san: string, fenAfter: string, isMistake = false) => ({
    ply, color: ply % 2 ? "white" : "black", san, fenAfter, classification: isMistake ? "blunder" : "good",
    winPctBefore: 50, winPctAfter: 50, winPctLoss: 0, bestUci: null, isMistake,
  });
  const analyzed = {
    ...game,
    analysisStatus: "done",
    moves: [
      move(1, "e4", "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1", true),
      move(2, "e5", "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2"),
    ],
  } as unknown as GameDetail;

  beforeEach(() => {
    vi.resetAllMocks();
    api.fetchGame.mockResolvedValue(analyzed);
    vi.mocked(reviewsApi).requestReview.mockResolvedValue({ status: "QUEUED", request: null });
  });

  it("requests the review and goes to the session", async () => {
    renderAt("/games/g1");
    fireEvent.click(await screen.findByRole("link", { name: /Train this game/ }));
    await waitFor(() => expect(vi.mocked(reviewsApi).requestReview).toHaveBeenCalledWith("g1"));
    expect(screen.queryByTestId("where")).toBeNull(); // left the game route for /sessions
  });
});

// Phase 10b: the engine's view beside the played move, the coach, and the guide (ADR 0022).
function analyzedGame(): GameDetail {
  const chess = new Chess();
  const spec = [
    { san: "e4", classification: "best", bestUci: "e2e4", pv: ["e2e4", "e7e5"] },
    { san: "e5", classification: "best", bestUci: "e7e5", pv: ["e7e5"] },
    { san: "Nf3", classification: "mistake", bestUci: "d2d4", pv: ["d2d4", "e5d4", "d1d4"] },
    { san: "Nc6", classification: "good", bestUci: "b8c6", pv: ["b8c6"] },
  ];
  const moves = spec.map((m, i) => {
    chess.move(m.san);
    return {
      ply: i + 1, color: i % 2 === 0 ? "white" : "black", san: m.san, fenAfter: chess.fen(),
      classification: m.classification, winPctBefore: 55, winPctAfter: m.classification === "mistake" ? 40 : 55,
      winPctLoss: m.classification === "mistake" ? 15 : 0, bestUci: m.bestUci, pvUci: m.pv,
      isMistake: m.classification === "mistake",
    };
  });
  return { ...game, analysisStatus: "done", moves } as unknown as GameDetail;
}

const FEN_AFTER_E5 = "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2";

describe("GameDetailPage analysis and coach (Phase 10b)", () => {
  const coach = vi.mocked(coachApi);
  beforeEach(() => {
    vi.resetAllMocks();
    window.localStorage.setItem("chess-trainer-analysis-guide-seen", "1");
    api.fetchGame.mockResolvedValue(analyzedGame());
    coach.fetchCoachThread.mockResolvedValue({ id: null, gameId: "g1", ply: 3, puzzleId: null, messages: [], pending: false });
  });

  it("shows the played move next to the engine's best move and line, in SAN", async () => {
    renderAt("/games/g1?ply=3");
    expect(await screen.findByText("2. Nf3")).toBeInTheDocument();
    expect(screen.getByText("Mistake")).toBeInTheDocument();
    expect(screen.getByText("Your winning chances: 55% → 40%")).toBeInTheDocument();
    expect(screen.getByText("d4")).toBeInTheDocument();
    expect(screen.getByText("d4 exd4 Qxd4")).toBeInTheDocument();
  });

  it("says when the engine's top move was played", async () => {
    renderAt("/games/g1?ply=1");
    expect(await screen.findByText("This was the engine's top move.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Show best move" })).not.toBeInTheDocument();
  });

  it("shows the best move as an arrow on the position before the move", async () => {
    renderAt("/games/g1?ply=3");
    fireEvent.click(await screen.findByRole("button", { name: "Show best move" }));

    const board = screen.getByTestId("board");
    expect(board.dataset.position).toBe(FEN_AFTER_E5);
    expect(JSON.parse(board.dataset.arrows!)).toEqual([expect.objectContaining({ startSquare: "d2", endSquare: "d4" })]);
    expect(screen.getByText("The board shows the position before 2. Nf3.")).toBeInTheDocument();
    fireEvent.click(screen.getByText("▶")); // stepping away ends it
    expect(JSON.parse(screen.getByTestId("board").dataset.arrows!)).toEqual([]);
  });

  it("lets the player look for a better move", async () => {
    renderAt("/games/g1?ply=3");
    fireEvent.click(await screen.findByRole("button", { name: "Find a better move" }));
    expect(screen.getByTestId("board").dataset.draggable).toBe("true");
    expect(screen.getByText("Drag a piece: find a better move than Nf3.")).toBeInTheDocument();

    fireEvent.click(screen.getByText("drag g1f3"));
    expect(screen.getByText(/Not the engine's choice/)).toBeInTheDocument();
    fireEvent.click(screen.getByText("drag d2d4"));
    expect(screen.getByText("That's the engine's move.")).toBeInTheDocument();
    expect(screen.getByTestId("board").dataset.draggable).toBe("false");
  });

  it("asks the coach about the selected move", async () => {
    renderAt("/games/g1?ply=3");
    expect(await screen.findByRole("region", { name: "Ask the coach" })).toHaveTextContent("About 2. Nf3 (your move)");
    await waitFor(() => expect(coach.fetchCoachThread).toHaveBeenCalledWith({ gameId: "g1", ply: 3 }));
    expect(screen.getByRole("button", { name: "Why is this move bad?" })).toBeInTheDocument();
  });

  it("jumps between the player's mistakes", async () => {
    renderAt("/games/g1");
    fireEvent.click(await screen.findByRole("button", { name: "Go to your first mistake →" }));
    expect(screen.getByText("3 / 4")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next mistake ▶" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "◀ Previous mistake" }));
    expect(screen.getByText("3 / 4")).toBeInTheDocument(); // no earlier mistake: stays
  });

  it("shows the analysis guide on the first visit, and ? brings it back", async () => {
    window.localStorage.removeItem("chess-trainer-analysis-guide-seen");
    renderAt("/games/g1");
    const guide = await screen.findByRole("region", { name: "How to read the analysis" });
    fireEvent.click(within(guide).getByRole("button", { name: "Got it" }));
    expect(screen.queryByRole("region", { name: "How to read the analysis" })).not.toBeInTheDocument();
    expect(window.localStorage.getItem("chess-trainer-analysis-guide-seen")).toBe("1");

    fireEvent.click(screen.getByRole("button", { name: "How to read the analysis" }));
    expect(screen.getByRole("region", { name: "How to read the analysis" })).toBeInTheDocument();
  });
});

describe("GameDetailPage for a master game (ADR 0024)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.fetchGame.mockResolvedValue({
      ...game,
      userColor: null,
      oppUsername: null,
      result: null,
      master: {
        white: "Paul Morphy", black: "Duke of Brunswick and Count Isouard", event: "Opera Game", year: "1858",
        result: "1-0", theme: "Fast development", sourceUrl: "https://en.wikipedia.org/wiki/Opera_Game",
        license: "Public domain (game score of 1858)",
      },
    } as unknown as GameDetail);
  });

  it("names the players, links back to Training, and offers no review", async () => {
    renderAt("/games/g1");
    expect((await screen.findAllByText(/Paul Morphy – Duke of Brunswick/)).length).toBeGreaterThan(0);
    expect(crumbs()).toHaveTextContent("Training›Master games›Paul Morphy – Duke of Brunswick and Count Isouard");
    expect(screen.getByText(/Public domain \(game score of 1858\)/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "More master games →" })).toHaveAttribute("href", "/training?tab=master");
    expect(screen.queryByText("AI Review")).not.toBeInTheDocument();
    expect(screen.queryByText(/as White|as Black/)).not.toBeInTheDocument();
  });
});

// ADR 0036: turning points, review it yourself, and Drill this.
describe("GameDetailPage review that trains (Phase 16)", () => {
  const sr = vi.mocked(selfReviewApi);
  const turningPoint: TurningPoint = {
    ply: 3, color: "white", san: "Nf3", kinds: ["swing", "decisive"], winPctLoss: 15,
    playerWinPctBefore: 55, playerWinPctAfter: 40, ownMove: true,
  };
  const withPoints = () => ({ ...analyzedGame(), turningPoints: { runId: "r1", version: "1", points: [turningPoint] } }) as GameDetail;
  const attempt: SelfReview = {
    id: "s1", gameId: "g1", runId: "r1", turningPointsVersion: "1", createdAt: "2026-12-04T10:00:00Z", found: 1, total: 1,
    turningPoints: [{ point: { ...turningPoint, kinds: ["swing", "decisive"] }, found: true, foundBy: 3 }],
    marks: [{ ply: 3, san: "Nf3", color: "white", ownMove: true, turningPointPly: 3, playedClassification: "mistake", playedLoss: 15,
      bestUci: "d2d4", proposal: { uci: "d2d4", verdict: "best", loss: 0, atLeastLoss: null, bestUci: "d2d4" } }],
    stale: false,
  };

  beforeEach(() => {
    vi.resetAllMocks();
    window.localStorage.setItem("chess-trainer-analysis-guide-seen", "1");
    api.fetchGame.mockResolvedValue(withPoints());
    vi.mocked(coachApi).fetchCoachThread.mockResolvedValue({ id: null, gameId: "g1", ply: 3, puzzleId: null, messages: [], pending: false });
  });

  it("lists the engine's turning points without a review", async () => {
    sr.fetchSelfReview.mockResolvedValue({ canReview: true, reason: null, attempt: null });
    renderAt("/games/g1");
    const list = await screen.findByRole("region", { name: "Turning points" });
    expect(within(list).getByText(/Lost it here · Big swing/)).toBeInTheDocument();
    fireEvent.click(within(list).getByRole("button", { name: /Nf3/ }));
    expect(screen.getByTestId("where")).toHaveTextContent("/games/g1?ply=3");
  });

  it("hides the engine until you submit, then reveals what you found", async () => {
    sr.fetchSelfReview.mockResolvedValueOnce({ canReview: true, reason: null, attempt: null })
      .mockResolvedValue({ canReview: false, reason: null, attempt });
    sr.submitSelfReview.mockResolvedValue(attempt);
    renderAt("/games/g1?ply=3");
    fireEvent.click(await screen.findByRole("button", { name: "Review it yourself" }));
    expect(screen.getByTestId("where")).toHaveTextContent("self=1");
    expect(screen.queryByRole("region", { name: "Turning points" })).toBeNull();
    expect(screen.queryByText("Win Probability")).toBeNull();
    expect(screen.queryByText(/Engine.s best/)).toBeNull();
    expect(screen.queryByRole("link", { name: /Train this game/ })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Propose a better move" }));
    expect(screen.getByTestId("board")).toHaveAttribute("data-draggable", "true");
    fireEvent.click(screen.getByText("drag d2d4"));
    expect(screen.getByText(/you propose d2d4/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Submit and reveal" }));
    await waitFor(() => expect(sr.submitSelfReview).toHaveBeenCalledWith("g1", [{ ply: 3, proposedUci: "d2d4" }]));
    expect(await screen.findByText("Your review: you found 1 of 1 turning points")).toBeInTheDocument();
    expect(screen.getByText("The engine's best move")).toBeInTheDocument();
    expect(screen.getByText("Win Probability")).toBeInTheDocument();
  });

  it("offers Drill this on your own moves of your own games", async () => {
    sr.fetchSelfReview.mockResolvedValue({ canReview: true, reason: null, attempt: null });
    sr.createDrill.mockResolvedValue({ puzzleId: "p1", created: true, solutionUci: "d2d4", clearBest: true, gapToSecond: 20, themes: ["drill"] });
    renderAt("/games/g1?ply=3");
    fireEvent.click(await screen.findByRole("button", { name: "🎯 Drill this" }));
    await waitFor(() => expect(sr.createDrill).toHaveBeenCalledWith("g1", 3));
    expect(await screen.findByText("Added to your puzzles, due now.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Practise it now →" })).toHaveAttribute("href", "/sessions");
  });

  it("offers no self-review or drill on a followed player's game", async () => {
    sr.fetchSelfReview.mockResolvedValue({ canReview: false, reason: "Only your own games can be reviewed and drilled.", attempt: null });
    renderAt("/games/g1?ply=3");
    await screen.findByRole("region", { name: "Turning points" });
    expect(screen.queryByRole("button", { name: "Review it yourself" })).toBeNull();
    expect(screen.queryByRole("button", { name: "🎯 Drill this" })).toBeNull();
    expect(screen.queryByRole("link", { name: /Save it|Convert it/ })).toBeNull();
  });

  it("links the move that lost the game to a Save it play-out (Phase 17)", async () => {
    sr.fetchSelfReview.mockResolvedValue({ canReview: true, reason: null, attempt: null });
    renderAt("/games/g1");
    expect(await screen.findByText("Nf3 lost a playable position. Can you hold it now?")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Save it →" })).toHaveAttribute("href", "/training/endgames/play?key=game%3Ag1%3A3");
  });

  it("calls a thrown-away win Convert it (Phase 17)", async () => {
    sr.fetchSelfReview.mockResolvedValue({ canReview: true, reason: null, attempt: null });
    api.fetchGame.mockResolvedValue({
      ...withPoints(), result: "draw",
      turningPoints: { runId: "r1", version: "1", points: [{ ...turningPoint, playerWinPctBefore: 85 }] },
    } as GameDetail);
    renderAt("/games/g1");
    expect(await screen.findByRole("link", { name: "Convert it →" })).toBeInTheDocument();
  });
});
