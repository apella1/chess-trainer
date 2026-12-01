import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import ActivityPill from "@/components/ActivityPill";
import * as reviewsApi from "@/api/reviews";
import * as syncApi from "@/api/sync";
import { setActiveSyncId } from "@/lib/activeSync";
import { reviewRequest } from "@/test/reviewRequests";

vi.mock("@/api/reviews", () => ({ fetchReviewRequests: vi.fn() }));
vi.mock("@/api/sync", () => ({ fetchSyncProgress: vi.fn() }));
// Engine jobs no longer reach the header (ADR 0020): fail loudly if the pill asks for them.
vi.mock("@/api/jobs", () => ({ fetchJobSummary: vi.fn(() => { throw new Error("the pill must not poll jobs"); }) }));

const reviews = vi.mocked(reviewsApi);
const sync = vi.mocked(syncApi);

function renderPill() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter><ActivityPill /></MemoryRouter>
    </QueryClientProvider>,
  );
}

const pill = () => screen.getByRole("link", { name: /^Background activity/ });

describe("ActivityPill", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    sessionStorage.clear();
    reviews.fetchReviewRequests.mockResolvedValue([]);
  });

  it("says idle when the player has nothing running", async () => {
    renderPill();
    expect(await screen.findByText("Idle")).toBeInTheDocument();
    expect(pill()).toHaveAttribute("href", "/status");
  });

  // 2.4: analysis counts and the failed badge left the header; only the player's own requests show.
  it("shows the player's review requests and nothing about engine jobs", async () => {
    reviews.fetchReviewRequests.mockResolvedValue([
      reviewRequest({ id: "a", status: "WRITING" }),
      reviewRequest({ id: "b", status: "QUEUED" }),
      reviewRequest({ id: "c", status: "READY" }),
    ]);
    renderPill();
    expect(await screen.findByText("Writing 1 of 2 reviews")).toBeInTheDocument();
    expect(screen.queryByText(/Analyzing|failed/)).not.toBeInTheDocument();
  });

  it("names a single queued review", async () => {
    reviews.fetchReviewRequests.mockResolvedValue([reviewRequest()]);
    renderPill();
    expect(await screen.findByText("Review queued")).toBeInTheDocument();
  });

  it("follows a running sync", async () => {
    sync.fetchSyncProgress.mockResolvedValueOnce({
      id: "s1", username: "alice", status: "running", archivesTotal: 12, archivesProcessed: 3,
      gamesFound: 0, newGames: 0, error: null, lichessNewGames: 0, lichessError: null,
    });
    setActiveSyncId("s1");
    renderPill();
    expect(await screen.findByText("Syncing 3/12")).toBeInTheDocument();
    expect(sync.fetchSyncProgress).toHaveBeenCalledWith("s1");
  });

  it("drops a finished sync", async () => {
    sync.fetchSyncProgress.mockResolvedValue({
      id: "s1", username: "alice", status: "done", archivesTotal: 12, archivesProcessed: 12,
      gamesFound: 40, newGames: 5, error: null, lichessNewGames: 0, lichessError: null,
    });
    setActiveSyncId("s1");
    renderPill();
    await waitFor(() => expect(sessionStorage.getItem("chess-trainer-active-sync")).toBeNull());
    expect(await screen.findByText("Idle")).toBeInTheDocument();
  });
});
