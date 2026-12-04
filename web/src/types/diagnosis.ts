/** Mirrors the API's diagnosis DTOs (ADR 0033). */

export interface CostEvidence {
  gameId: string;
  ply: number;
  playedAt: string | null;
  opponent: string | null;
  pointsLost: number;
}

/** A mistake type, phase, or opening family and what it cost in the window. */
export interface CostGroup {
  key: string;
  mistakes: number;
  games: number;
  pointsLost: number;
  pointsPerGame: number;
  resultTurningGames: number;
  evidence: CostEvidence[];
}

export interface PhaseSeconds {
  opening: number | null;
  middlegame: number | null;
  endgame: number | null;
}

export interface ClockProfile {
  games: number;
  excludedGames: number;
  moves: number;
  medianSecondsPerMove: PhaseSeconds;
  timeTroubleMovesPct: number | null;
  timeTroublePointsPerGame: number;
  lossesOnTime: number;
  lossesInTimeTrouble: number;
  losses: number;
}

export interface Conversion {
  winningGames: number;
  converted: number;
  conversionPct: number | null;
  losingGames: number;
  saved: number;
  savePct: number | null;
}

export interface Diagnosis {
  username: string;
  /** `serious` (rapid and daily) or `all` (too few serious games). */
  scope: "serious" | "all";
  games: number;
  classifierVersion: string | null;
  modelVersion: string;
  byType: CostGroup[];
  byPhase: CostGroup[];
  byOpening: CostGroup[];
  clock: ClockProfile;
  conversion: Conversion;
  /** Own evaluated moves losing 15+ win-percentage points (ADR 0035 §7). */
  blunders: BlunderRate;
}

export interface BlunderRate {
  moves: number;
  blunders: number;
  ratePerHundred: number | null;
}

export interface RatingPoint {
  playedAt: string;
  timeClass: string;
  rating: number;
}

export interface AccuracyPoint {
  gameId: string;
  playedAt: string;
  timeClass: string | null;
  avgLossPct: number;
}

export interface ConversionMonth {
  month: string;
  winningGames: number;
  converted: number;
  losingGames: number;
  saved: number;
}

export interface Trends {
  ratings: RatingPoint[];
  accuracy: AccuracyPoint[];
  conversionByMonth: ConversionMonth[];
}

export interface ReportCost {
  key: string;
  pointsPerGame: number;
  resultTurningGames: number;
  previousPointsPerGame: number | null;
  movement: "new" | "worse" | "better" | "same";
}

export interface ReportRating {
  timeClass: string;
  games: number;
  from: number | null;
  to: number | null;
  change: number | null;
}

export interface ReportPriority {
  type: string;
  pointsPerGame: number;
  themeId: string | null;
  themeTitle: string | null;
}

export interface WeeklyReportPayload {
  scope: "serious" | "all";
  windowGames: number;
  gamesByTimeClass: Record<string, number>;
  ratings: ReportRating[];
  topCosts: ReportCost[];
  practice: { attempts: number; solved: number };
  conversion: Conversion;
  timeTroubleMovesPct: number | null;
  priorities: ReportPriority[];
  /** Serious games reviewed and self-reviews in the period (ADR 0036); absent in earlier reports. */
  review?: ReviewStats | null;
}

export interface ReviewStats {
  seriousGames: number;
  seriousReviewed: number;
  selfReviews: number;
  turningPointsFound: number;
  turningPointsTotal: number;
}

export interface WeeklyReportSummary {
  id: string;
  kind: "weekly" | "on_demand";
  periodStart: string;
  periodEnd: string;
  createdAt: string;
  seen: boolean;
  games: number;
  topCost: string | null;
}

export interface WeeklyReport {
  id: string;
  kind: "weekly" | "on_demand";
  periodStart: string;
  periodEnd: string;
  createdAt: string;
  seen: boolean;
  modelVersion: string;
  classifierVersion: string | null;
  report: WeeklyReportPayload;
}
