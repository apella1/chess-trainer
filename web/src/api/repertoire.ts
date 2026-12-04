import { apiFetch, ensureOk, getJson, sendJson } from "@/api/http";
import type { Deviations, Drill, DrillAnswer, LinePreview, LineRequest, Repertoire, RepertoireColor, SaveLineResult } from "@/types/repertoire";

/** Your opening repertoire for one colour (ADR 0038). */
export const fetchRepertoire = (color: RepertoireColor) =>
  getJson<Repertoire>(`/api/repertoire?color=${color}`, "Failed to load your repertoire");

/** The engine's check of a line, without saving it. */
export const previewLine = (line: LineRequest) =>
  sendJson<LinePreview>("/api/repertoire/lines/preview", "POST", line, "Failed to check the line");

export const saveLine = (line: LineRequest) =>
  sendJson<SaveLineResult>("/api/repertoire/lines", "POST", line, "Failed to save the line");

/** Removes a move and everything below it. */
export async function removeMove(id: string): Promise<Repertoire> {
  const res = await ensureOk(await apiFetch(`/api/repertoire/moves/${id}`, { method: "DELETE" }), "Failed to remove the move");
  return res.json() as Promise<Repertoire>;
}

export const fetchDrill = (color?: RepertoireColor) =>
  getJson<Drill>(`/api/repertoire/drill${color ? `?color=${color}` : ""}`, "Failed to load the drill");

export const answerDrill = (answer: { color: RepertoireColor; positionKey: string; uci: string }) =>
  sendJson<DrillAnswer>("/api/repertoire/drill/answers", "POST", answer, "Failed to check your move");

/** Drill this: the position is due now. */
export const makeDue = (due: { color: RepertoireColor; positionKey: string }) =>
  sendJson<void>("/api/repertoire/drill/due", "POST", due, "Failed to add it to the drill");

export const fetchDeviations = (color: RepertoireColor) =>
  getJson<Deviations>(`/api/repertoire/deviations?color=${color}`, "Failed to load the deviations");
