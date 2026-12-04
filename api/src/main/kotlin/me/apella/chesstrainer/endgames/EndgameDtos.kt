package me.apella.chesstrainer.endgames

import java.time.Instant
import java.util.UUID

/** One account's progress on one position (endgame_schedule). */
data class PositionProgressDto(
    val box: Int,
    val dueAt: Instant,
    val due: Boolean,
    val lastResult: String?,
    val attempts: Int,
    val successes: Int,
    /** A success at any time (ADR 0037 §5). */
    val learned: Boolean,
)

data class EndgamePositionDto(
    val key: String,
    val id: String,
    val title: String,
    val prompt: String,
    val fen: String,
    val goal: String,
    val moveLimit: Int,
    val keyMoveSan: String,
    val progress: PositionProgressDto?,
)

data class EndgameLessonDto(
    val id: String,
    val title: String,
    val summary: String,
    val paragraphs: List<String>,
    val positions: List<EndgamePositionDto>,
    val learned: Int,
)

/** A position that failed and is due again. */
data class DuePositionDto(
    val key: String,
    val source: String,
    val title: String,
    val goal: String,
    val dueAt: Instant,
    val gameId: UUID?,
)

data class EndgamesDto(
    val lessons: List<EndgameLessonDto>,
    val due: List<DuePositionDto>,
    val learned: Int,
    val total: Int,
)

/** A Convert it / Save it position from one of the player's own games (ADR 0037 §3). */
data class ConversionPositionDto(
    val key: String,
    val gameId: UUID,
    val ply: Int,
    /** `convert` (goal `win`) or `save` (goal `draw`). */
    val kind: String,
    val goal: String,
    val moveLimit: Int,
    val fen: String,
    val playedSan: String,
    val playerWinPctBefore: Double,
    val playerWinPctAfter: Double,
    val playedAt: Instant?,
    val timeClass: String?,
    val opponent: String?,
    val result: String?,
    val progress: PositionProgressDto?,
)

data class ConversionsDto(
    val positions: List<ConversionPositionDto>,
    val windowDays: Long,
)

data class PlayoutMoveDto(
    val uci: String,
    val san: String,
    /** `player` or `engine`. */
    val by: String,
    /** The position after the move. */
    val fen: String,
    /** The player's win percentage after their move (engine facts); null for engine moves. */
    val playerWinPct: Double? = null,
)

data class AttemptDto(
    val id: UUID,
    val positionKey: String,
    val source: String,
    val title: String,
    val prompt: String,
    val gameId: UUID?,
    val ply: Int?,
    val startFen: String,
    val fen: String,
    val playerColor: String,
    val goal: String,
    val moveLimit: Int,
    val playerMoves: Int,
    val moves: List<PlayoutMoveDto>,
    val status: String,
    val endReason: String?,
    val engine: String?,
    val depth: Int?,
    val createdAt: Instant,
    val finishedAt: Instant?,
    /** The schedule after this attempt ended (null while playing). */
    val progress: PositionProgressDto?,
)

data class StartAttemptRequest(
    val positionKey: String,
)

data class PlayoutMoveRequest(
    val uci: String,
)
