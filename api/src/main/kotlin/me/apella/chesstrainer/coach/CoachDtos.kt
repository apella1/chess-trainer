package me.apella.chesstrainer.coach

import java.time.Instant
import java.util.UUID

/** A question's derived status (ADR 0022 §5), like a review request's (ADR 0020 §1). */
enum class CoachQuestionState { QUEUED, WRITING, ANSWERED, FLAGGED, FAILED }

data class CoachMessageDto(
    val id: UUID,
    /** `user` (a question) or `coach` (an answer). */
    val role: String,
    val body: String,
    val createdAt: Instant,
    /** Questions only: what became of it. */
    val status: CoachQuestionState? = null,
    /** Questions only, while queued or being written: about how long until the answer. */
    val estimateSeconds: Int? = null,
    /** Answers only: `ok`, or `flagged` when the answer failed validation (shown with a notice). */
    val validationStatus: String? = null,
)

/**
 * The account's conversation about one move ([gameId] + [ply]) or one puzzle ([puzzleId]).
 * [id] is null until the first question is asked.
 */
data class CoachThreadDto(
    val id: UUID?,
    val gameId: UUID?,
    val ply: Int?,
    val puzzleId: UUID?,
    val messages: List<CoachMessageDto>,
    /** True while the last question waits for its answer; asking again is then a 409. */
    val pending: Boolean,
)

data class AskRequest(
    val gameId: UUID? = null,
    val ply: Int? = null,
    val puzzleId: UUID? = null,
    val question: String = "",
)
