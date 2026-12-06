import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import StatusPage from "@/pages/StatusPage";
import * as statusApi from "@/api/status";
import type { AiStatus, StatusResponse } from "@/types/status";

vi.mock("@/components/FailedJobs", () => ({ default: () => null }));

function status(ai: Partial<AiStatus>): StatusResponse {
  return {
    api: "ok",
    database: "ok",
    worker: { status: "ok", lastSeenSeconds: 2, details: {} },
    ai: { status: "ok", provider: "ollama", model: "qwen3:8b", coachModel: "qwen3:8b", host: "host.docker.internal", remote: false, detail: null, ...ai },
  };
}

function renderPage() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter><StatusPage /></MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("StatusPage AI model row (ADR 0043)", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("names the provider and model, and says it runs on this computer", async () => {
    vi.spyOn(statusApi, "fetchStatus").mockResolvedValue(status({}));
    renderPage();
    expect(await screen.findByText("AI model (ollama · qwen3:8b)")).toBeInTheDocument();
    expect(screen.getByText("On this computer")).toBeInTheDocument();
  });

  it("names a separate coach model and the host of a hosted model", async () => {
    vi.spyOn(statusApi, "fetchStatus").mockResolvedValue(status({
      provider: "openai", model: "a/model", coachModel: "b/model", host: "openrouter.ai", remote: true,
      detail: "Reviews and coach answers are sent to openrouter.ai",
    }));
    renderPage();
    expect(await screen.findByText("AI model (openai · a/model, coach b/model)")).toBeInTheDocument();
    expect(screen.getByText(/sent to openrouter\.ai · Hosted at openrouter\.ai/)).toBeInTheDocument();
  });

  it("shows a blocked hosted model and how to allow it", async () => {
    vi.spyOn(statusApi, "fetchStatus").mockResolvedValue(status({
      status: "blocked", host: "api.openai.com", remote: true,
      detail: "api.openai.com is not on this computer, so nothing is sent. Set LLM_ALLOW_REMOTE=true to use it.",
    }));
    renderPage();
    expect(await screen.findByText("blocked")).toBeInTheDocument();
    expect(screen.getByText(/LLM_ALLOW_REMOTE=true/)).toBeInTheDocument();
  });
});
