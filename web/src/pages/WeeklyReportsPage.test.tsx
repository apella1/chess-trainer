import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import WeeklyReportsPage from "@/pages/WeeklyReportsPage";
import * as diagnosisApi from "@/api/diagnosis";
import type { WeeklyReport, WeeklyReportSummary } from "@/types/diagnosis";

vi.mock("@/api/diagnosis", () => ({
  fetchWeeklyReports: vi.fn(),
  fetchWeeklyReport: vi.fn(),
  createWeeklyReport: vi.fn(),
  markWeeklyReportSeen: vi.fn(),
}));
const api = vi.mocked(diagnosisApi);

const summary: WeeklyReportSummary = {
  id: "w1", kind: "weekly", periodStart: "2026-11-16T00:00:00Z", periodEnd: "2026-11-23T00:00:00Z",
  createdAt: "2026-11-25T09:00:00Z", seen: false, games: 6, topCost: "hanging_piece",
};
const report: WeeklyReport = {
  id: "w1", kind: "weekly", periodStart: summary.periodStart, periodEnd: summary.periodEnd, createdAt: summary.createdAt,
  seen: false, modelVersion: "1", classifierVersion: "7",
  report: {
    scope: "serious", windowGames: 50, gamesByTimeClass: { rapid: 4, blitz: 2 },
    ratings: [{ timeClass: "rapid", games: 4, from: 1180, to: 1192, change: 12 }],
    topCosts: [
      { key: "hanging_piece", pointsPerGame: 0.12, resultTurningGames: 3, previousPointsPerGame: 0.15, movement: "better" },
      { key: "missed_fork", pointsPerGame: 0.05, resultTurningGames: 0, previousPointsPerGame: null, movement: "new" },
    ],
    practice: { attempts: 40, solved: 31 },
    conversion: { winningGames: 3, converted: 2, conversionPct: 66.7, losingGames: 2, saved: 0, savePct: 0 },
    timeTroubleMovesPct: 6.5,
    priorities: [
      { type: "hanging_piece", pointsPerGame: 0.12, themeId: "hanging-piece", themeTitle: "Hanging pieces" },
      { type: "conversion", pointsPerGame: 0.04, themeId: null, themeTitle: null },
    ],
  },
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={["/reports"]}><WeeklyReportsPage /></MemoryRouter></QueryClientProvider>);
}

describe("WeeklyReportsPage (ADR 0033)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.markWeeklyReportSeen.mockResolvedValue(undefined);
  });

  it("opens the newest report, marks it seen, and links each priority to its practice", async () => {
    api.fetchWeeklyReports.mockResolvedValue([summary]);
    api.fetchWeeklyReport.mockResolvedValue(report);
    renderPage();
    expect(await screen.findByRole("heading", { name: /Week of Nov 16 – Nov 22/ })).toBeInTheDocument();
    await waitFor(() => expect(api.markWeeklyReportSeen).toHaveBeenCalledWith("w1", expect.anything()));
    expect(screen.getByRole("link", { name: "Practise Hanging pieces →" })).toHaveAttribute("href", "/training/themes/hanging-piece");
    expect(screen.getByRole("link", { name: "Start a focused session →" })).toHaveAttribute("href", "/sessions?focus=conversion");
    expect(screen.getByText("rapid: 1192 (+12)")).toBeInTheDocument();
    expect(screen.getByText("costing less than last report")).toBeInTheDocument();
    expect(screen.getByText("new this time")).toBeInTheDocument();
    expect(screen.getByText("40 puzzles practised")).toBeInTheDocument();
  });

  it("explains how to get a first report, and saves one on demand", async () => {
    api.fetchWeeklyReports.mockResolvedValue([]);
    api.createWeeklyReport.mockResolvedValue({ ...report, id: "d1", kind: "on_demand" });
    renderPage();
    expect(await screen.findByText("No report yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sync your games" })).toHaveAttribute("href", "/games");
    fireEvent.click(screen.getByRole("button", { name: "Report on the last 7 days" }));
    await waitFor(() => expect(api.createWeeklyReport).toHaveBeenCalled());
  });
});
