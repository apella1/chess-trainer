/** Mirrors explorer/ExplorerDtos.kt (GET /api/explorer, ADR 0030). */
export interface ExplorerReport {
  bandMin: number;
  /** Exclusive. */
  bandMax: number;
  classifierVersion: string | null;
  gameSides: number;
  otherSourceGames: number;
  minGames: number;
  minRepeats: number;
  openingPlies: number;
  families: OpeningFamily[];
}

export interface OpeningFamily {
  name: string;
  gameSides: number;
  moves: number;
  mistakes: number;
  mistakesPer100: number;
  variations: OpeningVariation[];
  commonMistakes: CommonMistake[];
}

export interface OpeningVariation {
  name: string;
  gameSides: number;
  moves: number;
  mistakes: number;
  mistakesPer100: number;
}

export interface CommonMistake {
  fen: string;
  ply: number;
  san: string;
  uci: string;
  bestUci: string | null;
  times: number;
  reached: number;
  avgWinPctLoss: number;
  exampleGameId: string;
}
