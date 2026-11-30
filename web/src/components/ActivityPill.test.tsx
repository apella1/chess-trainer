import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import ActivityPill from "@/components/ActivityPill";
import * as jobsApi from "@/api/jobs";
import * as syncApi from "@/api/sync";
import { setActiveSyncId } from "@/lib/activeSync";
import type { JobSummary } from "@/types/jobs";

vi.mock("@/api/jobs", () => ({ fetchJobSummary: vi.fn() }));
vi.mock("@/api/sync", () => ({ fetchSyncProgress: vi.fn() }));

const jobs = vi.mocked(jobsApi);
const sync = vi.mocked(syncApi);

function summary(byKind: JobSummary["byKind"], failed = 0): { total: JobSummary } {
  let pending = 0;
  let running = 0;
  for (const s of Object.values(byKind)) {
    pending += s.pending ?? 0;
    running += s.running ?? 0;
  }
  return { total: { pending, running, done: 0, failed, byKind } };
}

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
  });

  it("says idle when nothing is queued", async () => {
    jobs.fetchJobSummary.mockResolvedValue(summary({}));
    renderPill();
    expect(await screen.findByText("Idle")).toBeInTheDocument();
    expect(pill()).toHaveAttribute("href", "/status");
  });

  it("counts analysis and puzzle jobs left, and reviews being written", async () => {
    jobs.fetchJobSummary.mockResolvedValue(summary({
      analyze_game: { pending: 4, running: 1, done: 10 },
      generate_puzzles: { pending: 2 },
      review_game: { running: 1 },
    }));
    renderPill();
    expect(await screen.findByText("Analyzing 7 · Writing review")).toBeInTheDocument();
  });

  it("shows failed jobs and links to them", async () => {
    jobs.fetchJobSummary.mockResolvedValue(summary({}, 5));
    renderPill();
    expect(await screen.findByText("5 failed")).toBeInTheDocument();
    expect(pill()).toHaveAttribute("href", "/status#failed-jobs");
    expect(pill()).toHaveAccessibleName("Background activity: Idle, 5 failed");
  });

  it("follows a running sync, then clears it when the sync ends", async () => {
    jobs.fetchJobSummary.mockResolvedValue(summary({}));
    sync.fetchSyncProgress.mockResolvedValueOnce({
      id: "s1", username: "alice", status: "running", archivesTotal: 12, archivesProcessed: 3,
      gamesFound: 0, newGames: 0, error: null,
    });
    setActiveSyncId("s1");
    renderPill();
    expect(await screen.findByText("Syncing 3/12")).toBeInTheDocument();
    expect(sync.fetchSyncProgress).toHaveBeenCalledWith("s1");
  });

  it("drops a finished sync", async () => {
    jobs.fetchJobSummary.mockResolvedValue(summary({}));
    sync.fetchSyncProgress.mockResolvedValue({
      id: "s1", username: "alice", status: "done", archivesTotal: 12, archivesProcessed: 12,
      gamesFound: 40, newGames: 5, error: null,
    });
    setActiveSyncId("s1");
    renderPill();
    await waitFor(() => expect(sessionStorage.getItem("chess-trainer-active-sync")).toBeNull());
    expect(await screen.findByText("Idle")).toBeInTheDocument();
  });
});
