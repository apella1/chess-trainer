/** Mirrors api/.../repertoire/RepertoireDtos.kt (ADR 0038). */

export type RepertoireColor = "white" | "black";
export type Side = "player" | "opponent";
export type Verdict = "ok" | "inaccuracy" | "mistake";
export type LineSource = "course" | "explorer" | "game" | "deviation" | "manual";

export interface MoveCheck {
  loss: number;
  bestUci: string | null;
  bestSan: string | null;
  verdict: Verdict;
}

export interface RepertoireMove {
  id: string;
  positionKey: string;
  afterKey: string;
  fenBefore: string;
  fenAfter: string;
  uci: string;
  san: string;
  by: Side;
  ply: number;
  path: string[];
  source: LineSource;
  sourceRef: string | null;
  check: MoveCheck | null;
  flagged: boolean;
  createdAt: string;
}

export interface Repertoire {
  color: RepertoireColor;
  rating: number | null;
  maxPlayerMoves: number;
  moves: RepertoireMove[];
  positions: number;
  due: number;
}

export interface LineRequest {
  color: RepertoireColor;
  source: LineSource;
  moves?: string[];
  courseId?: string;
  stepId?: string;
  lineId?: string;
  gameId?: string;
  ply?: number;
  acceptFlagged?: boolean;
}

export interface LineMove {
  uci: string;
  san: string;
  by: Side;
  ply: number;
  fenBefore: string;
  fenAfter: string;
  status: "new" | "existing" | "conflict" | "cut";
  check: MoveCheck | null;
  conflictWith: { id: string; san: string } | null;
}

export interface LinePreview {
  color: RepertoireColor;
  source: LineSource;
  sourceRef: string | null;
  moves: LineMove[];
  maxPlayerMoves: number;
  cutAt: number | null;
  conflicts: number;
  mistakes: number;
  added: number;
  canSave: boolean;
  engine: string | null;
}

export interface SaveLineResult {
  preview: LinePreview;
  repertoire: Repertoire;
}

export interface DrillItem {
  color: RepertoireColor;
  positionKey: string;
  fen: string;
  path: string[];
  box: number;
  dueAt: string;
}

export interface Drill {
  items: DrillItem[];
  dueCount: number;
  positions: number;
}

export interface DrillAnswer {
  correct: boolean;
  expectedUci: string;
  expectedSan: string;
  progress: { box: number; dueAt: string; attempts: number; correct: number };
  plan: { courseId: string; courseTitle: string; stepId: string; stepTitle: string; text: string } | null;
}

export interface Deviation {
  gameId: string;
  ply: number;
  by: Side;
  playedUci: string;
  playedSan: string;
  expected: { uci: string; san: string }[];
  positionKey: string;
  fen: string;
  costPoints: number;
  winPctLoss: number | null;
  bestReplyUci: string | null;
  playedAt: string | null;
  opponent: string | null;
  timeClass: string | null;
}

export interface Deviations {
  color: RepertoireColor;
  windowDays: number;
  gamesExamined: number;
  deviations: Deviation[];
}
