package me.apella.chesstrainer.reviews

import me.apella.chesstrainer.accounts.PlayerAccess
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/**
 * Thin HTTP layer. All business logic is in ReviewService.
 */
@RestController
@RequestMapping("/api/games/{gameId}/review")
class ReviewsController(
    private val reviewService: ReviewService,
    private val access: PlayerAccess,
) {
    /**
     * GET /api/games/{gameId}/review — latest stored review.
     * Returns 204 if no review exists yet.
     */
    @GetMapping
    fun getReview(
        @PathVariable gameId: UUID,
    ): ResponseEntity<ReviewDto> {
        access.requireLinkedGame(gameId)
        val review = reviewService.getLatestReview(gameId)
        return if (review != null) {
            ResponseEntity.ok(review)
        } else {
            ResponseEntity.noContent().build()
        }
    }

    /**
     * POST /api/games/{gameId}/review — request the review explicitly (ADR 0014, ADR 0020).
     * 200 with status EXISTS if a review exists; otherwise 202 with QUEUED or PENDING.
     */
    @PostMapping
    fun requestReview(
        @PathVariable gameId: UUID,
    ): ResponseEntity<ReviewRequestResponse> {
        access.requireLinkedGame(gameId)
        return accepted(reviewService.requestReview(access.accountId(), gameId))
    }

    /**
     * POST /api/games/{gameId}/review/regenerate — ask for a new review even if one exists.
     * 202 with status QUEUED, or PENDING if a review job is already in progress.
     */
    @PostMapping("/regenerate")
    fun regenerateReview(
        @PathVariable gameId: UUID,
    ): ResponseEntity<ReviewRequestResponse> {
        access.requireLinkedGame(gameId)
        return accepted(reviewService.regenerateReview(access.accountId(), gameId))
    }

    private fun accepted(response: ReviewRequestResponse) =
        ResponseEntity
            .status(if (response.status == ReviewRequestStatus.EXISTS) HttpStatus.OK else HttpStatus.ACCEPTED)
            .body(response)
}
