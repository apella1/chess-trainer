import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import GameDetailPage from "@/pages/GameDetailPage";
import * as gamesApi from "@/api/games";
import type { GameDetail } from "@/types/games";

vi.mock("@/api/games", () => ({ fetchGame: vi.fn() }));
vi.mock("react-chessboard", () => ({ Chessboard: () => <div data-testid="board" /> }));
vi.mock("@/components/ReviewPanel", () => ({ default: () => null }));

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
