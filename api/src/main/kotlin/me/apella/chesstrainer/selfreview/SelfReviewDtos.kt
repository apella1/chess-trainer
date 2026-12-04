package me.apella.chesstrainer.selfreview

import me.apella.chesstrainer.games.GameSummaryDto
import java.time.Instant
import java.util.UUID

/** A game's turning points from one analysis run (ADR 0036 §1). */
data class TurningPointsDto(
    val runId: UUID,
    val version: String,
    val points: List<TurningPoint>,
)

/** One moment the player marked, with an optional better move they propose (UCI). */
data class SelfReviewMark(
    val ply: Int,
    val proposedUci: String? = null,
)

data class SelfReviewRequest(
    val marks: List<SelfReviewMark> = emptyList(),
)

/** A turning point after the reveal: whether one of the player's marks found it. */
data class ScoredTurningPoint(
    val point: TurningPoint,
    val found: Boolean,
    /** The marked ply that found it. */
    val foundBy: Int? = null,
)

/**
 * The engine's verdict on a proposed move (ADR 0036 §2). [verdict] is `best`, `good`,
 * `inaccuracy`, `mistake`, `blunder`, or `unchecked` (not among the stored engine lines). For an
 * unchecked move, [atLeastLoss] is a lower bound on its loss when the stored lines give one.
 */
data class ProposalVerdict(
    val uci: String,
    val verdict: String,
    val loss: Double? = null,
    val atLeastLoss: Double? = null,
    val bestUci: String?,
)

/** One mark after the reveal, with the engine's view of the move played there. */
data class MarkResult(
    val ply: Int,
    val san: String,
    val color: String,
    val ownMove: Boolean,
    /** The turning point this mark is within the match window of, if any. */
    val turningPointPly: Int? = null,
    val playedClassification: String?,
    val playedLoss: Double?,
    val bestUci: String?,
    val proposal: ProposalVerdict? = null,
)

/** What is stored in `self_reviews.result`. */
data class SelfReviewResult(
    val turningPoints: List<ScoredTurningPoint>,
    val marks: List<MarkResult>,
)

data class SelfReviewDto(
    val id: UUID,
    val gameId: UUID,
    val runId: UUID?,
    val turningPointsVersion: String,
    val createdAt: Instant,
    val found: Int,
    val total: Int,
    val turningPoints: List<ScoredTurningPoint>,
    val marks: List<MarkResult>,
    /** The analysis run changed since this attempt: a new self-review can be made. */
    val stale: Boolean,
)

/** The account's self-review of a game, or none yet. Never carries turning points before a submit. */
data class SelfReviewStateDto(
    val canReview: Boolean,
    /** Why the game cannot be self-reviewed, when [canReview] is false. */
    val reason: String? = null,
    val attempt: SelfReviewDto? = null,
)

data class DrillRequest(
    val ply: Int,
)

/** The result of Drill this (ADR 0036 §3). */
data class DrillDto(
    val puzzleId: UUID,
    /** False when an active own puzzle of the same position already existed and was reused. */
    val created: Boolean,
    val solutionUci: String,
    /** True when the best move beats the second line by at least [CLEAR_BEST_GAP] points. */
    val clearBest: Boolean,
    /** Win-percentage gap from the best move to the engine's second line; null with one line. */
    val gapToSecond: Double?,
    val themes: List<String>,
)

data class ReviewQueueItemDto(
    val game: GameSummaryDto,
    val turningPoints: Int,
)
