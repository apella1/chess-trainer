import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import AppShell from "@/components/AppShell";
import * as sessionsApi from "@/api/sessions";
import * as jobsApi from "@/api/jobs";
import { saveUsername } from "@/hooks/useUsername";
import { NAV_ITEMS } from "@/lib/navigation";
import type { DailyQueueResponse } from "@/types/sessions";

vi.mock("@/api/sessions", () => ({ fetchTodayQueue: vi.fn() }));
vi.mock("@/api/jobs", () => ({ fetchJobSummary: vi.fn() }));
vi.mock("@/api/sync", () => ({ fetchSyncProgress: vi.fn() }));

const sessions = vi.mocked(sessionsApi);
const jobs = vi.mocked(jobsApi);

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
    saveUsername("alice");
    jobs.fetchJobSummary.mockResolvedValue({ total: { pending: 0, running: 0, done: 0, failed: 0, byKind: {} } });
    sessions.fetchTodayQueue.mockResolvedValue({ dueReviews: 3 } as DailyQueueResponse);
  });

  it("links every section from the sidebar and highlights the active route", () => {
    renderShell("/train");
    const nav = within(sidebar());
    for (const item of NAV_ITEMS) {
      expect(nav.getByRole("link", { name: new RegExp(`^${item.label}`) })).toHaveAttribute("href", item.to);
    }
    expect(nav.getByRole("link", { name: "Train" })).toHaveAttribute("aria-current", "page");
    expect(nav.getByRole("link", { name: "Games" })).not.toHaveAttribute("aria-current");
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
});
