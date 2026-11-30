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
) {
    /**
     * Get the latest review for a game. Returns null if none exists yet.
     */
    fun getLatestReview(gameId: UUID): ReviewDto? = reviewRepository.findLatestWithContent(gameId)?.toDto()

    /**
     * On-demand review request (ADR 0014), called when the game page is viewed.
     * Idempotent: queues a job only if the game has no review and no review job in progress.
     */
    @Transactional
    fun requestReview(gameId: UUID): ReviewRequestResponse {
        val game = analyzedGame(gameId)
        if (reviewRepository.findLatestWithContent(gameId) != null) {
            return ReviewRequestResponse(ReviewRequestStatus.EXISTS)
        }
        val queued = jobService.enqueueReview(game.userId, gameId, regenerate = false)
        return ReviewRequestResponse(if (queued) ReviewRequestStatus.QUEUED else ReviewRequestStatus.PENDING)
    }

    /** Explicitly ask for a new review, even if one exists (the Regenerate button). */
    @Transactional
    fun regenerateReview(gameId: UUID): ReviewRequestResponse {
        val game = analyzedGame(gameId)
        val queued = jobService.enqueueReview(game.userId, gameId, regenerate = true)
        return ReviewRequestResponse(if (queued) ReviewRequestStatus.QUEUED else ReviewRequestStatus.PENDING)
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
