import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import AppShell from "@/components/AppShell";
import * as sessionsApi from "@/api/sessions";
import * as reviewsApi from "@/api/reviews";
import * as authApi from "@/api/auth";
import { NAV_ITEMS } from "@/lib/navigation";
import type { DailyQueueResponse } from "@/types/sessions";

vi.mock("@/api/sessions", () => ({ fetchTodayQueue: vi.fn() }));
vi.mock("@/api/reviews", () => ({ fetchReviewRequests: vi.fn(), markReviewRequestSeen: vi.fn() }));
vi.mock("@/api/sync", () => ({ fetchSyncProgress: vi.fn() }));
vi.mock("@/api/auth", () => ({ fetchMe: vi.fn(), logout: vi.fn() }));

const auth = vi.mocked(authApi);

const sessions = vi.mocked(sessionsApi);
const reviews = vi.mocked(reviewsApi);

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

function renderShell(path = "/games") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route element={<AppShell />}>
            <Route path="*" element={<Where />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const sidebar = () => screen.getByRole("complementary", { name: "Main" });

describe("AppShell", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
    auth.fetchMe.mockResolvedValue({
      onboarded: true,
      email: "alice@example.com",
      displayName: "Alice",
      players: [
        { username: "alice", displayName: "Alice", relation: "self", gameCount: 10, lichessUsername: null },
        { username: "bob", displayName: "Bob", relation: "following", gameCount: 4, lichessUsername: null },
      ],
    });
    reviews.fetchReviewRequests.mockResolvedValue([]);
    sessions.fetchTodayQueue.mockResolvedValue({ dueReviews: 3 } as DailyQueueResponse);
  });

  it("links every section from the sidebar and highlights the active route", () => {
    renderShell("/train");
    const nav = within(sidebar());
    for (const item of NAV_ITEMS) {
      // The label, or the label with the due-review count ("Sessions, 3 reviews due").
      expect(nav.getByRole("link", { name: new RegExp(`^${item.label}(,|$)`) })).toHaveAttribute("href", item.to);
    }
    expect(nav.getByRole("link", { name: "Train" })).toHaveAttribute("aria-current", "page");
    expect(nav.getByRole("link", { name: "Training" })).not.toHaveAttribute("aria-current");
    expect(nav.getByRole("link", { name: "Games" })).not.toHaveAttribute("aria-current");
  });

  it("links each page to its guide topic, but not the guide itself", () => {
    renderShell("/train");
    expect(screen.getByRole("link", { name: "Help: how this page works" })).toHaveAttribute("href", "/guide/train");
  });

  it("shows the number of due reviews on Sessions", async () => {
    renderShell();
    expect(await within(sidebar()).findByRole("link", { name: "Sessions, 3 reviews due" })).toBeInTheDocument();
    expect(sessions.fetchTodayQueue).toHaveBeenCalledWith("alice");
  });

  it("collapses the sidebar to icons and remembers it", () => {
    renderShell();
    fireEvent.click(screen.getByRole("button", { name: "Collapse sidebar" }));
    expect(within(sidebar()).queryByText("Weaknesses")).not.toBeInTheDocument();
    expect(within(sidebar()).getByRole("link", { name: "Weaknesses" })).toBeInTheDocument(); // still labelled
    expect(localStorage.getItem("chess-trainer-sidebar-collapsed")).toBe("true");
  });

  it("opens the mobile drawer and closes it after navigating", async () => {
    renderShell();
    const drawer = document.querySelector<HTMLDialogElement>('dialog[aria-label="Menu"]')!;
    expect(drawer).not.toHaveAttribute("open");

    fireEvent.click(screen.getByRole("button", { name: "Open menu" }));
    expect(drawer).toHaveAttribute("open");

    fireEvent.click(within(drawer).getByRole("link", { name: /^Weaknesses/ }));
    expect(screen.getByTestId("where")).toHaveTextContent("/weaknesses");
    await waitFor(() => expect(drawer).not.toHaveAttribute("open"));
  });

  it("jumps to a section with g then a key, but not while typing", () => {
    renderShell("/games");
    fireEvent.keyDown(window, { key: "g" });
    fireEvent.keyDown(window, { key: "w" });
    expect(screen.getByTestId("where")).toHaveTextContent("/weaknesses");

    const input = document.createElement("input");
    document.body.appendChild(input);
    fireEvent.keyDown(input, { key: "g" });
    fireEvent.keyDown(input, { key: "t" });
    expect(screen.getByTestId("where")).toHaveTextContent("/weaknesses");
    input.remove();
  });

  it("lists the shortcuts on ?", () => {
    renderShell();
    fireEvent.keyDown(window, { key: "?" });
    const help = screen.getByRole("dialog", { name: "Keyboard shortcuts" });
    expect(help).toHaveAttribute("open");
    expect(within(help).getByText("Settings")).toBeInTheDocument();
  });

  it("switches between your own player and players you follow", async () => {
    renderShell();
    const switcher = await screen.findByRole("button", { name: "Viewing Alice. Switch player" });
    fireEvent.click(switcher);
    expect(screen.getByRole("link", { name: "Follow a player" })).toHaveAttribute("href", "/players");
    fireEvent.click(screen.getByRole("button", { name: /^Bob/ }));
    expect(await screen.findByRole("button", { name: "Viewing Bob. Switch player" })).toBeInTheDocument();
    await waitFor(() => expect(sessions.fetchTodayQueue).toHaveBeenCalledWith("bob"));
  });

  it("signs out from the sidebar", async () => {
    auth.logout.mockResolvedValue(undefined);
    renderShell();
    fireEvent.click(within(sidebar()).getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(auth.logout).toHaveBeenCalled());
    // The element exists from the start: wait for the navigation, not for the element.
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/login"));
  });

  // S7, item 1.1: the logo opened the public landing page, which looked like a sign-out.
  it("the logo stays inside the app", () => {
    renderShell("/train");
    for (const logo of screen.getAllByRole("link", { name: /Chess Trainer/ })) {
      expect(logo).toHaveAttribute("href", "/plan");
    }
  });

  it("lists the move keys in the shortcut help", () => {
    renderShell();
    fireEvent.keyDown(window, { key: "?" });
    const help = screen.getByRole("dialog", { name: "Keyboard shortcuts" });
    expect(help).toHaveTextContent("Previous move (game views)");
    expect(help).toHaveTextContent("Last move (game views)");
  });

  it("starts with a skip link that moves focus to the page, and titles the page (ADR 0042)", () => {
    const { container } = renderShell("/games");
    const skip = screen.getByRole("link", { name: "Skip to main content" });
    expect(container.querySelector("a, button")).toBe(skip);
    fireEvent.click(skip);
    expect(document.activeElement).toBe(screen.getByRole("main"));
    expect(document.title).toBe("Games · Chess Trainer");
  });

  it("keeps Guide, Status and Settings pinned below the sections, which scroll", () => {
    renderShell("/games");
    const pinned = within(within(sidebar()).getByRole("navigation", { name: "Help and settings" }));
    expect(pinned.getAllByRole("link").map((l) => l.textContent)).toEqual(["Guide", "Status", "Settings"]);
    expect(within(sidebar()).getByRole("navigation", { name: "Sections" })).toHaveClass("overflow-y-auto");
  });

  it("labels the page's guide link with words at every width", () => {
    renderShell("/games");
    const link = screen.getByRole("link", { name: "Help: how this page works" });
    expect(link).toHaveTextContent("Help");
    expect(link).toHaveTextContent("How this page works");
  });
});

