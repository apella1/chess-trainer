package me.apella.chesstrainer.puzzles

import me.apella.chesstrainer.tactics.MIN_RATED_ATTEMPTS
import me.apella.chesstrainer.tactics.RatingTarget
import org.springframework.data.domain.PageRequest
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Service
import java.util.UUID

/*
 * Difficulty calibration (ADR 0015, Phase 6b). Keeps practice near a 70–80% success rate by
 * ordering new puzzles by their distance from a target difficulty.
 */

/** Number of most recent attempts the success rate and level are computed over. */
const val CALIBRATION_WINDOW = 20

/** Below this many attempts there is no calibration (newest puzzles first, as before). */
const val CALIBRATION_MIN_ATTEMPTS = 5

/** Success below this rate makes the target easier. */
const val BAND_LOW = 0.70

/** Success above this rate makes the target harder. */
const val BAND_HIGH = 0.80

/** How far the target moves from the recent level when outside the band. */
const val DIFFICULTY_STEP = 0.10

/** Weight of the engine prior, in pseudo-attempts, against the user's attempts on a type. */
const val BLEND_PSEUDO_ATTEMPTS = 10.0

/** Prior for puzzles the worker has not scored yet. */
const val DEFAULT_PRIOR = 0.5

/**
 * Effective difficulty of a puzzle for this user: the engine prior counted as
 * [BLEND_PSEUDO_ATTEMPTS] attempts, blended with the user's failures on the puzzle's mistake
 * type. Equals the prior with no attempts and moves to the failure rate as attempts grow.
 * Must match the SQL in [PuzzleRepository.findNewPuzzles].
 */
fun effectiveDifficulty(
    prior: Double?,
    typeAttempts: Long,
    typeFailures: Long,
): Double = ((prior ?: DEFAULT_PRIOR) * BLEND_PSEUDO_ATTEMPTS + typeFailures) / (BLEND_PSEUDO_ATTEMPTS + typeAttempts)

/** One recent attempt: its result and the attempted puzzle's effective difficulty. */
data class RecentAttempt(
    val solved: Boolean,
    val difficulty: Double,
)

/** Calibration state, also returned to the web app for display. */
data class CalibrationDto(
    /** Attempts in the window (up to [CALIBRATION_WINDOW]). */
    val recentAttempts: Int,
    /** Success rate in the window, 0–1; null with no attempts. */
    val recentSuccessRate: Double?,
    /** Mean effective difficulty of the window's puzzles; null below the minimum. */
    val level: Double?,
    /** Difficulty new puzzles are ordered toward; null when not calibrating. */
    val targetDifficulty: Double?,
)

/** Applies the band rule to the recent attempts (newest first, at most the window). */
fun calibrate(recent: List<RecentAttempt>): CalibrationDto {
    val window = recent.take(CALIBRATION_WINDOW)
    val rate = if (window.isEmpty()) null else window.count { it.solved }.toDouble() / window.size
    if (window.size < CALIBRATION_MIN_ATTEMPTS || rate == null) {
        return CalibrationDto(window.size, rate, null, null)
    }
    val level = window.map { it.difficulty }.average()
    val target =
        when {
            rate < BAND_LOW -> level - DIFFICULTY_STEP
            rate > BAND_HIGH -> level + DIFFICULTY_STEP
            else -> level
        }.coerceIn(0.0, 1.0)
    return CalibrationDto(window.size, rate, level, target)
}

/** Reads the user's recent attempts and computes their calibration. */
@Service
class DifficultyCalibrator(
    private val jdbcTemplate: JdbcTemplate,
) {
    /** Calibration follows the trainer (the account) across every player it trains on. */
    fun forAccount(accountId: UUID): CalibrationDto {
        val recent =
            jdbcTemplate.query(
                """
                WITH type_stats AS (
                    SELECT p.themes->>0 AS type,
                           count(*) AS attempts,
                           count(*) FILTER (WHERE NOT a.solved) AS failures
                    FROM puzzle_attempts a JOIN puzzles p ON p.id = a.puzzle_id
                    WHERE a.account_id = ? AND p.source = 'own_game'
                    GROUP BY p.themes->>0
                )
                SELECT a.solved, p.difficulty_prior,
                       COALESCE(ts.attempts, 0) AS type_attempts,
                       COALESCE(ts.failures, 0) AS type_failures
                FROM puzzle_attempts a
                JOIN puzzles p ON p.id = a.puzzle_id
                LEFT JOIN type_stats ts ON ts.type = p.themes->>0
                WHERE a.account_id = ? AND p.source = 'own_game'  -- bundled puzzles never calibrate (ADR 0024)
                ORDER BY a.attempted_at DESC
                LIMIT ?
                """,
                { rs, _ ->
                    val prior = rs.getDouble("difficulty_prior").takeUnless { rs.wasNull() }
                    RecentAttempt(
                        solved = rs.getBoolean("solved"),
                        difficulty = effectiveDifficulty(prior, rs.getLong("type_attempts"), rs.getLong("type_failures")),
                    )
                },
                accountId,
                accountId,
                CALIBRATION_WINDOW,
            )
        return calibrate(recent)
    }
}

/**
 * New puzzles ordered by the user's calibration. [types] empty means any type. [tag] limits to
 * puzzles whose source mistake carries that tag (for example `time_pressure`). With a [rating]
 * target (ADR 0034 §6), they are ordered by distance from the player's motif rating instead.
 */
fun PuzzleRepository.findNewCalibrated(
    accountId: UUID,
    playerId: UUID,
    calibration: CalibrationDto,
    limit: Int,
    types: List<String> = emptyList(),
    tag: String? = null,
    gameId: UUID? = null,
    rating: RatingTarget? = null,
): List<PuzzleEntity> =
    findNewPuzzles(
        accountId = accountId,
        playerId = playerId,
        anyType = types.isEmpty(),
        // An empty IN () list is invalid SQL; the placeholder is ignored when anyType is true.
        types = types.ifEmpty { listOf("") },
        tag = tag,
        gameId = gameId,
        calibrate = calibration.targetDifficulty != null,
        rated = rating != null,
        overall = rating?.overall ?: 0.0,
        offset = rating?.offset ?: 0.0,
        minMotif = MIN_RATED_ATTEMPTS,
        target = calibration.targetDifficulty ?: 0.0,
        k = BLEND_PSEUDO_ATTEMPTS,
        defaultPrior = DEFAULT_PRIOR,
        pageable = PageRequest.of(0, limit),
    )
