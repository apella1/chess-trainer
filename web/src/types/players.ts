/** Mirrors `accounts/PlayersController.kt` PlayerDto. */
export interface Player {
  username: string;
  displayName: string;
  /** "self" is your own chess.com account; "following" is a player you study. */
  relation: "self" | "following";
  gameCount: number;
  /** The linked Lichess account (ADR 0028); only your own player can have one. */
  lichessUsername: string | null;
}
