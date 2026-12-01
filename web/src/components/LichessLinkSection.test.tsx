import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import LichessLinkSection from "@/components/LichessLinkSection";
import type { Player } from "@/types/players";

vi.mock("@/api/players", () => ({
  linkLichess: vi.fn(async (username: string) => ({ ...SELF, lichessUsername: username.toLowerCase() })),
  unlinkLichess: vi.fn(async () => ({ ...SELF, lichessUsername: null })),
}));
import { linkLichess, unlinkLichess } from "@/api/players";

const SELF: Player = { username: "me", displayName: "Me", relation: "self", gameCount: 3, lichessUsername: null };

function renderWith(self: Player) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter><LichessLinkSection self={self} /></MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("LichessLinkSection", () => {
  beforeEach(() => vi.clearAllMocks());

  it("links a Lichess username", async () => {
    renderWith(SELF);
    const button = screen.getByRole("button", { name: "Link" });
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Lichess username"), { target: { value: " MyLichess " } });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    await waitFor(() => expect(linkLichess).toHaveBeenCalled());
    expect(vi.mocked(linkLichess).mock.calls[0][0]).toBe("MyLichess");
  });

  it("shows a linked account with a bridge to syncing, and unlinks", async () => {
    renderWith({ ...SELF, lichessUsername: "mylichess" });
    expect(screen.getByText("lichess.org/@/mylichess")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Sync on the Games page/ })).toHaveAttribute("href", "/games");
    expect(screen.getByText(/keeps the Lichess games already imported/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Unlink" }));
    await waitFor(() => expect(unlinkLichess).toHaveBeenCalled());
  });
});
