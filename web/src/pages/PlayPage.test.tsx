import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import PlayPage from "@/pages/PlayPage";
import * as playApi from "@/api/play";
import type { PracticeGame, PracticeOverview } from "@/types/play";

vi.mock("@/api/play", () => ({
  fetchPracticeOverview: vi.fn(), startPractice: vi.fn(), fetchPracticeGame: vi.fn(), playPracticeMove: vi.fn(),
  answerThreat: vi.fn(), resignPractice: vi.fn(),
}));
vi.mock("@/api/repertoire", () => ({ fetchRepertoire: vi.fn() }));
vi.mock("@/api/endgames", () => ({ fetchEndgames: vi.fn() }));
vi.mock("@/api/training", () => ({ fetchCourses: vi.fn(), fetchCourse: vi.fn() }));
// The board is chess UI; the page only needs "a move was played".
vi.mock("@/components/MoveBoard", () => ({
  default: ({ onMove, disabled, fen }: { onMove: (m: { uci: string; san: string; fenAfter: string }) => void; disabled?: boolean; fen: string }) => (
    <div>
      <span data-testid="board-fen">{fen}</span>
      <button type="button" disabled={disabled} onClick={() => onMove({ uci: "e2e4", san: "e4", fenAfter: "after" })}>board move</button>
    </div>
  ),
}));
const api = vi.mocked(playApi);

const FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const tc = { id: "900+10", label: "15+10", base: 900, increment: 10 };
const now = new Date().toISOString();
const game = (over: Partial<PracticeGame> = {}): PracticeGame => ({
  id: "p1", status: "playing", startKind: "start", startRef: null, startFen: FEN, fen: FEN, playerColor: "white", level: 1300,
  opponent: "Stockfish 17.1 at 1300", timeControl: tc, playerClockMs: 900_000, engineClockMs: 900_000, turn: "player",
  turnStartedAt: now, serverNow: now, moves: [], blunderCheck: false, question: false, checks: [], score: { asked: 0, correct: 0 },
  result: null, endReason: null, gameId: null, analysisStatus: null, createdAt: now, finishedAt: null, ...over,
});
const overview = (over: Partial<PracticeOverview> = {}): PracticeOverview => ({
  levels: [800, 1200, 1300, 1400], defaultLevel: 1300, rating: 1262, timeControls: [{ id: "600+0", label: "10+0", base: 600, increment: 0 }, tc],
  defaultTimeControl: "900+10", current: null, recent: [], clock: null, ...over,
});

function renderPage(url = "/play") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[url]}><PlayPage /></MemoryRouter></QueryClientProvider>);
}

describe("PlayPage", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.fetchPracticeOverview.mockResolvedValue(overview());
  });

  it("starts a game at the chosen level and time control, then plays a move", async () => {
    api.startPractice.mockResolvedValue(game());
    api.fetchPracticeGame.mockResolvedValue(game());
    renderPage();
    expect(await screen.findByText(/No practice games yet/)).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Opponent level" })).toHaveValue("1300");
    fireEvent.change(screen.getByRole("combobox", { name: "Opponent level" }), { target: { value: "1200" } });
    fireEvent.click(screen.getByRole("button", { name: "10+0" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Blunder check" }));
    fireEvent.click(screen.getByRole("button", { name: "Black" }));
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    await waitFor(() => expect(api.startPractice).toHaveBeenCalledWith(
      { kind: "start", level: 1200, timeControl: "600+0", blunderCheck: true, color: "black" }));
    // The clock is running: 15:00 or a second or two less on a slow machine.
    expect((await screen.findByLabelText("You clock")).textContent).toMatch(/^1[45]:\d\d$/);
    api.playPracticeMove.mockResolvedValue(game({ moves: [{ uci: "e2e4", san: "e4", by: "player", clockMs: 905_000, thinkMs: null, engine: null },
      { uci: "e7e5", san: "e5", by: "engine", clockMs: 909_600, thinkMs: 400, engine: "Stockfish" }] }));
    fireEvent.click(screen.getByRole("button", { name: "board move" }));
    await waitFor(() => expect(api.playPracticeMove).toHaveBeenCalledWith("p1", "e2e4"));
    expect(await screen.findByText("e5")).toBeInTheDocument();
  });

  it("takes the time control from the plan's link", async () => {
    api.startPractice.mockResolvedValue(game());
    api.fetchPracticeGame.mockResolvedValue(game());
    renderPage("/play?tc=600%2B0");
    expect(await screen.findByRole("button", { name: "10+0" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    await waitFor(() => expect(api.startPractice).toHaveBeenCalledWith(expect.objectContaining({ timeControl: "600+0" })));
  });

  it("takes a start from a link: a repertoire line", async () => {
    api.startPractice.mockResolvedValue(game());
    api.fetchPracticeGame.mockResolvedValue(game());
    renderPage("/play?kind=repertoire&move=m1");
    expect(await screen.findByText(/From the repertoire line you chose/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    await waitFor(() => expect(api.startPractice).toHaveBeenCalledWith(
      { kind: "repertoire", level: 1300, timeControl: "900+10", blunderCheck: false, repertoireMoveId: "m1" }));
  });

  it("asks the blunder check on the opponent's side of the board and shows the answer", async () => {
    api.fetchPracticeOverview.mockResolvedValue(overview({ current: game({ blunderCheck: true, question: true }) }));
    api.fetchPracticeGame.mockResolvedValue(game({ blunderCheck: true, question: true }));
    api.answerThreat.mockResolvedValue({ correct: false, expectedUci: "h5f7", expectedSan: "Qxf7#", game: game({ blunderCheck: true }) });
    renderPage();
    expect(await screen.findByText("Blunder check: what does your opponent threaten?")).toBeInTheDocument();
    expect(screen.getByTestId("board-fen")).toHaveTextContent("RNBQKBNR b KQkq - 0 1");
    fireEvent.click(screen.getByRole("button", { name: "No direct threat" }));
    await waitFor(() => expect(api.answerThreat).toHaveBeenCalledWith("p1", null));
    expect(await screen.findByText("The threat was Qxf7#.")).toBeInTheDocument();
  });

  it("ends with links to review the stored game and lists recent games", async () => {
    const done = game({ status: "finished", turn: null, result: "loss", endReason: "time", gameId: "g9", analysisStatus: "done",
      blunderCheck: true, score: { asked: 3, correct: 2 } });
    api.fetchPracticeGame.mockResolvedValue(done);
    api.fetchPracticeOverview.mockResolvedValue(overview({
      recent: [{ id: "p1", gameId: "g9", result: "loss", endReason: "time", level: 1300, opponent: "Stockfish 17.1 at 1300", startKind: "start",
        timeControl: "15+10", score: { asked: 3, correct: 2 }, analysisStatus: "done", finishedAt: now }],
    }));
    renderPage("/play?game=p1");
    expect(await screen.findByText("You lost on time")).toBeInTheDocument();
    expect(screen.getByText("Blunder check: 2 of 3 threats named.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Review it yourself →" })).toHaveAttribute("href", "/games/g9?self=1");
    expect(screen.getByRole("link", { name: "See the analysis" })).toHaveAttribute("href", "/games/g9");
    expect(await screen.findByText(/threats 2\/3/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "New game" }));
    expect(await screen.findByRole("heading", { name: "New game" })).toBeInTheDocument();
  });
});
