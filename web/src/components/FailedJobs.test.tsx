import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import FailedJobs from "@/components/FailedJobs";
import * as jobsApi from "@/api/jobs";

vi.mock("@/api/jobs", () => ({ fetchFailedJobs: vi.fn(), retryJob: vi.fn() }));
const api = vi.mocked(jobsApi);

const page = (content: Awaited<ReturnType<typeof jobsApi.fetchFailedJobs>>["content"]) => ({
  content, page: 0, size: 10, totalElements: content.length, totalPages: content.length ? 1 : 0,
});

function renderList() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><MemoryRouter><FailedJobs /></MemoryRouter></QueryClientProvider>);
}

describe("FailedJobs", () => {
  beforeEach(() => vi.resetAllMocks());

  it("lists failed jobs with their last error and retries one", async () => {
    api.fetchFailedJobs.mockResolvedValueOnce(page([{
      id: "j1", kind: "analyze_game", gameId: "g1", attempts: 3, maxAttempts: 3,
      lastError: "engine crashed", createdAt: "2026-11-30T10:00:00Z", finishedAt: "2026-11-30T10:05:00Z",
    }])).mockResolvedValue(page([]));
    api.retryJob.mockResolvedValue({ id: "j1", status: "pending" });
    renderList();

    expect(await screen.findByText("engine crashed")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open game" })).toHaveAttribute("href", "/games/g1");

    fireEvent.click(screen.getByRole("button", { name: "Retry analysis job" }));
    await waitFor(() => expect(api.retryJob).toHaveBeenCalledWith("j1", expect.anything()));
    expect(await screen.findByText(/No failed jobs/)).toBeInTheDocument();
  });

  it("filters by kind", async () => {
    api.fetchFailedJobs.mockResolvedValue(page([]));
    renderList();
    await screen.findByText(/No failed jobs/);
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "review_game" } });
    await waitFor(() => expect(api.fetchFailedJobs).toHaveBeenLastCalledWith(0, 10, "review_game"));
  });
});
