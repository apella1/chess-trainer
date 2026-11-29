export interface SeverityBreakdown {
  blunders: number;
  mistakes: number;
  inaccuracies: number;
}

export interface WeaknessEntry {
  type: string;
  count: number;
  ratePerHundred: number;
  frequencyPct: number;
  phases: Record<string, number>;
  severity: SeverityBreakdown;
}

export interface WeaknessesResponse {
  username: string;
  totalUserMoves: number;
  analyzedGames: number;
  weaknesses: WeaknessEntry[];
}

export interface TrendPoint {
  period: string;
  type: string;
  count: number;
  totalMoves: number;
  ratePerHundred: number;
}

export interface TrendsResponse {
  username: string;
  periods: number;
  trends: TrendPoint[];
}
