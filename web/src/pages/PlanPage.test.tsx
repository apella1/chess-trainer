import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import PlanPage from "@/pages/PlanPage";
import * as planApi from "@/api/plan";
import type { Goal, Plan } from "@/types/plan";

vi.mock("@/api/plan", () => ({
  fetchPlan: vi.fn(),
  setDailyMinutes: vi.fn(),
  markClosureSeen: vi.fn(),
  fetchGoal: vi.fn(),
  setGoal: vi.fn(),
  clearGoal: vi.fn(),
}));
const api = vi.mocked(planApi);

const plan: Plan = {
  day: "2026-12-03", revision: 1, minutes: 30, minutesChoices: [15, 30, 60], modelVersion: "1", reviewQueue: 0,
  items: [
    { key: "tactics", area: "tactics", kind: "tactics", title: "Puzzles from your games: hanging piece", reason: "Costs you 0.30 points per game",
      minutes: 20, target: 13, done: 13, complete: true, link: "/sessions?focus=hanging_piece" },
    { key: "openings", area: "openings", kind: "course", title: "Opening course: Italian Game", reason: "Opening mistakes",
      minutes: 10, target: 5, done: 1, complete: false, link: "/training/courses/italian" },
  ],
  completedItems: 1, complete: false, planStreak: 3,
  week: [{ day: "2026-12-03", minutes: 30, items: 2, completedItems: 1, complete: false }],
  weights: [{ area: "tactics", weight: 0.3 }],
  closures: [{ id: "c1", type: "missed_fork", closedAt: "2026-12-03T08:00:00Z", closeRate: 0.2, reopenedAt: null, reopenRate: null, unseen: true }],
};

const goal: Goal = {
  goal: null, timeClass: "rapid", currentRating: 1250, forecast: null, minForecastGames: 20, minForecastSpanDays: 14, forecastWindowDays: 120,
  milestones: [
    { rating: 1200, tacticsRating: 1300, blundersPer100: 4, conversionPct: 50, current: false, reached: true },
    { rating: 1400, tacticsRating: 1500, blundersPer100: 3, conversionPct: 60, current: true, reached: false },
  ],
  skills: [
    { key: "tactics", label: "Tactics rating", value: null, target: 1500, unit: "", higherIsBetter: true, progress: null, met: null,
      sample: null, link: "/train", linkText: "Solve puzzles on Train" },
    { key: "blunders", label: "Blunders per 100 moves", value: 3.5, target: 3, unit: "", higherIsBetter: false, progress: 0.86, met: false,
      sample: "7 moves in your last 50 games", link: "/weaknesses", linkText: "What they cost" },
  ],
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><MemoryRouter><PlanPage /></MemoryRouter></QueryClientProvider>);
}

describe("PlanPage", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.fetchPlan.mockResolvedValue(plan);
    api.fetchGoal.mockResolvedValue(goal);
  });

  it("lists today's items with their links and done state", async () => {
    renderPage();
    expect(await screen.findByRole("heading", { name: "Today: 1 of 2 done" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Start →" })).toHaveAttribute("href", "/training/courses/italian");
    expect(screen.getByRole("link", { name: "Do more →" })).toHaveAttribute("href", "/sessions?focus=hanging_piece");
    expect(screen.getByLabelText("Done")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /plan streak 3 days/ })).toBeInTheDocument();
  });

  it("changes the daily minutes and marks a closure seen", async () => {
    api.setDailyMinutes.mockResolvedValue({ ...plan, minutes: 60, revision: 2 });
    api.markClosureSeen.mockResolvedValue(undefined);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "60" }));
    await waitFor(() => expect(api.setDailyMinutes).toHaveBeenCalledWith(60, expect.anything()));
    expect(screen.getByText(/is closed/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Got it" }));
    await waitFor(() => expect(api.markClosureSeen).toHaveBeenCalledWith("c1", expect.anything()));
  });

  it("offers a goal form, and skills without data link to where data comes from", async () => {
    api.setGoal.mockResolvedValue({ ...goal, goal: { id: "g", timeClass: "rapid", targetRating: 1450, targetDate: "2027-03-01", startRating: 1250, createdAt: "2026-12-03T00:00:00Z" } });
    renderPage();
    expect(await screen.findByRole("form", { name: "Set a goal" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Solve puzzles on Train →" })).toHaveAttribute("href", "/train");
    expect(screen.getByText("No data yet")).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Blunders per 100 moves towards target" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("By"), { target: { value: "2027-03-01" } });
    fireEvent.click(screen.getByRole("button", { name: "Save goal" }));
    await waitFor(() =>
      expect(api.setGoal).toHaveBeenCalledWith({ timeClass: "rapid", targetRating: 1450, targetDate: "2027-03-01" }),
    );
    expect(await screen.findByText("1450 rapid")).toBeInTheDocument();
  });

  it("shows an error with a way forward", async () => {
    api.fetchPlan.mockRejectedValue(new Error("boom"));
    renderPage();
    expect(await screen.findByText("Could not load today's plan")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "today's session" })).toHaveAttribute("href", "/sessions");
  });
});
