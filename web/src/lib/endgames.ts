import type { Attempt, EndReason, EndgameGoal } from "@/types/endgames";

/** What each goal asks of the player (ADR 0037 §2). */
export const GOAL_LABEL: Record<EndgameGoal, string> = {
  mate: "Checkmate",
  promote: "Promote and stay winning",
  win: "Win",
  draw: "Hold the draw",
};

/** Why a play-out ended, from the player's side. */
export function endText(attempt: Pick<Attempt, "status" | "endReason" | "goal" | "moveLimit">): string {
  const success = attempt.status === "success";
  const reasons: Record<EndReason, string> = {
    goal: success
      ? attempt.goal === "draw" ? "Draw reached. You held it." : "Goal reached. Well played."
      : "The goal was not reached.",
    move_limit: success
      ? `You held for ${attempt.moveLimit} moves. Drawn.`
      : `You ran out of moves: the goal needs to be reached within ${attempt.moveLimit}.`,
    impossible:
      attempt.goal === "draw"
        ? "The engine now wins this position: the draw is gone."
        : "The engine no longer sees a win for you here.",
    draw_rule: "The game was drawn by rule (stalemate, repetition, insufficient material or the fifty-move rule).",
    mated: "You were checkmated.",
    resigned: "You resigned.",
    restarted: "You started this position again.",
  };
  return attempt.endReason ? reasons[attempt.endReason] : "";
}

/** The play-out page for a position key. */
export const playLink = (key: string) => `/training/endgames/play?key=${encodeURIComponent(key)}`;

/** The play-out key of a game's decisive move (ADR 0037 §3). */
export const gamePositionKey = (gameId: string, ply: number) => `game:${gameId}:${ply}`;

/** Matches the API's CONVERSION_WIN_PCT: at or above it a decisive move threw away a win. */
export const CONVERSION_WIN_PCT = 75;

/** The UCI of a board move, with a queen by default for promotions. */
export function toUci(from: string, to: string, promotion?: string): string {
  return `${from}${to}${promotion ?? ""}`;
}
