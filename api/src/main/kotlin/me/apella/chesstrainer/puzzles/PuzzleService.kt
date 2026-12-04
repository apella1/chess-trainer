package me.apella.chesstrainer.puzzles

import me.apella.chesstrainer.accounts.Trainer
import me.apella.chesstrainer.common.ConflictException
import me.apella.chesstrainer.common.NotFoundException
import me.apella.chesstrainer.practice.PracticeService
import me.apella.chesstrainer.tactics.CALCULATION_MIN_PLIES
import me.apella.chesstrainer.tactics.LINE_CORRECT
import me.apella.chesstrainer.tactics.MODE_LINE
import me.apella.chesstrainer.tactics.MODE_MOVE
import me.apella.chesstrainer.tactics.TacticsRatingService
import me.apella.chesstrainer.tactics.TacticsRules
import org.springframework.context.annotation.Lazy
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.util.UUID

/** Puzzles generated from the player's own games; the only ones in Train, sessions, and statistics. */
const val OWN_GAME_SOURCE = "own_game"

/** `puzzles.origin` of a puzzle the player made with Drill this (ADR 0036). */
const val PLAYER_ORIGIN = "player"

/**
 * Business logic for puzzle retrieval and attempt recording.
 */
@Service
class PuzzleService(
    private val puzzleRepository: PuzzleRepository,
    private val attemptRepository: PuzzleAttemptRepository,
    private val calibrator: DifficultyCalibrator,
    @Lazy private val practiceService: PracticeService,
    private val ratings: TacticsRatingService,
) {
    /**
     * Get the next unsolved puzzle for a user, chosen by difficulty calibration (ADR 0015).
     * Returns null if no more puzzles available.
     */
    fun getNextPuzzle(
        trainer: Trainer,
        playerId: UUID,
        theme: String? = null,
    ): PuzzleDto? {
        val calibration = calibrator.forAccount(trainer.accountId)
        return puzzleRepository
            .findNewCalibrated(
                trainer.accountId,
                playerId,
                calibration,
                limit = 1,
                types = listOfNotNull(theme),
                rating = ratings.target(trainer.accountId, calibration),
            ).let { puzzleRepository.toDtos(it) }
            .firstOrNull()
    }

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
        val mode = request.mode ?: MODE_MOVE
        require(mode == MODE_MOVE || mode == MODE_LINE) { "mode must be move or line" }
        require(mode == MODE_MOVE || puzzle.solutionUci.size >= CALCULATION_MIN_PLIES) {
            "Calculation mode needs a solution of at least $CALCULATION_MIN_PLIES moves"
        }
        // Timed drills: the server, not the client clock, decides whether the answer was in time.
        val inTime = request.timeLimitMs == null || (request.timeMs != null && request.timeMs <= request.timeLimitMs)
        // The server judges the attempt (ADR 0023); the request's own `solved` is ignored.
        // Calculation mode judges the whole line (ADR 0034 §7).
        val line = if (mode == MODE_LINE) TacticsRules.judgeLine(request.movesTried, puzzle.solutionUci) else null
        val correct =
            if (line != null) {
                line.result == LINE_CORRECT
            } else {
                request.movesTried.firstOrNull() == puzzle.solutionUci.firstOrNull()
            }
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
                mode = mode,
                lineResult = line?.result,
            )

        // Flushed now: the rating history references the attempt row.
        val saved = attemptRepository.saveAndFlush(attempt)
        val rating =
            ratings.rate(
                trainer.accountId,
                saved.id!!,
                puzzle,
                mode,
                solved,
                request.hintsUsed,
                timed = request.timeLimitMs != null,
            )

        // Only puzzles from the player's games are scheduled; course and Lichess puzzles count
        // only towards Training progress (ADR 0024).
        if (puzzle.source == OWN_GAME_SOURCE) practiceService.updateSchedule(puzzleId, trainer, solved)

        return saved.toResponse(puzzle.solutionUci, line?.differsAt, rating)
    }
}
