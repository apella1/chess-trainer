package me.apella.chesstrainer.reviews

import me.apella.chesstrainer.common.ConflictException
import me.apella.chesstrainer.common.NotFoundException
import me.apella.chesstrainer.games.GameRepository
import me.apella.chesstrainer.jobs.JobService
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.util.UUID

@Service
class ReviewService(
    private val reviewRepository: ReviewRepository,
    private val gameRepository: GameRepository,
    private val jobService: JobService,
    private val reviewRequests: ReviewRequestService,
) {
    /**
     * Get the latest review for a game. Returns null if none exists yet.
     */
    fun getLatestReview(gameId: UUID): ReviewDto? = reviewRepository.findLatestWithContent(gameId)?.toDto()

    /**
     * Explicit review request (ADR 0014, ADR 0020) from the game page's button or the training
     * bridge. Idempotent: queues a job only if the game has no review and none is in progress,
     * and records the account's request so it can be followed and announced.
     */
    @Transactional
    fun requestReview(
        accountId: UUID,
        gameId: UUID,
    ): ReviewRequestResponse {
        val game = analyzedGame(gameId)
        if (reviewRepository.findLatestWithContent(gameId) != null) {
            return ReviewRequestResponse(ReviewRequestStatus.EXISTS)
        }
        return enqueue(accountId, game.userId, gameId, regenerate = false)
    }

    /** Explicitly ask for a new review, even if one exists (the Regenerate button). */
    @Transactional
    fun regenerateReview(
        accountId: UUID,
        gameId: UUID,
    ): ReviewRequestResponse {
        val game = analyzedGame(gameId)
        return enqueue(accountId, game.userId, gameId, regenerate = true)
    }

    private fun enqueue(
        accountId: UUID,
        userId: UUID,
        gameId: UUID,
        regenerate: Boolean,
    ): ReviewRequestResponse {
        val job = jobService.enqueueReview(userId, gameId, regenerate)
        val request = reviewRequests.record(accountId, gameId, job.jobId, regenerate)
        return ReviewRequestResponse(if (job.queued) ReviewRequestStatus.QUEUED else ReviewRequestStatus.PENDING, request)
    }

    private fun analyzedGame(gameId: UUID) =
        gameRepository
            .findById(gameId)
            .orElseThrow { NotFoundException("Game $gameId not found") }
            .also {
                if (it.analysisStatus != "done") {
                    throw ConflictException("Game $gameId has not been analyzed yet")
                }
            }
}
