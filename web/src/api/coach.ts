import { getJson, sendJson } from "@/api/http";
import type { CoachContext, CoachThread } from "@/types/coach";

function contextParams(context: CoachContext): URLSearchParams {
  return "puzzleId" in context
    ? new URLSearchParams({ puzzleId: context.puzzleId })
    : new URLSearchParams({ gameId: context.gameId, ply: String(context.ply) });
}

/** The account's conversation about a move or a puzzle (empty before the first question). */
export const fetchCoachThread = (context: CoachContext) =>
  getJson<CoachThread>(`/api/coach/thread?${contextParams(context)}`, "Failed to load the coach");

/** Ask the coach; the answer is written by the worker (ADR 0022). */
export const askCoach = (context: CoachContext, question: string) =>
  sendJson<CoachThread>("/api/coach/questions", "POST", { ...context, question }, "Failed to ask the coach");
