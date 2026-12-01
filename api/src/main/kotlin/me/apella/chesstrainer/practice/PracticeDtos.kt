package me.apella.chesstrainer.practice

import me.apella.chesstrainer.puzzles.CalibrationDto
import me.apella.chesstrainer.puzzles.PuzzleDto
import java.time.Instant
import java.util.UUID

/**
 * Today's practice queue. [puzzles] holds the same puzzles as [puzzleIds], in the same order
 * (due reviews first), so the session runner needs no per-puzzle fetch.
 */
data class DailyQueueResponse(
    val username: String,
    val puzzleIds: List<UUID>,
    val puzzles: List<PuzzleDto>,
    val dueReviews: Int,
    val newPuzzles: Int,
    /** Mistake types the queue was limited to; empty when unfocused. */
    val focusTypes: List<String>,
    /** Source-mistake tag the queue was limited to (for example `time_pressure`), or null. */
    val tag: String?,
    /** Game the queue was limited to ("train this game's mistakes"), or null. */
    val gameId: UUID?,
    /** Attempted, active puzzles in each Leitner box 1–5 (always five entries). */
    val boxes: List<BoxCount>,
    /** Consecutive UTC days, ending today or yesterday, with a recorded session. */
    val streakDays: Int,
    /** Difficulty calibration that ordered the new puzzles (ADR 0015). */
    val calibration: CalibrationDto,
    /** Types that got extra new puzzles because they persist or are hard (ADR 0026 §5); empty otherwise. */
    val priorityTypes: List<String> = emptyList(),
)

data class BoxCount(
    val box: Int,
    val count: Long,
)

data class RecordSessionRequest(
    val puzzlesTotal: Int,
    val puzzlesSolved: Int,
    val focusTypes: List<String> = emptyList(),
    val durationMs: Long? = null,
)

data class PracticeSessionDto(
    val id: UUID,
    val startedAt: Instant,
    val finishedAt: Instant?,
    val puzzlesTotal: Int,
    val puzzlesSolved: Int,
    val focusTypes: List<String>,
    val durationMs: Long?,
    val successRate: Double?,
)

fun PracticeSessionEntity.toDto() =
    PracticeSessionDto(
        id = id!!,
        startedAt = startedAt,
        finishedAt = finishedAt,
        puzzlesTotal = puzzlesTotal,
        puzzlesSolved = puzzlesSolved,
        focusTypes = focusTypes,
        durationMs = durationMs,
        successRate =
            if (puzzlesTotal > 0) {
                Math.round(puzzlesSolved * 100.0 / puzzlesTotal * 10) / 10.0
            } else {
                null
            },
    )
