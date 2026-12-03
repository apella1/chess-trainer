import { getJson, sendJson } from "@/api/http";
import type { Diagnosis, Trends, WeeklyReport, WeeklyReportSummary } from "@/types/diagnosis";

/** What is costing the signed-in account's own player the most rating (ADR 0033). */
export const fetchDiagnosis = () => getJson<Diagnosis>("/api/diagnosis", "Failed to load what is costing you rating");

export const fetchTrends = () => getJson<Trends>("/api/diagnosis/trends", "Failed to load your trends");

/** Lists the reports; the API creates last week's report the first time it is due. */
export const fetchWeeklyReports = () => getJson<WeeklyReportSummary[]>("/api/reports/weekly", "Failed to load your reports");

export const fetchWeeklyReport = (id: string) => getJson<WeeklyReport>(`/api/reports/weekly/${id}`, "Failed to load the report");

export const createWeeklyReport = () => sendJson<WeeklyReport>("/api/reports/weekly", "POST", undefined, "Failed to create a report");

export const markWeeklyReportSeen = (id: string) =>
  sendJson<void>(`/api/reports/weekly/${id}/seen`, "POST", undefined, "Failed to update the report");
