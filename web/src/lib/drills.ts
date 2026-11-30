/** Timed drills (Phase 6b). */

/** Per-puzzle time limit. The API also enforces it (`timeLimitMs` on the attempt). */
export const DRILL_TIME_LIMIT_MS = 20_000;

/** Mistake tag for moves made under time pressure (`chess_analysis.md`). */
export const TIME_PRESSURE_TAG = "time_pressure";

/** Calibration target band, matching the API's BAND_LOW and BAND_HIGH (ADR 0015). */
export const CALIBRATION_BAND = { low: 0.7, high: 0.8 } as const;
