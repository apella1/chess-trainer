package me.apella.chesstrainer.repertoire

import java.time.Instant
import java.util.UUID

data class MoveCheckDto(
    val loss: Double,
    val bestUci: String?,
    val bestSan: String?,
    val verdict: String,
)

data class RepertoireMoveDto(
    val id: UUID,
    val positionKey: String,
    /** The position key after the move: its children's `positionKey`. */
    val afterKey: String,
    val fenBefore: String,
    val fenAfter: String,
    val uci: String,
    val san: String,
    /** `player` or `opponent`. */
    val by: String,
    /** Half-moves from the initial position to this move (1 = White's first move). */
    val ply: Int,
    val path: List<String>,
    val source: String,
    val sourceRef: String?,
    val check: MoveCheckDto?,
    val flagged: Boolean,
    val createdAt: Instant,
)

data class RepertoireDto(
    val color: String,
    val rating: Int?,
    val maxPlayerMoves: Int,
    val moves: List<RepertoireMoveDto>,
    /** Positions with a player move (drilled). */
    val positions: Int,
    val due: Int,
)

data class LineRequest(
    val color: String,
    val source: String,
    /** `manual`: moves from the initial position (SAN or UCI). */
    val moves: List<String>? = null,
    /** `course`. */
    val courseId: String? = null,
    val stepId: String? = null,
    val lineId: String? = null,
    /** `game`, `explorer`, `deviation`. */
    val gameId: UUID? = null,
    val ply: Int? = null,
    /** Save a line whose player move the engine calls a mistake. */
    val acceptFlagged: Boolean = false,
)

data class ConflictDto(
    val id: UUID,
    val san: String,
)

data class LineMoveDto(
    val uci: String,
    val san: String,
    val by: String,
    val ply: Int,
    val fenBefore: String,
    val fenAfter: String,
    /** `new`, `existing`, `conflict` (another player move is stored here) or `cut` (beyond the band's depth). */
    val status: String,
    val check: MoveCheckDto?,
    val conflictWith: ConflictDto?,
)

data class LinePreviewDto(
    val color: String,
    val source: String,
    val sourceRef: String?,
    val moves: List<LineMoveDto>,
    val maxPlayerMoves: Int,
    /** Index of the first move cut by the depth limit, or null. */
    val cutAt: Int?,
    val conflicts: Int,
    val mistakes: Int,
    val added: Int,
    val canSave: Boolean,
    val engine: String?,
)

data class SaveLineDto(
    val preview: LinePreviewDto,
    val repertoire: RepertoireDto,
)

data class DrillItemDto(
    val color: String,
    val positionKey: String,
    val fen: String,
    /** UCI moves from the initial position to [fen]. */
    val path: List<String>,
    val box: Int,
    val dueAt: Instant,
)

data class DrillDto(
    val items: List<DrillItemDto>,
    val dueCount: Int,
    val positions: Int,
)

data class DrillAnswerRequest(
    val color: String,
    val positionKey: String,
    val uci: String,
)

data class DrillProgressDto(
    val box: Int,
    val dueAt: Instant,
    val attempts: Int,
    val correct: Int,
)

data class CoursePlanDto(
    val courseId: String,
    val courseTitle: String,
    val stepId: String,
    val stepTitle: String,
    val text: String,
)

data class DrillAnswerDto(
    val correct: Boolean,
    val expectedUci: String,
    val expectedSan: String,
    val progress: DrillProgressDto,
    val plan: CoursePlanDto?,
)

data class DueRequest(
    val color: String,
    val positionKey: String,
)

data class ExpectedMoveDto(
    val uci: String,
    val san: String,
)

data class DeviationDto(
    val gameId: UUID,
    val ply: Int,
    /** `player` (left the repertoire's move) or `opponent` (an unprepared reply). */
    val by: String,
    val playedUci: String,
    val playedSan: String,
    /** The repertoire's move here (player) or the prepared replies (opponent). */
    val expected: List<ExpectedMoveDto>,
    val positionKey: String,
    val fen: String,
    /** Expected points lost (Phase 13): the player's move, or the player's reply to the opponent's move. */
    val costPoints: Double,
    val winPctLoss: Double?,
    /** Opponent deviations: the engine's best reply for the player (the next move's stored best move). */
    val bestReplyUci: String?,
    val playedAt: Instant?,
    val opponent: String?,
    val timeClass: String?,
)

data class DeviationsDto(
    val color: String,
    val windowDays: Long,
    val gamesExamined: Int,
    val deviations: List<DeviationDto>,
)
