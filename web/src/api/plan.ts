import { getJson, sendJson } from "@/api/http";
import type { Goal, GoalRequest, Plan } from "@/types/plan";

/** Today's plan, made on the first request of the day (ADR 0035). */
export const fetchPlan = () => getJson<Plan>("/api/plan", "Failed to fetch your plan");

/** Saves the daily minutes; today's plan is remade as a new revision. */
export const setDailyMinutes = (dailyMinutes: number) =>
  sendJson<Plan>("/api/plan/settings", "PUT", { dailyMinutes }, "Failed to save your daily minutes");

export const markClosureSeen = (id: string) =>
  sendJson<void>(`/api/plan/closures/${id}/seen`, "POST", undefined, "Failed to mark it seen");

export const fetchGoal = () => getJson<Goal>("/api/goal", "Failed to fetch your goal");

export const setGoal = (goal: GoalRequest) => sendJson<Goal>("/api/goal", "PUT", goal, "Failed to save your goal");

export const clearGoal = () => sendJson<void>("/api/goal", "DELETE", undefined, "Failed to clear your goal");
