import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import WelcomePage from "@/pages/WelcomePage";
import OnboardingGate from "@/components/OnboardingGate";
import * as onboardingApi from "@/api/onboarding";
import * as reviewsApi from "@/api/reviews";
import * as syncApi from "@/api/sync";
import { ME_QUERY_KEY } from "@/hooks/usePlayer";
import { onboarding } from "@/test/onboarding";
import { reviewRequest } from "@/test/reviewRequests";
import type { Me } from "@/types/auth";

vi.mock("@/api/onboarding", () => ({ fetchOnboarding: vi.fn(), completeOnboarding: vi.fn() }));
vi.mock("@/api/reviews", () => ({
  fetchReviewRequests: vi.fn(),
  markReviewRequestSeen: vi.fn(),
  requestReview: vi.fn(),
  regenerateReview: vi.fn(),
}));
vi.mock("@/api/sync", () => ({ startSync: vi.fn(), fetchSyncProgress: vi.fn() }));
vi.mock("@/api/auth", () => ({ fetchMe: vi.fn() }));
const api = vi.mocked(onboardingApi);
const reviews = vi.mocked(reviewsApi);
const sync = vi.mocked(syncApi);

const READY_GAME = { id: "g-1", opponent: "carol", playedAt: "2026-11-30T12:00:00Z", ply: 23, hasPuzzle: true };
const me = (onboarded: boolean): Me => ({ onboarded, email: "a@b.c", displayName: "Alice", players: [] });

function Where() {
  const l = useLocation();
  return <p data-testid="where">{l.pathname + l.search}</p>;
}

function renderAt(path: string, onboarded = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(ME_QUERY_KEY, me(onboarded));
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/welcome" element={<WelcomePage />} />
          <Route path="/sessions" element={<OnboardingGate><Where /></OnboardingGate>} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return client;
}

describe("WelcomePage (ADR 0021)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.completeOnboarding.mockResolvedValue(undefined);
    reviews.fetchReviewRequests.mockResolvedValue([]);
  });

  it("shows the stages with first-pass progress and an estimate, and requests nothing yet", async () => {
    api.fetchOnboarding.mockResolvedValue(onboarding({ syncing: true }));
    renderAt("/welcome");

    expect(await screen.findByText("Analyzing your 10 most recent games")).toBeInTheDocument();
    expect(screen.getByText("3 of 10 done, under a minute left")).toBeInTheDocument();
    expect(screen.getByText("40 games so far, older ones still coming")).toBeInTheDocument();
    expect(screen.getByText("How it works")).toBeInTheDocument();
    expect(reviews.requestReview).not.toHaveBeenCalled();
  });

  it("while games are still being fetched, says so", async () => {
    api.fetchOnboarding.mockResolvedValue(
      onboarding({ stage: "SYNCING", syncing: true, games: 0, firstPass: { done: 0, total: 0, estimateSeconds: null } }),
    );
    renderAt("/welcome");
    expect(await screen.findByText("Fetching your games from chess.com (alice)")).toBeInTheDocument();
    expect(screen.getByText("This takes a few seconds")).toBeInTheDocument();
  });

  it("when ready, requests the first review once and shows it through the request flow", async () => {
    api.fetchOnboarding.mockResolvedValue(onboarding({ stage: "READY", game: READY_GAME }));
    reviews.requestReview.mockResolvedValue({ status: "QUEUED", request: reviewRequest({ gameId: "g-1" }) });
    reviews.fetchReviewRequests.mockResolvedValue([reviewRequest({ gameId: "g-1", estimateSeconds: 40, queuePosition: 0 })]);
    renderAt("/welcome");

    expect(await screen.findByText(/Your most instructive game: vs carol/)).toBeInTheDocument();
    expect(screen.getByText(/Move 12 was your biggest mistake/)).toBeInTheDocument();
    expect(await screen.findByText("Queued: under a minute")).toBeInTheDocument();
    await waitFor(() => expect(reviews.requestReview).toHaveBeenCalledTimes(1));
    expect(reviews.requestReview).toHaveBeenCalledWith("g-1");
  });

  it("the way to the mistake finishes onboarding first", async () => {
    api.fetchOnboarding.mockResolvedValue(onboarding({ stage: "READY", game: READY_GAME }));
    reviews.requestReview.mockResolvedValue({ status: "EXISTS", request: null });
    const client = renderAt("/welcome");

    expect(await screen.findByText("Review ready")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "See the mistake" }));
    expect(await screen.findByTestId("where")).toHaveTextContent("/games/g-1?ply=23");
    expect(api.completeOnboarding).toHaveBeenCalledTimes(1);
    expect(client.getQueryData<Me>(ME_QUERY_KEY)?.onboarded).toBe(true);
  });

  it("the first puzzle opens this game's practice, without bouncing back here", async () => {
    api.fetchOnboarding.mockResolvedValue(onboarding({ stage: "READY", game: READY_GAME }));
    reviews.requestReview.mockResolvedValue({ status: "EXISTS", request: null });
    renderAt("/welcome");

    fireEvent.click(await screen.findByRole("button", { name: "Solve your first puzzle" }));
    expect(await screen.findByTestId("where")).toHaveTextContent("/sessions?game=g-1");
  });

  it("without a puzzle yet, says it is on its way instead of linking to nothing", async () => {
    api.fetchOnboarding.mockResolvedValue(onboarding({ stage: "READY", game: { ...READY_GAME, hasPuzzle: false } }));
    reviews.requestReview.mockResolvedValue({ status: "EXISTS", request: null });
    renderAt("/welcome");

    expect(await screen.findByText("Your puzzle is being prepared…")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Solve your first puzzle" })).not.toBeInTheDocument();
  });

  it("with no games, offers to check again and a sample game", async () => {
    api.fetchOnboarding.mockResolvedValue(onboarding({ stage: "NO_GAMES", games: 0 }));
    sync.startSync.mockResolvedValue({ syncId: "s1", username: "alice", status: "running" });
    renderAt("/welcome");

    expect(await screen.findByRole("heading", { name: "No games found for alice" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Check again" }));
    await waitFor(() => expect(sync.startSync).toHaveBeenCalledWith("alice"));
    fireEvent.click(screen.getByRole("button", { name: "Explore a sample game" }));
    expect(screen.getByRole("heading", { name: "A sample game" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /→/ })).not.toBeInTheDocument(); // no sign-up button when signed in
  });

  it("with no mistakes, links to the games and the sample", async () => {
    api.fetchOnboarding.mockResolvedValue(onboarding({ stage: "NO_MISTAKES" }));
    renderAt("/welcome");

    expect(await screen.findByRole("heading", { name: "No mistakes to train on yet" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Browse your games" }));
    expect(await screen.findByTestId("where")).toHaveTextContent("/games");
    expect(api.completeOnboarding).toHaveBeenCalled();
  });

  it("skipping finishes onboarding and lands on the home page", async () => {
    api.fetchOnboarding.mockResolvedValue(onboarding());
    renderAt("/welcome");

    fireEvent.click(await screen.findByRole("button", { name: "Skip for now" }));
    expect(await screen.findByTestId("where")).toHaveTextContent("/sessions");
    expect(api.completeOnboarding).toHaveBeenCalledTimes(1);
  });

  it("shows an error with a retry", async () => {
    api.fetchOnboarding.mockRejectedValue(new Error("down"));
    renderAt("/welcome");
    expect(await screen.findByText("Could not load your progress")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});

describe("OnboardingGate (ADR 0021)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.fetchOnboarding.mockResolvedValue(onboarding());
    reviews.fetchReviewRequests.mockResolvedValue([]);
  });

  it("sends an account that has not been onboarded from home to the wizard", async () => {
    renderAt("/sessions", false);
    expect(await screen.findByRole("heading", { name: "Welcome" })).toBeInTheDocument();
  });

  it("lets an onboarded account through", async () => {
    renderAt("/sessions", true);
    expect(await screen.findByTestId("where")).toHaveTextContent("/sessions");
  });
});
