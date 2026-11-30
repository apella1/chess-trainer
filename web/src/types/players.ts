/** Mirrors `accounts/PlayersController.kt` PlayerDto. */
export interface Player {
  username: string;
  displayName: string;
  /** "self" is your own chess.com account; "following" is a player you study. */
  relation: "self" | "following";
  gameCount: number;
}
