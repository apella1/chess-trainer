import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, act, fireEvent, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import ReviewPanel from "@/components/ReviewPanel";
import * as reviewsApi from "@/api/reviews";

vi.mock("@/api/reviews", () => ({
  fetchReview: vi.fn(),
  requestReview: vi.fn(),
  regenerateReview: vi.fn(),
}));

const api = vi.mocked(reviewsApi);

function setVisibility(state: "visible" | "hidden") {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
  document.dispatchEvent(new Event("visibilitychange"));
}

function renderPanel(analysisStatus = "done") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ReviewPanel gameId="g-1" analysisStatus={analysisStatus} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("ReviewPanel on-demand reviews (ADR 0014)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.requestReview.mockResolvedValue({ status: "QUEUED" });
  });
  afterEach(() => setVisibility("visible"));

  it("requests the review once when the visible page has none", async () => {
    setVisibility("visible");
    api.fetchReview.mockResolvedValue(null);

    renderPanel();

    await waitFor(() => expect(api.requestReview).toHaveBeenCalledTimes(1));
    expect(api.requestReview).toHaveBeenCalledWith("g-1");
    expect(await screen.findByText(/Generating/)).toBeInTheDocument();
  });

  it("waits until a hidden page becomes visible", async () => {
    setVisibility("hidden");
    api.fetchReview.mockResolvedValue(null);

    renderPanel();
    expect(await screen.findByText(/Requesting/)).toBeInTheDocument(); // no review, page hidden
    expect(api.requestReview).not.toHaveBeenCalled();

    act(() => setVisibility("visible"));
    await waitFor(() => expect(api.requestReview).toHaveBeenCalledTimes(1));
  });

  it("does not request when a review already exists", async () => {
    setVisibility("visible");
    api.fetchReview.mockResolvedValue({
      id: "r-1",
      gameId: "g-1",
      model: "m",
      promptVersion: "v3",
      reviewText: "Fine game.",
      reviewJson: null,
      validationStatus: "ok",
      createdAt: "2026-11-30T00:00:00Z",
    });

    renderPanel();

    expect(await screen.findByText("Fine game.")).toBeInTheDocument();
    expect(api.requestReview).not.toHaveBeenCalled();
  });

  it("does not request before analysis is done", async () => {
    setVisibility("visible");
    renderPanel("pending");

    expect(await screen.findByText(/Analysis required/)).toBeInTheDocument();
    expect(api.fetchReview).not.toHaveBeenCalled();
    expect(api.requestReview).not.toHaveBeenCalled();
  });

  // S7, item 1.3: replacing a review asks in an app dialog first.
  it("asks before replacing a review, and Cancel keeps it", async () => {
    setVisibility("visible");
    api.fetchReview.mockResolvedValue({
      id: "r-1", gameId: "g-1", model: "m", promptVersion: "v3", reviewText: "Fine game.",
      reviewJson: null, validationStatus: "ok", createdAt: "2026-11-30T00:00:00Z",
    });
    api.regenerateReview.mockResolvedValue(undefined as never);
    renderPanel();
    await screen.findByText("Fine game.");

    fireEvent.click(screen.getByRole("button", { name: "Regenerate" }));
    let dialog = screen.getByRole("alertdialog", { name: "Replace this review?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(api.regenerateReview).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Regenerate" }));
    dialog = screen.getByRole("alertdialog", { name: "Replace this review?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Replace review" }));
    await waitFor(() => expect(api.regenerateReview).toHaveBeenCalledTimes(1));
  });
});
