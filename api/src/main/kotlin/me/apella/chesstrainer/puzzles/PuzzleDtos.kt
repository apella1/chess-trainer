package me.apella.chesstrainer.puzzles

import java.time.Instant
import java.util.UUID

data class PuzzleDto(
    val id: UUID,
    val fen: String,
    val sideToMove: String,
    val solutionLength: Int,
    val themes: List<String>,
    val source: String,
    /** The game the puzzle came from, or null when it has no source mistake. */
    val gameId: UUID? = null,
    /** The ply of the source mistake in that game (1-based), or null. */
    val ply: Int? = null,
)

data class AttemptRequest(
    val solved: Boolean,
    val movesTried: List<String> = emptyList(),
    val timeMs: Int? = null,
    val hintsUsed: Int = 0,
    /**
     * Per-puzzle limit of a timed drill. When set, the attempt counts as solved only if it was
     * solved within the limit (timeMs <= timeLimitMs). A late or untimed answer is stored as failed.
     */
    val timeLimitMs: Int? = null,
)

data class AttemptResponse(
    val id: UUID,
    val puzzleId: UUID,
    val solved: Boolean,
    val attemptedAt: Instant,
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
    )

fun PuzzleAttemptEntity.toResponse() =
    AttemptResponse(
        id = id!!,
        puzzleId = puzzleId,
        solved = solved,
        attemptedAt = attemptedAt,
    )
