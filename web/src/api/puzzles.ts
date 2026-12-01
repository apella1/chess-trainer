import { apiFetch, ensureOk, getJson, sendJson, withPlayer } from "@/api/http";
import type { AttemptRequest, AttemptResponse, PuzzleDto, PuzzleHintDto, PuzzleSolutionDto } from "@/types/puzzles";

/** The next new puzzle from a linked player's mistakes (default: your own). */
export async function fetchNextPuzzle(player: string | undefined, theme?: string): Promise<PuzzleDto | null> {
  const params = withPlayer(player);
  if (theme) params.set("theme", theme);
  const res = await ensureOk(await apiFetch(`/api/puzzles/next?${params}`), "Failed to fetch puzzle");
  if (res.status === 204) return null;
  return res.json() as Promise<PuzzleDto>;
}

export const fetchPuzzleThemes = (player: string | undefined) =>
  getJson<string[]>(`/api/puzzles/themes?${withPlayer(player)}`, "Failed to fetch themes");

/** The solution, only after you have attempted the puzzle (409 before; ADR 0023). */
export const fetchPuzzleSolution = (puzzleId: string) =>
  getJson<PuzzleSolutionDto>(`/api/puzzles/${puzzleId}/solution`, "Failed to fetch solution");

/** The square of the piece to move; never the destination. */
export const fetchPuzzleHint = (puzzleId: string) =>
  getJson<PuzzleHintDto>(`/api/puzzles/${puzzleId}/hint`, "Failed to fetch hint");

/** Attempts are always yours, recorded on the signed-in account; the server judges them. */
export const submitAttempt = (puzzleId: string, attempt: AttemptRequest) =>
  sendJson<AttemptResponse>(`/api/puzzles/${puzzleId}/attempts`, "POST", attempt, "Failed to submit attempt");
