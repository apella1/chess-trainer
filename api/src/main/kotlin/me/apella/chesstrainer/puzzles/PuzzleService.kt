package me.apella.chesstrainer.puzzles

import me.apella.chesstrainer.accounts.Trainer
import me.apella.chesstrainer.common.ConflictException
import me.apella.chesstrainer.common.NotFoundException
import me.apella.chesstrainer.practice.PracticeService
import org.springframework.context.annotation.Lazy
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.util.UUID

/** Puzzles generated from the player's own games; the only ones in Train, sessions, and statistics. */
const val OWN_GAME_SOURCE = "own_game"

/**
 * Business logic for puzzle retrieval and attempt recording.
 */
@Service
class PuzzleService(
    private val puzzleRepository: PuzzleRepository,
    private val attemptRepository: PuzzleAttemptRepository,
    private val calibrator: DifficultyCalibrator,
    @Lazy private val practiceService: PracticeService,
) {
    /**
     * Get the next unsolved puzzle for a user, chosen by difficulty calibration (ADR 0015).
     * Returns null if no more puzzles available.
     */
    fun getNextPuzzle(
        trainer: Trainer,
        playerId: UUID,
        theme: String? = null,
    ): PuzzleDto? =
        puzzleRepository
            .findNewCalibrated(
                trainer.accountId,
                playerId,
                calibrator.forAccount(trainer.accountId),
                limit = 1,
                types = listOfNotNull(theme),
            ).let { puzzleRepository.toDtos(it) }
            .firstOrNull()

    fun getThemes(playerId: UUID): List<String> = puzzleRepository.findThemesByUserId(playerId)

    /**
     * The solution, for showing the line again. Only after the account has attempted the puzzle;
     * before that it is a 409, so the answer never reaches the board early (ADR 0023).
     */
    fun getSolution(
        puzzleId: UUID,
        accountId: UUID,
    ): PuzzleSolutionDto {
        val puzzle =
            puzzleRepository
                .findById(puzzleId)
                .orElseThrow { NotFoundException("Puzzle $puzzleId not found") }
        if (!attemptRepository.existsByPuzzleIdAndAccountId(puzzleId, accountId)) {
            throw ConflictException("Attempt the puzzle before asking for its solution")
        }
        return PuzzleSolutionDto(puzzleId, puzzle.solutionUci)
    }

    /** The square of the piece to move (ADR 0023). */
    fun getHint(puzzleId: UUID): PuzzleHintDto {
        val puzzle =
            puzzleRepository
                .findById(puzzleId)
                .orElseThrow { NotFoundException("Puzzle $puzzleId not found") }
        val first = puzzle.solutionUci.firstOrNull() ?: throw NotFoundException("Puzzle $puzzleId has no solution")
        return PuzzleHintDto(puzzleId, first.take(2))
    }

    /**
     * Record a puzzle attempt and update the Leitner schedule.
     * Repeat attempts are expected (spaced-repetition re-reviews): every attempt is kept as
     * history, and each one moves the schedule (F16).
     */
    @Transactional
    fun recordAttempt(
        puzzleId: UUID,
        trainer: Trainer,
        request: AttemptRequest,
    ): AttemptResponse {
        val puzzle =
            puzzleRepository
                .findById(puzzleId)
                .orElseThrow { NotFoundException("Puzzle $puzzleId not found") }

        require(request.timeLimitMs == null || request.timeLimitMs > 0) { "timeLimitMs must be positive" }
        require(request.timeMs == null || request.timeMs >= 0) { "timeMs must not be negative" }
        // Timed drills: the server, not the client clock, decides whether the answer was in time.
        val inTime = request.timeLimitMs == null || (request.timeMs != null && request.timeMs <= request.timeLimitMs)
        // The server judges the move (ADR 0023); the request's own `solved` is ignored.
        val correct = request.movesTried.firstOrNull() == puzzle.solutionUci.firstOrNull()
        val solved = correct && inTime

        val attempt =
            PuzzleAttemptEntity(
                puzzleId = puzzleId,
                userId = trainer.selfUserId,
                accountId = trainer.accountId,
                solved = solved,
                movesTried = request.movesTried,
                timeMs = request.timeMs,
                hintsUsed = request.hintsUsed,
            )

        val saved = attemptRepository.save(attempt)

        // Only puzzles from the player's games are scheduled; course and Lichess puzzles count
        // only towards Training progress (ADR 0024).
        if (puzzle.source == OWN_GAME_SOURCE) practiceService.updateSchedule(puzzleId, trainer, solved)

        return saved.toResponse(puzzle.solutionUci)
    }
}
