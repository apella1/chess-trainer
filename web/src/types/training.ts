import type { PuzzleDto } from "@/types/puzzles";

/** Mirrors training/TrainingDtos.kt (ADR 0024). */
export type TrainingLevel = "beginner" | "club" | "intermediate";
export type Mastery = "new" | "learning" | "mastered";

export interface CourseSummary {
  id: string;
  title: string;
  level: TrainingLevel;
  summary: string;
  stepCount: number;
  completedSteps: number;
  /** The first incomplete step, or null when the course is complete. */
  nextStepId: string | null;
  nextStepTitle: string | null;
  lastPractisedAt: string | null;
}

/** A line in movetext ("1.e4 e5 2.Nf3"); "?" marks a mistake, "?!" an inaccuracy. */
export interface CourseLine {
  id: string;
  name: string;
  moves: string;
}

export interface PracticePosition {
  id: string;
  prompt: string;
  puzzle: PuzzleDto;
  attempted: boolean;
  solved: boolean;
}

export interface CourseStep {
  id: string;
  kind: string;
  title: string;
  paragraphs: string[];
  lines: CourseLine[];
  practice: PracticePosition[];
  complete: boolean;
}

export interface Course {
  id: string;
  title: string;
  level: TrainingLevel;
  summary: string;
  license: string;
  linesSource: string;
  steps: CourseStep[];
  /** Where to resume; null when every step is complete. */
  currentStepId: string | null;
}

export interface Theme {
  id: string;
  title: string;
  level: TrainingLevel;
  description: string;
  puzzleCount: number;
  attempts: number;
  solvedRecent: number;
  recentAttempts: number;
  mastery: Mastery;
  learnNext: boolean;
  /** Mistake types from the player's games that this theme trains. */
  mistakeTypes: string[];
  ownMistakes: number;
}

export interface ThemeCatalogue {
  levels: { id: TrainingLevel; title: string }[];
  themes: Theme[];
  learnNextId: string | null;
  source: string;
  license: string;
}

export interface ThemePractice {
  theme: Theme;
  puzzles: PuzzleDto[];
  solved: number;
  total: number;
}

export interface MasterGame {
  gameId: string;
  white: string;
  black: string;
  event: string | null;
  year: string | null;
  result: string | null;
  level: TrainingLevel | null;
  theme: string | null;
  sourceUrl: string | null;
  license: string | null;
  analysisStatus: string;
}

/** Today's suggestion: continue a course, else the learn-next theme. */
export interface TrainingToday {
  kind: "course" | "theme" | null;
  courseId: string | null;
  courseTitle: string | null;
  stepId: string | null;
  stepTitle: string | null;
  stepNumber: number | null;
  stepCount: number | null;
  themeId: string | null;
  themeTitle: string | null;
  themeLevel: TrainingLevel | null;
}
