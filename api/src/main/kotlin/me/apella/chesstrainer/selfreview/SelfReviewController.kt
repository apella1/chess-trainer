package me.apella.chesstrainer.selfreview

import me.apella.chesstrainer.accounts.PlayerAccess
import me.apella.chesstrainer.common.PagedResponse
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** Review-it-yourself, Drill this and the review queue (ADR 0036). Thin: SelfReviewService decides. */
@RestController
class SelfReviewController(
    private val service: SelfReviewService,
    private val access: PlayerAccess,
) {
    @GetMapping("/api/games/{id}/self-review")
    fun state(
        @PathVariable id: UUID,
    ): SelfReviewStateDto {
        access.requireGame(id)
        return service.state(id, access.trainer())
    }

    @PostMapping("/api/games/{id}/self-review")
    fun submit(
        @PathVariable id: UUID,
        @RequestBody request: SelfReviewRequest,
    ): SelfReviewDto {
        access.requireGame(id)
        return service.submit(id, access.trainer(), request)
    }

    @PostMapping("/api/games/{id}/drills")
    fun drill(
        @PathVariable id: UUID,
        @RequestBody request: DrillRequest,
    ): DrillDto {
        access.requireGame(id)
        return service.drill(id, access.trainer(), request.ply)
    }

    @GetMapping("/api/review-queue")
    fun queue(
        @RequestParam(defaultValue = "0") page: Int,
        @RequestParam(defaultValue = "20") size: Int,
    ): PagedResponse<ReviewQueueItemDto> = service.queue(access.trainer(), page, size)
}
