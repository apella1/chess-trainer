package me.apella.chesstrainer.diagnosis

import java.util.UUID

/** A move behind a cost: open it with `/games/{gameId}?ply={ply}`. [playedAt] is ISO-8601. */
data class CostEvidenceDto(
    val gameId: UUID,
    val ply: Int,
    val playedAt: String?,
    val opponent: String?,
    val pointsLost: Double,
)

/**
 * One group of the player's mistakes (a mistake type, a phase, or an opening family) and what it
 * cost in the window (ADR 0033 §1): [pointsLost] expected points in total, [pointsPerGame] over the
 * window's games, and [resultTurningGames] games whose result it turned.
 */
data class CostGroupDto(
    val key: String,
    val mistakes: Int,
    val games: Int,
    val pointsLost: Double,
    val pointsPerGame: Double,
    val resultTurningGames: Int,
    val evidence: List<CostEvidenceDto>,
)

/** Seconds per move by phase; null when no move of that phase had a usable clock. */
data class PhaseSecondsDto(
    val opening: Double?,
    val middlegame: Double?,
    val endgame: Double?,
)

/** How the player uses the clock (ADR 0033 §3). Shares are percentages, null with no data. */
data class ClockProfileDto(
    val games: Int,
    val excludedGames: Int,
    val moves: Int,
    val medianSecondsPerMove: PhaseSecondsDto,
    val timeTroubleMovesPct: Double?,
    val timeTroublePointsPerGame: Double,
    val lossesOnTime: Int,
    val lossesInTimeTrouble: Int,
    val losses: Int,
)

/** Won positions converted and lost positions saved (ADR 0033 §4). Rates are percentages. */
data class ConversionDto(
    val winningGames: Int,
    val converted: Int,
    val conversionPct: Double?,
    val losingGames: Int,
    val saved: Int,
    val savePct: Double?,
)

/**
 * What is costing the player the most rating (ADR 0033). [scope] is `serious` (rapid and daily) or
 * `all` (fewer than the minimum serious games). Groups are ranked by points lost per game.
 */
data class DiagnosisDto(
    val username: String,
    val scope: String,
    val games: Int,
    val classifierVersion: String?,
    val modelVersion: String,
    val byType: List<CostGroupDto>,
    val byPhase: List<CostGroupDto>,
    val byOpening: List<CostGroupDto>,
    val clock: ClockProfileDto,
    val conversion: ConversionDto,
    /** Own moves with an evaluation in the window, and those losing [BLUNDER_PCT] or more (ADR 0035 §6). */
    val blunders: BlunderRateDto = BlunderRateDto(0, 0, null),
)

data class BlunderRateDto(
    val moves: Int,
    val blunders: Int,
    /** Per 100 evaluated own moves; null with no moves. */
    val ratePerHundred: Double?,
)

data class RatingPointDto(
    val playedAt: String,
    val timeClass: String,
    val rating: Int,
)

/** [avgLossPct]: mean win-percentage loss per own move (0 = every move kept the evaluation). */
data class AccuracyPointDto(
    val gameId: UUID,
    val playedAt: String,
    val timeClass: String?,
    val avgLossPct: Double,
)

data class ConversionMonthDto(
    val month: String,
    val winningGames: Int,
    val converted: Int,
    val losingGames: Int,
    val saved: Int,
)

data class TrendsDto(
    val ratings: List<RatingPointDto>,
    val accuracy: List<AccuracyPointDto>,
    val conversionByMonth: List<ConversionMonthDto>,
)
