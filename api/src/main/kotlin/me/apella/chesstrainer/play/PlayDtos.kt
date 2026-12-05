package me.apella.chesstrainer.play

import me.apella.chesstrainer.diagnosis.ClockProfileDto
import java.time.Instant
import java.util.UUID

/** One move of a practice game: `by` is player, engine or book (a start line's move). */
data class PlayMoveDto(
    val uci: String,
    val san: String,
    val by: String,
    val clockMs: Long?,
    val thinkMs: Long?,
    val engine: String?,
)

data class TimeControlDto(
    val id: String,
    val label: String,
    val base: Int,
    val increment: Int,
)

/** An answered blunder check: what was threatened (null for none), the answer, and whether it was right. */
data class ThreatCheckDto(
    val ply: Int,
    val expectedUci: String?,
    val expectedSan: String?,
    val answerUci: String?,
    val correct: Boolean,
)

data class CheckScoreDto(
    val asked: Int,
    val correct: Int,
)

data class PracticeGameDto(
    val id: UUID,
    val status: String,
    val startKind: String,
    val startRef: String?,
    val startFen: String,
    val fen: String,
    val playerColor: String,
    val level: Int,
    val opponent: String?,
    val timeControl: TimeControlDto,
    val playerClockMs: Long,
    val engineClockMs: Long,
    /** Whose clock runs: player or engine; null once the game has ended. */
    val turn: String?,
    val turnStartedAt: Instant,
    val serverNow: Instant,
    val moves: List<PlayMoveDto>,
    val blunderCheck: Boolean,
    /** A blunder-check question waits for an answer (its answer is not sent). */
    val question: Boolean,
    val checks: List<ThreatCheckDto>,
    val score: CheckScoreDto,
    val result: String?,
    val endReason: String?,
    val gameId: UUID?,
    val analysisStatus: String?,
    val createdAt: Instant,
    val finishedAt: Instant?,
)

data class RecentPracticeDto(
    val id: UUID,
    val gameId: UUID?,
    val result: String?,
    val endReason: String?,
    val level: Int,
    val opponent: String?,
    val startKind: String,
    val timeControl: String,
    val score: CheckScoreDto,
    val analysisStatus: String?,
    val finishedAt: Instant?,
)

data class PracticeOverviewDto(
    val levels: List<Int>,
    val defaultLevel: Int,
    val rating: Int?,
    val timeControls: List<TimeControlDto>,
    val defaultTimeControl: String,
    val current: PracticeGameDto?,
    val recent: List<RecentPracticeDto>,
    /** The clock profile of analyzed practice games (Phase 13's diagnosis), labelled apart; null before any. */
    val clock: ClockProfileDto?,
)

/** A start (ADR 0039 §3): `kind` is start, repertoire, course, endgame or game. */
data class StartPracticeRequest(
    val kind: String = "start",
    val level: Int? = null,
    val timeControl: String = DEFAULT_TIME_CONTROL,
    val blunderCheck: Boolean = false,
    val color: String? = null,
    val repertoireMoveId: UUID? = null,
    val courseId: String? = null,
    val stepId: String? = null,
    val lineId: String? = null,
    val endgameKey: String? = null,
    val gameId: UUID? = null,
    val ply: Int? = null,
)

data class PracticeMoveRequest(
    val uci: String,
)

/** The blunder-check answer: the threatening move, or null for "no direct threat". */
data class ThreatAnswerRequest(
    val uci: String? = null,
)

data class ThreatAnswerDto(
    val correct: Boolean,
    val expectedUci: String?,
    val expectedSan: String?,
    val game: PracticeGameDto,
)
