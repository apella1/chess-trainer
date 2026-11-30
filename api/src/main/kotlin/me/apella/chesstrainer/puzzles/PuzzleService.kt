package me.apella.chesstrainer.puzzles

import me.apella.chesstrainer.common.NotFoundException
import me.apella.chesstrainer.practice.PracticeService
import me.apella.chesstrainer.users.UserService
import org.springframework.context.annotation.Lazy
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.util.UUID

/**
 * Business logic for puzzle retrieval and attempt recording.
 */
@Service
class PuzzleService(
    private val puzzleRepository: PuzzleRepository,
    private val attemptRepository: PuzzleAttemptRepository,
    private val userService: UserService,
    private val calibrator: DifficultyCalibrator,
    @Lazy private val practiceService: PracticeService,
) {
    /**
     * Get the next unsolved puzzle for a user, chosen by difficulty calibration (ADR 0015).
     * Returns null if no more puzzles available.
     */
    fun getNextPuzzle(
        username: String,
        theme: String? = null,
    ): PuzzleDto? {
        val user = userService.findByUsername(username) ?: return null
        val userId = user.id!!
        return puzzleRepository
            .findNewCalibrated(userId, calibrator.forUser(userId), limit = 1, types = listOfNotNull(theme))
            .let { puzzleRepository.toDtos(it) }
            .firstOrNull()
    }

    fun getThemes(username: String): List<String> {
        val user = userService.findByUsername(username) ?: return emptyList()
        return puzzleRepository.findThemesByUserId(user.id!!)
    }

    /**
     * Get the solution for a puzzle (for refutation display after solving).
     */
    fun getSolution(puzzleId: UUID): PuzzleSolutionDto {
        val puzzle =
            puzzleRepository
                .findById(puzzleId)
                .orElseThrow { NotFoundException("Puzzle $puzzleId not found") }
        return PuzzleSolutionDto(puzzleId, puzzle.solutionUci)
    }

    /**
     * Record a puzzle attempt and update the Leitner schedule.
     * Repeat attempts are expected (spaced-repetition re-reviews): every attempt is kept as
     * history, and each one moves the schedule (F16).
     */
    @Transactional
    fun recordAttempt(
        puzzleId: UUID,
        username: String,
        request: AttemptRequest,
    ): AttemptResponse {
        val user =
            userService.findByUsername(username)
                ?: throw NotFoundException("User $username not found")

        if (!puzzleRepository.existsById(puzzleId)) {
            throw NotFoundException("Puzzle $puzzleId not found")
        }

        require(request.timeLimitMs == null || request.timeLimitMs > 0) { "timeLimitMs must be positive" }
        require(request.timeMs == null || request.timeMs >= 0) { "timeMs must not be negative" }
        // Timed drills: the server, not the client clock, decides whether the answer was in time.
        val inTime = request.timeLimitMs == null || (request.timeMs != null && request.timeMs <= request.timeLimitMs)
        val solved = request.solved && inTime

        val attempt =
            PuzzleAttemptEntity(
                puzzleId = puzzleId,
                userId = user.id!!,
                solved = solved,
                movesTried = request.movesTried,
                timeMs = request.timeMs,
                hintsUsed = request.hintsUsed,
            )

        val saved = attemptRepository.save(attempt)

        // Update Leitner schedule
        practiceService.updateSchedule(puzzleId, user.id!!, solved)

        return saved.toResponse()
    }
}
