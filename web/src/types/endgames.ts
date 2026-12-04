/** Mirrors api/.../endgames/EndgameDtos.kt (ADR 0037). */

export type EndgameGoal = "mate" | "promote" | "win" | "draw";
export type AttemptStatus = "playing" | "success" | "failed" | "abandoned";
export type EndReason = "goal" | "impossible" | "move_limit" | "draw_rule" | "mated" | "resigned" | "restarted";

export interface PositionProgress {
  box: number;
  dueAt: string;
  due: boolean;
  lastResult: "success" | "failed" | null;
  attempts: number;
  successes: number;
  learned: boolean;
}

export interface EndgamePosition {
  key: string;
  id: string;
  title: string;
  prompt: string;
  fen: string;
  goal: EndgameGoal;
  moveLimit: number;
  keyMoveSan: string;
  progress: PositionProgress | null;
}

export interface EndgameLesson {
  id: string;
  title: string;
  summary: string;
  paragraphs: string[];
  positions: EndgamePosition[];
  learned: number;
}

export interface DuePosition {
  key: string;
  source: "library" | "game";
  title: string;
  goal: EndgameGoal;
  dueAt: string;
  gameId: string | null;
}

export interface Endgames {
  lessons: EndgameLesson[];
  due: DuePosition[];
  learned: number;
  total: number;
}

export interface ConversionPosition {
  key: string;
  gameId: string;
  ply: number;
  kind: "convert" | "save";
  goal: EndgameGoal;
  moveLimit: number;
  fen: string;
  playedSan: string;
  playerWinPctBefore: number;
  playerWinPctAfter: number;
  playedAt: string | null;
  timeClass: string | null;
  opponent: string | null;
  result: string | null;
  progress: PositionProgress | null;
}

export interface Conversions {
  positions: ConversionPosition[];
  windowDays: number;
}

export interface PlayoutMove {
  uci: string;
  san: string;
  by: "player" | "engine";
  fen: string;
  playerWinPct: number | null;
}

export interface Attempt {
  id: string;
  positionKey: string;
  source: "library" | "game";
  title: string;
  prompt: string;
  gameId: string | null;
  ply: number | null;
  startFen: string;
  fen: string;
  playerColor: "white" | "black";
  goal: EndgameGoal;
  moveLimit: number;
  playerMoves: number;
  moves: PlayoutMove[];
  status: AttemptStatus;
  endReason: EndReason | null;
  engine: string | null;
  depth: number | null;
  createdAt: string;
  finishedAt: string | null;
  progress: PositionProgress | null;
}
