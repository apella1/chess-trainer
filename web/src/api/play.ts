import { getJson, sendJson } from "@/api/http";
import type { PracticeGame, PracticeOverview, StartPractice, ThreatAnswer } from "@/types/play";

/** Levels, time controls, the game in progress, recent games and the practice clock (ADR 0039). */
export const fetchPracticeOverview = () => getJson<PracticeOverview>("/api/practice", "Failed to load practice play");

export const startPractice = (start: StartPractice) =>
  sendJson<PracticeGame>("/api/practice/games", "POST", start, "Failed to start the game");

export const fetchPracticeGame = (id: string) => getJson<PracticeGame>(`/api/practice/games/${id}`, "Failed to load the game");

export const playPracticeMove = (id: string, uci: string) =>
  sendJson<PracticeGame>(`/api/practice/games/${id}/moves`, "POST", { uci }, "Failed to play the move");

/** The blunder-check answer: the threatening move, or null for "no direct threat". */
export const answerThreat = (id: string, uci: string | null) =>
  sendJson<ThreatAnswer>(`/api/practice/games/${id}/threat`, "POST", { uci }, "Failed to send the answer");

export const resignPractice = (id: string) =>
  sendJson<PracticeGame>(`/api/practice/games/${id}/resign`, "POST", {}, "Failed to resign");
