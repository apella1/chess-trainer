package me.apella.chesstrainer.reviews

import java.time.Instant
import java.util.UUID

data class ReviewDto(
    val id: UUID,
    val gameId: UUID,
    val model: String,
    val promptVersion: String,
    val reviewText: String?,
    val reviewJson: Map<String, Any>?,
    val validationStatus: String,
    val createdAt: Instant,
)

fun ReviewEntity.toDto() =
    ReviewDto(
        id = id!!,
        gameId = gameId,
        model = model,
        promptVersion = promptVersion,
        reviewText = reviewText,
        reviewJson = reviewJson,
        validationStatus = validationStatus,
        createdAt = createdAt,
    )

/** Outcome of a review request (ADR 0014). */
enum class ReviewRequestStatus {
    /** A review with content already exists; nothing was queued. */
    EXISTS,

    /** A new on-demand review job was queued. */
    QUEUED,

    /** A review job for the game is already pending or running; nothing was queued. */
    PENDING,
}

/** A review request as the player sees it (ADR 0020). Status is derived from the job and review. */
enum class ReviewRequestState {
    QUEUED,
    WRITING,
    READY,
    FLAGGED,
    FAILED,
}

data class ReviewRequestDto(
    val id: UUID,
    val gameId: UUID,
    val opponent: String?,
    val playedAt: Instant?,
    val status: ReviewRequestState,
    val regenerate: Boolean,
    val createdAt: Instant,
    val finishedAt: Instant?,
    /** Jobs ahead of this one (queued) or 0 (writing); null when finished. */
    val queuePosition: Int?,
    /** Approximate seconds until the review is ready; null when finished. */
    val estimateSeconds: Int?,
)

data class ReviewRequestResponse(
    val status: ReviewRequestStatus,
    /** The recorded request; null when the review already exists (EXISTS). */
    val request: ReviewRequestDto? = null,
)
