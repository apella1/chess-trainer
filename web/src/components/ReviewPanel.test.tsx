import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import ReviewPanel from "@/components/ReviewPanel";
import * as reviewsApi from "@/api/reviews";
import type { ReviewDto } from "@/types/reviews";
import { reviewRequest } from "@/test/reviewRequests";

vi.mock("@/api/reviews", () => ({
  fetchReview: vi.fn(),
  requestReview: vi.fn(),
  regenerateReview: vi.fn(),
  fetchReviewRequests: vi.fn(),
  markReviewRequestSeen: vi.fn(),
}));

const api = vi.mocked(reviewsApi);

const review: ReviewDto = {
  id: "r-1", gameId: "g-1", model: "m", promptVersion: "v3", reviewText: "Fine game.",
  reviewJson: null, validationStatus: "ok", createdAt: "2026-11-30T00:00:00Z",
};

function renderPanel(analysisStatus = "done", onShowMove?: (ply: number) => void) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ReviewPanel gameId="g-1" analysisStatus={analysisStatus} onShowMove={onShowMove} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("ReviewPanel: explicit review requests (ADR 0020)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.fetchReviewRequests.mockResolvedValue([]);
    api.markReviewRequestSeen.mockResolvedValue(undefined);
    api.requestReview.mockResolvedValue({ status: "QUEUED", request: reviewRequest() });
  });

  // 2.1: opening the page asks for nothing; the button does.
  it("does not request a review on page load, and the button does", async () => {
    api.fetchReview.mockResolvedValue(null);
    renderPanel();
    const button = await screen.findByRole("button", { name: "Get an AI review" });
    expect(api.requestReview).not.toHaveBeenCalled();

    api.fetchReviewRequests.mockResolvedValue([reviewRequest()]);
    fireEvent.click(button);
    await waitFor(() => expect(api.requestReview).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("Queued: about 2 minutes, 1 ahead of you")).toBeInTheDocument();
    expect(screen.getByText(/You can keep using the app/)).toBeInTheDocument();
  });

  it("shows a request that is being written, with the time left", async () => {
    api.fetchReview.mockResolvedValue(null);
    api.fetchReviewRequests.mockResolvedValue([reviewRequest({ status: "WRITING", queuePosition: 0, estimateSeconds: 40 })]);
    renderPanel();
    expect(await screen.findByText("Writing your review: under a minute left")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Get an AI review" })).not.toBeInTheDocument();
  });

  it("a failed request says so and offers to try again", async () => {
    api.fetchReview.mockResolvedValue(null);
    api.fetchReviewRequests.mockResolvedValue([reviewRequest({ status: "FAILED", queuePosition: null, estimateSeconds: null })]);
    renderPanel();
    expect(await screen.findByRole("alert")).toHaveTextContent("could not be written");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(api.requestReview).toHaveBeenCalledTimes(1));
  });

  it("shows the review and marks its finished request seen, once", async () => {
    api.fetchReview.mockResolvedValue(review);
    api.fetchReviewRequests.mockResolvedValue([reviewRequest({ id: "rq-9", status: "READY", queuePosition: null, estimateSeconds: null })]);
    renderPanel();
    expect(await screen.findByText("m · v3")).toBeInTheDocument();
    await waitFor(() => expect(api.markReviewRequestSeen).toHaveBeenCalledWith("rq-9", expect.anything()));
    expect(api.markReviewRequestSeen).toHaveBeenCalledTimes(1);
  });

  it("explains that analysis comes first", () => {
    renderPanel("pending");
    expect(screen.getByText(/once the engine has analyzed this game/)).toBeInTheDocument();
    expect(api.fetchReview).not.toHaveBeenCalled();
  });

  // S7 1.3, now with history kept (A10): asks first, and Cancel changes nothing.
  it("asks before writing a new review, and Cancel keeps the current one", async () => {
    api.fetchReview.mockResolvedValue(review);
    api.regenerateReview.mockResolvedValue({ status: "QUEUED", request: reviewRequest({ regenerate: true }) });
    renderPanel();
    await screen.findByText("m · v3");

    fireEvent.click(screen.getByRole("button", { name: "Regenerate" }));
    let dialog = screen.getByRole("alertdialog", { name: "Write a new review?" });
    expect(dialog).toHaveTextContent("this one is kept in the history");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(api.regenerateReview).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Regenerate" }));
    dialog = screen.getByRole("alertdialog", { name: "Write a new review?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Write a new review" }));
    await waitFor(() => expect(api.regenerateReview).toHaveBeenCalledTimes(1));
  });

  it("puts a key moment on the board when asked", async () => {
    api.fetchReview.mockResolvedValue({
      ...review,
      reviewJson: {
        summary: "A sharp game.", result_explanation: "You lost on time.",
        key_moments: [{ ply: 23, san: "Qxb7", what_happened: "The queen grabbed a pawn.", better_move: "Rd1", lesson: "Develop first." }],
        strengths: [], habit_to_fix: "", practice_suggestion: "",
      },
    });
    const onShowMove = vi.fn();
    renderPanel("done", onShowMove);
    fireEvent.click(await screen.findByRole("button", { name: /Show on board/ }));
    expect(onShowMove).toHaveBeenCalledWith(23);
  });
});
