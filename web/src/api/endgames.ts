import { getJson, sendJson } from "@/api/http";
import type { Attempt, Conversions, Endgames } from "@/types/endgames";

/** The endgame library with your progress (ADR 0037). */
export const fetchEndgames = () => getJson<Endgames>("/api/endgames", "Failed to load the endgames");

/** Convert it / Save it positions from your own lost or drawn games. */
export const fetchConversions = () => getJson<Conversions>("/api/endgames/conversions", "Failed to load positions from your games");

export const startAttempt = (positionKey: string) =>
  sendJson<Attempt>("/api/endgames/attempts", "POST", { positionKey }, "Failed to start the play-out");

export const fetchAttempt = (id: string) => getJson<Attempt>(`/api/endgames/attempts/${id}`, "Failed to load the play-out");

/** Your move; the answer includes the engine's reply. */
export const playMove = (id: string, uci: string) =>
  sendJson<Attempt>(`/api/endgames/attempts/${id}/moves`, "POST", { uci }, "Failed to play the move");

export const resignAttempt = (id: string) =>
  sendJson<Attempt>(`/api/endgames/attempts/${id}/resign`, "POST", undefined, "Failed to resign");
