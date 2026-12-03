import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import ReviewBell from "@/components/ReviewBell";
import * as reviewsApi from "@/api/reviews";
import * as diagnosisApi from "@/api/diagnosis";
import { reviewRequest } from "@/test/reviewRequests";

vi.mock("@/api/reviews", () => ({ fetchReviewRequests: vi.fn(), markReviewRequestSeen: vi.fn() }));
vi.mock("@/api/diagnosis", () => ({ fetchWeeklyReports: vi.fn(), markWeeklyReportSeen: vi.fn() }));
const api = vi.mocked(reviewsApi);
const reportsApi = vi.mocked(diagnosisApi);

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

function renderBell() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/sessions"]}>
        <ReviewBell />
        <Routes><Route path="*" element={<Where />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("ReviewBell (ADR 0020)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.markReviewRequestSeen.mockResolvedValue(undefined);
    reportsApi.fetchWeeklyReports.mockResolvedValue([]);
  });

  it("counts a new weekly report and links to it (ADR 0033)", async () => {
    api.fetchReviewRequests.mockResolvedValue([]);
    reportsApi.fetchWeeklyReports.mockResolvedValue([
      { id: "w1", kind: "weekly", periodStart: "2026-11-16T00:00:00Z", periodEnd: "2026-11-23T00:00:00Z", createdAt: "2026-11-25T00:00:00Z", seen: false, games: 4, topCost: "hanging_piece" },
      { id: "w0", kind: "weekly", periodStart: "2026-11-09T00:00:00Z", periodEnd: "2026-11-16T00:00:00Z", createdAt: "2026-11-18T00:00:00Z", seen: true, games: 2, topCost: null },
    ]);
    renderBell();
    fireEvent.click(await screen.findByRole("button", { name: "Notifications: 1 new" }));
    fireEvent.click(screen.getByRole("link", { name: /Your report is ready/ }));
    expect(screen.getByTestId("where")).toHaveTextContent("/reports");
  });

  it("counts finished reviews and lists them with the ones still running", async () => {
    api.fetchReviewRequests.mockResolvedValue([
      reviewRequest({ id: "r", gameId: "g-r", status: "READY", opponent: "carol" }),
      reviewRequest({ id: "f", gameId: "g-f", status: "FAILED", opponent: "dan" }),
      reviewRequest({ id: "q", gameId: "g-q", status: "QUEUED", opponent: "erin", estimateSeconds: 130, queuePosition: 1 }),
    ]);
    renderBell();
    const bell = await screen.findByRole("button", { name: "Notifications: 2 new" });
    fireEvent.click(bell);
    expect(screen.getByRole("link", { name: /Review ready.*vs carol/ })).toHaveAttribute("href", "/games/g-r");
    expect(screen.getByRole("link", { name: /could not be written.*vs dan/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Queued: about 2 minutes, 1 ahead of you.*vs erin/ })).toBeInTheDocument();
  });

  it("opening a finished review goes to the game and marks it seen", async () => {
    api.fetchReviewRequests.mockResolvedValue([reviewRequest({ id: "r", gameId: "g-r", status: "READY" })]);
    renderBell();
    fireEvent.click(await screen.findByRole("button", { name: /1 new/ }));
    fireEvent.click(screen.getByRole("link", { name: /Review ready/ }));
    expect(screen.getByTestId("where")).toHaveTextContent("/games/g-r");
    await waitFor(() => expect(api.markReviewRequestSeen).toHaveBeenCalledWith("r", expect.anything()));
  });

  it("dismisses a notification without leaving the page", async () => {
    api.fetchReviewRequests.mockResolvedValue([reviewRequest({ id: "r", status: "READY" })]);
    renderBell();
    fireEvent.click(await screen.findByRole("button", { name: /1 new/ }));
    const item = screen.getByRole("listitem");
    fireEvent.click(within(item).getByRole("button", { name: /^Dismiss/ }));
    await waitFor(() => expect(api.markReviewRequestSeen).toHaveBeenCalledWith("r", expect.anything()));
    expect(screen.getByTestId("where")).toHaveTextContent("/sessions");
  });

  it("explains how to get a review when there is nothing", async () => {
    api.fetchReviewRequests.mockResolvedValue([]);
    renderBell();
    fireEvent.click(await screen.findByRole("button", { name: "Notifications" }));
    expect(screen.getByText(/Ask for a review from any analyzed game/)).toBeInTheDocument();
  });

  it("Escape closes the menu and returns focus to the bell", async () => {
    api.fetchReviewRequests.mockResolvedValue([]);
    renderBell();
    const bell = await screen.findByRole("button", { name: "Notifications" });
    fireEvent.click(bell);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(bell).toHaveAttribute("aria-expanded", "false");
    expect(bell).toHaveFocus();
  });
});
