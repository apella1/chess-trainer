/** Mirrors api/.../play/PlayDtos.kt (ADR 0039). */
import type { ClockProfile } from "@/types/diagnosis";

export type PlayColor = "white" | "black";
export type StartKind = "start" | "repertoire" | "course" | "endgame" | "game";

export interface PlayMove {
  uci: string;
  san: string;
  by: "player" | "engine" | "book";
  clockMs: number | null;
  thinkMs: number | null;
  engine: string | null;
}

export interface TimeControl {
  id: string;
  label: string;
  base: number;
  increment: number;
}

export interface ThreatCheck {
  ply: number;
  expectedUci: string | null;
  expectedSan: string | null;
  answerUci: string | null;
  correct: boolean;
}

export interface CheckScore {
  asked: number;
  correct: number;
}

export interface PracticeGame {
  id: string;
  status: "playing" | "finished" | "abandoned";
  startKind: StartKind;
  startRef: string | null;
  startFen: string;
  fen: string;
  playerColor: PlayColor;
  level: number;
  opponent: string | null;
  timeControl: TimeControl;
  playerClockMs: number;
  engineClockMs: number;
  turn: "player" | "engine" | null;
  turnStartedAt: string;
  serverNow: string;
  moves: PlayMove[];
  blunderCheck: boolean;
  question: boolean;
  checks: ThreatCheck[];
  score: CheckScore;
  result: "win" | "loss" | "draw" | null;
  endReason: string | null;
  gameId: string | null;
  analysisStatus: string | null;
  createdAt: string;
  finishedAt: string | null;
}

export interface RecentPractice {
  id: string;
  gameId: string | null;
  result: "win" | "loss" | "draw" | null;
  endReason: string | null;
  level: number;
  opponent: string | null;
  startKind: StartKind;
  timeControl: string;
  score: CheckScore;
  analysisStatus: string | null;
  finishedAt: string | null;
}

export interface PracticeOverview {
  levels: number[];
  defaultLevel: number;
  rating: number | null;
  timeControls: TimeControl[];
  defaultTimeControl: string;
  current: PracticeGame | null;
  recent: RecentPractice[];
  clock: ClockProfile | null;
}

export interface StartPractice {
  kind: StartKind;
  level?: number;
  timeControl: string;
  blunderCheck: boolean;
  color?: PlayColor;
  repertoireMoveId?: string;
  courseId?: string;
  stepId?: string;
  lineId?: string;
  endgameKey?: string;
  gameId?: string;
  ply?: number;
}

export interface ThreatAnswer {
  correct: boolean;
  expectedUci: string | null;
  expectedSan: string | null;
  game: PracticeGame;
}
