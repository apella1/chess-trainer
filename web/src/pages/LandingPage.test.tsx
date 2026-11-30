import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import PublicLayout from "@/components/PublicLayout";
import LandingPage from "@/pages/LandingPage";
import LicensesPage from "@/pages/LicensesPage";
import { STORAGE_KEYS } from "@/lib/brand";
import { DEMO_PUZZLE } from "@/lib/landingSamples";

// The real board needs browser layout. This stand-in exposes the board's handlers as buttons.
vi.mock("react-chessboard", () => ({
  Chessboard: ({ options }: {
    options: {
      id: string;
      onPieceDrop?: (a: { sourceSquare: string; targetSquare: string | null }) => boolean;
      onSquareClick?: (a: { square: string; piece: null }) => void;
    };
  }) => (
    <div data-testid={`board-${options.id}`}>
      {options.onPieceDrop && (
        <>
          <button onClick={() => options.onPieceDrop!({ sourceSquare: "b5", targetSquare: "c3" })}>drop b5c3</button>
          <button onClick={() => options.onPieceDrop!({ sourceSquare: "b5", targetSquare: "c7" })}>drop b5c7</button>
        </>
      )}
      {options.onSquareClick &&
        ["b5", "c7"].map((sq) => (
          <button key={sq} onClick={() => options.onSquareClick!({ square: sq, piece: null })}>click {sq}</button>
        ))}
    </div>
  ),
}));

// Recharts' ResponsiveContainer needs ResizeObserver, which jsdom lacks.
class NoopResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

let fetchSpy: ReturnType<typeof vi.fn>;

beforeEach(() => {
  localStorage.clear();
  fetchSpy = vi.fn();
  vi.stubGlobal("fetch", fetchSpy);
  vi.stubGlobal("ResizeObserver", NoopResizeObserver);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/" element={<PublicLayout><LandingPage /></PublicLayout>} />
        <Route path="/licenses" element={<PublicLayout><LicensesPage /></PublicLayout>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("LandingPage (public, AGENTS rule 15)", () => {
  it("renders every section and makes no requests", () => {
    renderAt("/");

    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
    const ctas = screen.getAllByRole("link", { name: /analyze my games/i });
    expect(ctas.length).toBeGreaterThan(0);
    for (const cta of ctas) expect(cta).toHaveAttribute("href", "/register");
    expect(screen.getByText("Mistakes at your level")).toBeInTheDocument();
    expect(screen.getByText("Local AI reviews")).toBeInTheDocument();
    expect(screen.getByText("Game replay")).toBeInTheDocument();
    expect(screen.getByText("Win-probability chart")).toBeInTheDocument();
    expect(screen.getByText("AI review")).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("credits Stockfish and python-chess under the GPL in the footer", () => {
    renderAt("/");
    const notice = screen.getByTestId("gpl-notice");
    expect(within(notice).getByRole("link", { name: "Stockfish" })).toBeInTheDocument();
    expect(within(notice).getByRole("link", { name: "python-chess" })).toBeInTheDocument();
    expect(notice).toHaveTextContent(/GNU GPL v3\.0/);
    expect(screen.getByRole("link", { name: /GNU GPL v3\.0 or later/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Source code" })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /privacy/i }).length).toBeGreaterThan(0);
  });

  it("offers sign-in when the browser has no session hint, and the app when it has one", () => {
    const { unmount } = renderAt("/");
    expect(screen.getByRole("link", { name: "Get started" })).toHaveAttribute("href", "/register");
    expect(screen.queryByRole("link", { name: "Open the app" })).not.toBeInTheDocument();
    unmount();

    localStorage.setItem(STORAGE_KEYS.signedInHint, "1");
    renderAt("/");
    expect(screen.getByRole("link", { name: "Open the app" })).toHaveAttribute("href", "/sessions");
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("DemoPuzzle", () => {
  it("rejects a wrong move, keeps the position, and accepts the solution", () => {
    renderAt("/");
    const board = screen.getByTestId("board-landing-demo");

    fireEvent.click(within(board).getByText("drop b5c3"));
    expect(screen.getByText(/Nc3 isn't it/)).toBeInTheDocument();

    fireEvent.click(within(board).getByText("drop b5c7"));
    expect(screen.getByText(`${DEMO_PUZZLE.solutionSan} — correct!`)).toBeInTheDocument();
    expect(screen.getByText(new RegExp(DEMO_PUZZLE.lineSan.replace(/[.+]/g, "\\$&")))).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("solves by clicking the piece and then its target square", () => {
    renderAt("/");
    const board = screen.getByTestId("board-landing-demo");
    fireEvent.click(within(board).getByText("click b5"));
    fireEvent.click(within(board).getByText("click c7"));
    expect(screen.getByText(`${DEMO_PUZZLE.solutionSan} — correct!`)).toBeInTheDocument();
  });

  it("the replay starts at the sample game's blunder and steps through moves", () => {
    renderAt("/");
    const label = screen.getByTestId("replay-move");
    expect(label).toHaveTextContent("15… Nxe4");
    expect(label).toHaveTextContent("blunder");
    fireEvent.click(screen.getByRole("button", { name: "Next move" }));
    expect(label).toHaveTextContent("16. Nxe4");
  });

  // S7, item A8: arrow keys work inside the replay only, so ↑/↓ still scroll the landing page.
  it("the replay takes arrow keys only when it has focus", () => {
    renderAt("/");
    const label = screen.getByTestId("replay-move");
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(label).toHaveTextContent("15… Nxe4");
    const replay = screen.getByRole("group", { name: /Sample game replay/ });
    fireEvent.keyDown(replay, { key: "ArrowRight" });
    expect(label).toHaveTextContent("16. Nxe4");
    fireEvent.keyDown(replay, { key: "ArrowUp" });
    expect(label).toHaveTextContent("Start");
  });
});

describe("LicensesPage", () => {
  it("lists the GPL components and the privacy disclosure without requests", () => {
    renderAt("/licenses");
    expect(screen.getByRole("heading", { name: "Licenses and privacy" })).toBeInTheDocument();
    const page = within(screen.getByRole("main"));
    expect(page.getByRole("link", { name: "Stockfish 17" })).toBeInTheDocument();
    expect(page.getByRole("link", { name: "python-chess" })).toBeInTheDocument();
    expect(screen.getAllByText("GPL-3.0-or-later").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole("heading", { name: "Privacy" })).toBeInTheDocument();
    expect(screen.getByText(/BCrypt/)).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
