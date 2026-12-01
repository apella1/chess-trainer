import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import CoachPanel from "@/components/CoachPanel";
import { formatCoachEstimate } from "@/lib/coach";
import * as coachApi from "@/api/coach";
import type { CoachMessage, CoachThread } from "@/types/coach";

vi.mock("@/api/coach", () => ({ fetchCoachThread: vi.fn(), askCoach: vi.fn() }));
const api = vi.mocked(coachApi);

const context = { gameId: "g1", ply: 23 };

function question(over: Partial<CoachMessage> = {}): CoachMessage {
  return {
    id: "q1", role: "user", body: "Why is Bxe2 bad?", createdAt: "", status: "ANSWERED",
    estimateSeconds: null, validationStatus: null, ...over,
  };
}

function answer(over: Partial<CoachMessage> = {}): CoachMessage {
  return {
    id: "a1", role: "coach", body: "Nxe2 keeps the bishop on f4.", createdAt: "", status: null,
    estimateSeconds: null, validationStatus: "ok", ...over,
  };
}

function thread(messages: CoachMessage[], pending = false): CoachThread {
  return { id: messages.length ? "t1" : null, gameId: "g1", ply: 23, puzzleId: null, messages, pending };
}

function renderPanel() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <CoachPanel context={context} subject="Move 12. Bxe2" suggestions={["Why is this move bad?"]} />
    </QueryClientProvider>,
  );
}

describe("CoachPanel (ADR 0022)", () => {
  beforeEach(() => vi.resetAllMocks());

  it("explains what to ask when the conversation is empty, and asks a suggestion in one click", async () => {
    api.fetchCoachThread.mockResolvedValue(thread([]));
    api.askCoach.mockResolvedValue(thread([question({ body: "Why is this move bad?", status: "QUEUED", estimateSeconds: 18 })], true));
    renderPanel();

    expect(await screen.findByText(/Ask why a move is good or bad/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Why is this move bad?" }));

    await waitFor(() => expect(api.askCoach).toHaveBeenCalledWith(context, "Why is this move bad?"));
    expect(await screen.findByRole("status")).toHaveTextContent("Waiting for the coach: about 20 seconds");
    // While the answer is written, nothing else can be asked.
    expect(screen.getByRole("button", { name: "Ask" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Why is this move bad?" })).not.toBeInTheDocument();
  });

  it("shows the conversation, and a notice on a flagged answer", async () => {
    api.fetchCoachThread.mockResolvedValue(thread([question(), answer({ validationStatus: "flagged" })]));
    renderPanel();

    expect(await screen.findByText("Nxe2 keeps the bishop on f4.")).toBeInTheDocument();
    expect(screen.getByText("Why is Bxe2 bad?")).toBeInTheDocument();
    expect(screen.getByText(/did not pass the fact check/)).toBeInTheDocument();
  });

  it("offers to ask a failed question again", async () => {
    api.fetchCoachThread.mockResolvedValue(thread([question({ status: "FAILED" })]));
    api.askCoach.mockResolvedValue(thread([question({ status: "FAILED" }), question({ id: "q2", status: "QUEUED" })], true));
    renderPanel();

    fireEvent.click(await screen.findByRole("button", { name: "Ask again" }));
    await waitFor(() => expect(api.askCoach).toHaveBeenCalledWith(context, "Why is Bxe2 bad?"));
  });

  it("sends a typed question with Enter and shows the API's refusal", async () => {
    api.fetchCoachThread.mockResolvedValue(thread([]));
    api.askCoach.mockRejectedValue(new Error("This move has no engine analysis yet"));
    renderPanel();

    const box = await screen.findByLabelText("Your question");
    fireEvent.change(box, { target: { value: "What was the threat?" } });
    fireEvent.keyDown(box, { key: "Enter" });

    expect(await screen.findByText("This move has no engine analysis yet")).toBeInTheDocument();
    expect(api.askCoach).toHaveBeenCalledWith(context, "What was the threat?");
  });

  it("formats estimates in seconds", () => {
    expect(formatCoachEstimate(4)).toBe("a few seconds");
    expect(formatCoachEstimate(23)).toBe("about 25 seconds");
    expect(formatCoachEstimate(80)).toBe("about a minute");
  });
});
