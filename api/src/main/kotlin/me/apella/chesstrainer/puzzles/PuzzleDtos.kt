package me.apella.chesstrainer.puzzles

import me.apella.chesstrainer.tactics.RatingChangeDto
import me.apella.chesstrainer.tactics.TacticsRules
import java.time.Instant
import java.util.UUID
import kotlin.math.roundToInt

data class PuzzleDto(
    val id: UUID,
    val fen: String,
    val sideToMove: String,
    val solutionLength: Int,
    val themes: List<String>,
    val source: String,
    /** The game the puzzle came from (its source mistake's, or a player-made puzzle's), else null. */
    val gameId: UUID? = null,
    /** The ply of the source mistake in that game (1-based), or null. */
    val ply: Int? = null,
    /** Bundled puzzles (ADR 0024): the Lichess rating, the source page, and the license. */
    val rating: Int? = null,
    val sourceUrl: String? = null,
    val license: String? = null,
    /** The puzzle's tactics rating (ADR 0034); null for course positions and unseeded puzzles. */
    val tacticsRating: Int? = null,
    /** `generated`, or `player` for a puzzle made with Drill this (ADR 0036). */
    val origin: String = "generated",
)

data class AttemptRequest(
    /** Ignored: the server judges the attempt from [movesTried] (ADR 0023). Kept so older clients still work. */
    val solved: Boolean? = null,
    /** The moves played, in UCI. The attempt is solved when the first one is the solution's first move. */
    val movesTried: List<String> = emptyList(),
    val timeMs: Int? = null,
    val hintsUsed: Int = 0,
    /**
     * Per-puzzle limit of a timed drill. When set, the attempt counts as solved only if it was
     * solved within the limit (timeMs <= timeLimitMs). A late or untimed answer is stored as failed.
     */
    val timeLimitMs: Int? = null,
    /**
     * `move` (default): judged on the first move. `line`: calculation mode, [movesTried] is the
     * whole line with the replies, judged in full (ADR 0034 §7).
     */
    val mode: String? = null,
)

data class AttemptResponse(
    val id: UUID,
    val puzzleId: UUID,
    val solved: Boolean,
    val attemptedAt: Instant,
    /** The solution, sent once the attempt is recorded (ADR 0023). */
    val solutionUci: List<String> = emptyList(),
    val mode: String = "move",
    /** Calculation mode: `correct`, `first_move`, or `wrong`. */
    val lineResult: String? = null,
    /** Calculation mode: the first ply (0-based) where the line differs from the solution. */
    val differsAt: Int? = null,
    /** How the attempt moved the tactics rating; null when it was not rated (ADR 0034 §4). */
    val rating: RatingChangeDto? = null,
)

/** A hint: the square of the piece to move, never where it goes (ADR 0023). */
data class PuzzleHintDto(
    val puzzleId: UUID,
    val square: String,
)

data class PuzzleSolutionDto(
    val puzzleId: UUID,
    val solutionUci: List<String>,
)

fun PuzzleEntity.toDto(source: PuzzleSourceRow? = null) =
    PuzzleDto(
        id = id!!,
        fen = fen,
        sideToMove = sideToMove,
        solutionLength = solutionUci.size,
        themes = themes,
        source = this.source,
        gameId = source?.gameId,
        ply = source?.ply,
        rating = rating,
        sourceUrl = sourceUrl,
        license = license,
        tacticsRating = (tacticsRating ?: TacticsRules.seed(this.source, difficultyPrior, rating))?.roundToInt(),
        origin = origin,
    )

fun PuzzleAttemptEntity.toResponse(
    solutionUci: List<String>,
    differsAt: Int? = null,
    rating: RatingChangeDto? = null,
) = AttemptResponse(
    id = id!!,
    puzzleId = puzzleId,
    solved = solved,
    attemptedAt = attemptedAt,
    solutionUci = solutionUci,
    mode = mode,
    lineResult = lineResult,
    differsAt = differsAt,
    rating = rating,
)
