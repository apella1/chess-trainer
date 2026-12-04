/** Mirrors plan/PlanDtos.kt (ADR 0035). */

export interface AreaWeight {
  area: "tactics" | "endgame" | "openings" | "clock" | string;
  /** Expected points lost per game. */
  weight: number;
}

export interface PlanItem {
  key: string;
  area: string;
  kind: "reviews" | "tactics" | "theme" | "course" | "clock" | "game_review" | "playout" | "repertoire" | string;
  title: string;
  reason: string;
  minutes: number;
  target: number;
  done: number;
  complete: boolean;
  link: string;
}

export interface PlanDay {
  day: string;
  minutes: number;
  items: number;
  completedItems: number;
  complete: boolean;
}

export interface Closure {
  id: string;
  type: string;
  closedAt: string;
  closeRate: number;
  reopenedAt: string | null;
  reopenRate: number | null;
  unseen: boolean;
}

export interface Plan {
  day: string;
  revision: number;
  minutes: number;
  minutesChoices: number[];
  modelVersion: string;
  items: PlanItem[];
  completedItems: number;
  complete: boolean;
  planStreak: number;
  week: PlanDay[];
  weights: AreaWeight[];
  closures: Closure[];
  /** Serious games waiting for a self-review (ADR 0036). */
  reviewQueue: number;
}

export interface GoalSetting {
  id: string;
  timeClass: string;
  targetRating: number;
  targetDate: string;
  startRating: number | null;
  createdAt: string;
}

export interface GoalRequest {
  timeClass: string;
  targetRating: number;
  targetDate: string;
}

export interface Forecast {
  status: "on_pace" | "behind" | "uncertain" | "not_enough_games";
  games: number;
  spanDays: number;
  currentRating: number | null;
  trendPer30Days: number | null;
  trendLow: number | null;
  trendHigh: number | null;
  projected: number | null;
  projectedLow: number | null;
  projectedHigh: number | null;
  neededPer30Days: number | null;
  daysLeft: number;
}

export interface Milestone {
  rating: number;
  tacticsRating: number;
  blundersPer100: number;
  conversionPct: number;
  current: boolean;
  reached: boolean;
}

export interface Skill {
  key: string;
  label: string;
  value: number | null;
  target: number;
  unit: string;
  higherIsBetter: boolean;
  progress: number | null;
  met: boolean | null;
  sample: string | null;
  link: string;
  linkText: string;
}

export interface Goal {
  goal: GoalSetting | null;
  timeClass: string;
  currentRating: number | null;
  forecast: Forecast | null;
  minForecastGames: number;
  minForecastSpanDays: number;
  forecastWindowDays: number;
  milestones: Milestone[];
  skills: Skill[];
}
