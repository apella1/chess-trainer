import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import PlayersPage from "@/pages/PlayersPage";
import * as authApi from "@/api/auth";
import * as syncApi from "@/api/sync";
import * as playersApi from "@/api/players";
import type { Me } from "@/types/auth";

vi.mock("@/api/auth", () => ({ fetchMe: vi.fn() }));
vi.mock("@/api/sync", () => ({ startSync: vi.fn(), fetchSyncProgress: vi.fn() }));
vi.mock("@/api/players", () => ({ unfollowPlayer: vi.fn(), linkPlayerLichess: vi.fn(), unlinkPlayerLichess: vi.fn() }));
const auth = vi.mocked(authApi);
const sync = vi.mocked(syncApi);
const players = vi.mocked(playersApi);

const alice = { username: "alice", displayName: "Alice", relation: "self" as const, gameCount: 10, lichessUsername: null };
const bob = { username: "bob", displayName: "Bob", relation: "following" as const, gameCount: 4, lichessUsername: null };

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

function renderPage(me: Me) {
  auth.fetchMe.mockResolvedValue(me);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/players"]}>
        <Routes>
          <Route path="/players" element={<PlayersPage />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("PlayersPage", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
  });

  it("explains what to do when you follow nobody", async () => {
    renderPage({ onboarded: true, email: "a@b.c", displayName: "Alice", players: [alice] });
    expect(await screen.findByText("You are not following anyone yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "their weaknesses" })).toHaveAttribute("href", "/weaknesses");
  });

  it("follows a player by importing their games", async () => {
    sync.startSync.mockResolvedValue({ syncId: "s1", username: "carol", status: "running" });
    sync.fetchSyncProgress.mockResolvedValue({
      id: "s1", username: "carol", status: "running", archivesTotal: 2, archivesProcessed: 1, gamesFound: 5, newGames: 5, error: null, lichessNewGames: 0, lichessError: null,
    });
    renderPage({ onboarded: true, email: "a@b.c", displayName: "Alice", players: [alice] });
    const follow = await screen.findByRole("button", { name: "Follow & import" });
    expect(follow).toBeDisabled();
    fireEvent.change(screen.getByLabelText("chess.com username to follow"), { target: { value: "carol" } });
    fireEvent.click(follow);
    await waitFor(() => expect(sync.startSync).toHaveBeenCalledWith("carol", expect.anything()));
    expect(sessionStorage.getItem("chess-trainer-active-sync")).toBe("s1");
  });

  it("scouts a followed player: selects them and opens their weaknesses", async () => {
    renderPage({ onboarded: true, email: "a@b.c", displayName: "Alice", players: [alice, bob] });
    fireEvent.click(await screen.findByRole("button", { name: /Scout/ }));
    expect(await screen.findByTestId("where")).toHaveTextContent("/weaknesses");
    expect(localStorage.getItem("tempo-username")).toBe("bob");
  });

  it("unfollows after confirmation; your own player cannot be unfollowed", async () => {
    players.unfollowPlayer.mockResolvedValue(undefined);
    renderPage({ onboarded: true, email: "a@b.c", displayName: "Alice", players: [alice, bob] });
    expect(await screen.findByRole("button", { name: "Unfollow bob" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Unfollow alice" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Unfollow bob" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Stop following bob?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Stop following" }));
    await waitFor(() => expect(players.unfollowPlayer).toHaveBeenCalledWith("bob", expect.anything()));
  });

  // S7, item 1.3: an app modal, not the browser's confirm box.
  it("asks in an app dialog, and Cancel keeps the player", async () => {
    const confirmSpy = vi.spyOn(window, "confirm");
    renderPage({ onboarded: true, email: "a@b.c", displayName: "Alice", players: [alice, bob] });
    fireEvent.click(await screen.findByRole("button", { name: "Unfollow bob" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Stop following bob?" });
    expect(dialog).toHaveTextContent("Their games and analysis stay");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(players.unfollowPlayer).not.toHaveBeenCalled();
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it("links a followed player's Lichess account; your own player is managed in Settings", async () => {
    players.linkPlayerLichess.mockResolvedValue({ ...bob, lichessUsername: "bobby" });
    renderPage({ onboarded: true, email: "a@b.c", displayName: "Alice", players: [alice, bob] });
    fireEvent.click(await screen.findByRole("button", { name: "+ Add their Lichess account" }));
    expect(screen.queryAllByRole("button", { name: /Add their Lichess account/ })).toHaveLength(0); // the form is open
    const form = screen.getByRole("form", { name: "Link a Lichess account to bob" });
    fireEvent.change(within(form).getByLabelText("Their Lichess username"), { target: { value: "bobby" } });
    auth.fetchMe.mockResolvedValue({ onboarded: true, email: "a@b.c", displayName: "Alice", players: [alice, { ...bob, lichessUsername: "bobby" }] });
    fireEvent.click(within(form).getByRole("button", { name: "Link" }));
    await waitFor(() => expect(players.linkPlayerLichess).toHaveBeenCalledWith("bob", "bobby"));
    expect(await screen.findByText("lichess.org/@/bobby")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sync bob from chess.com and Lichess" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sync alice from chess.com" })).toBeInTheDocument();
  });

  it("unlinks a followed player's Lichess account and shows why a link was refused", async () => {
    players.unlinkPlayerLichess.mockRejectedValue(new Error("Could not unlink the Lichess account: 409"));
    renderPage({ onboarded: true, email: "a@b.c", displayName: "Alice", players: [alice, { ...bob, lichessUsername: "bobby" }] });
    fireEvent.click(await screen.findByRole("button", { name: "Unlink" }));
    await waitFor(() => expect(players.unlinkPlayerLichess).toHaveBeenCalledWith("bob"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not unlink the Lichess account: 409");
  });

  it("counts Lichess games in a finished sync", async () => {
    sync.startSync.mockResolvedValue({ syncId: "s2", username: "bob", status: "running" });
    sync.fetchSyncProgress.mockResolvedValue({
      id: "s2", username: "bob", status: "done", archivesTotal: 1, archivesProcessed: 1, gamesFound: 7, newGames: 7, error: null, lichessNewGames: 3, lichessError: null,
    });
    renderPage({ onboarded: true, email: "a@b.c", displayName: "Alice", players: [alice, { ...bob, lichessUsername: "bobby" }] });
    fireEvent.click(await screen.findByRole("button", { name: "Sync bob from chess.com and Lichess" }));
    expect(await screen.findByText("Synced: 7 new games (3 from Lichess), analysis queued")).toBeInTheDocument();
  });
});
