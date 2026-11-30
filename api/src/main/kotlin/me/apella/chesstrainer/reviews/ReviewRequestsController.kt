package me.apella.chesstrainer.reviews

import me.apella.chesstrainer.accounts.PlayerAccess
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** The signed-in account's review requests: the header's progress and notifications (ADR 0020). */
@RestController
@RequestMapping("/api/review-requests")
class ReviewRequestsController(
    private val reviewRequests: ReviewRequestService,
    private val access: PlayerAccess,
) {
    /** GET /api/review-requests — open requests and unseen finished ones, newest first. */
    @GetMapping
    fun list(): List<ReviewRequestDto> = reviewRequests.list(access.accountId())

    /** POST /api/review-requests/{id}/seen — the player opened or dismissed it. 204; 404 if not theirs. */
    @PostMapping("/{id}/seen")
    fun seen(
        @PathVariable id: UUID,
    ): ResponseEntity<Void> {
        reviewRequests.markSeen(access.accountId(), id)
        return ResponseEntity.noContent().build()
    }
}
