package me.apella.chesstrainer.practice

import me.apella.chesstrainer.puzzles.CalibrationDto
import me.apella.chesstrainer.puzzles.DifficultyCalibrator
import me.apella.chesstrainer.puzzles.PuzzleAttemptRepository
import me.apella.chesstrainer.puzzles.PuzzleRepository
import me.apella.chesstrainer.puzzles.findNewCalibrated
import me.apella.chesstrainer.puzzles.toDtos
import me.apella.chesstrainer.users.UserService
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.UUID

/**
 * Leitner box durations (days between reviews per box level).
 * Box 1 = same day, Box 2 = 1 day, ..., Box 5 = 16 days.
 * Failed puzzles return to Box 1.
 */
private val BOX_INTERVALS_HOURS =
    mapOf(
        1 to 0L,
        2 to 24L,
        3 to 72L,
        4 to 192L,
        5 to 384L,
    )

/** Target session size (number of puzzles). */
private const val SESSION_SIZE = 10

/** Highest Leitner box. */
private const val MAX_BOX = 5

/** How far back practice days are read when computing the streak. */
private const val STREAK_LOOKBACK_DAYS = 366L

/**
 * Consecutive days with practice, ending today, or yesterday when today has none yet (so the
 * streak does not read 0 before today's session).
 */
internal fun practiceStreak(
    practiceDays: Collection<LocalDate>,
    today: LocalDate,
): Int {
    val days = practiceDays.toSet()
    var day = if (today in days) today else today.minusDays(1)
    var streak = 0
    while (day in days) {
        streak += 1
        day = day.minusDays(1)
    }
    return streak
}

@Service
class PracticeService(
    private val reviewScheduleRepository: ReviewScheduleRepository,
    private val sessionRepository: PracticeSessionRepository,
    private val puzzleRepository: PuzzleRepository,
    private val attemptRepository: PuzzleAttemptRepository,
    private val userService: UserService,
    private val calibrator: DifficultyCalibrator,
) {
    /**
     * Get today's practice queue for a user.
     *
     * Combines:
     * 1. Due review_schedule entries (spaced repetition)
     * 2. New unseen puzzles to fill up to SESSION_SIZE
     *
     * When [focus] is non-empty, both parts are limited to puzzles tagged with any of those
     * mistake types. When [tag] is set, both are limited to puzzles whose source mistake carries
     * that tag (for example `time_pressure`, for timed drills). When [gameId] is set, both are
     * limited to puzzles from that game's mistakes. Returns puzzles in priority order.
     */
    @Transactional
    fun getTodayQueue(
        username: String,
        focus: List<String> = emptyList(),
        tag: String? = null,
        gameId: UUID? = null,
    ): DailyQueueResponse {
        val focusTypes = focus.map { it.trim() }.filter { it.isNotEmpty() }.distinct()
        val focusTag = tag?.trim()?.takeIf { it.isNotEmpty() }
        val user =
            userService.findByUsername(username)
                ?: return DailyQueueResponse(
                    username = username,
                    puzzleIds = emptyList(),
                    puzzles = emptyList(),
                    dueReviews = 0,
                    newPuzzles = 0,
                    focusTypes = focusTypes,
                    tag = focusTag,
                    gameId = gameId,
                    boxes = (1..MAX_BOX).map { BoxCount(it, 0) },
                    streakDays = 0,
                    calibration = CalibrationDto(0, null, null, null),
                )

        val userId = user.id!!
        val anyType = focusTypes.isEmpty()
        // An empty IN () list is invalid SQL; the placeholder is ignored when anyType is true.
        val types = focusTypes.ifEmpty { listOf("") }

        // Due reviews
        val dueReviews = reviewScheduleRepository.findDue(userId, SESSION_SIZE, anyType, types, focusTag, gameId)
        val duePuzzleIds = dueReviews.map { it.puzzleId }
        val duePuzzlesById = puzzleRepository.findAllById(duePuzzleIds).associateBy { it.id }
        val duePuzzles = duePuzzleIds.mapNotNull { duePuzzlesById[it] }

        // Fill remaining slots with new puzzles (never attempted), ordered by difficulty
        // calibration (ADR 0015). Due reviews keep their spaced-repetition order.
        val calibration = calibrator.forUser(userId)
        val remaining = SESSION_SIZE - duePuzzles.size
        val newPuzzles =
            if (remaining > 0) {
                puzzleRepository
                    .findNewCalibrated(userId, calibration, remaining, focusTypes, focusTag, gameId)
                    .filter { it.id !in duePuzzleIds }
                    .take(remaining)
            } else {
                emptyList()
            }

        // Initialize schedule entries for new puzzles
        for (puzzle in newPuzzles) {
            val puzzleId = puzzle.id ?: continue
            if (reviewScheduleRepository.findByPuzzleIdAndUserId(puzzleId, userId) == null) {
                reviewScheduleRepository.save(
                    ReviewScheduleEntity(puzzleId = puzzleId, userId = userId),
                )
            }
        }

        val puzzles = duePuzzles + newPuzzles
        val boxCounts = reviewScheduleRepository.countByBox(userId).associate { it.box to it.count }
        val practiceDays =
            sessionRepository
                .findPracticeDays(userId, Instant.now().minus(Duration.ofDays(STREAK_LOOKBACK_DAYS)))
                .map { LocalDate.parse(it) }

        return DailyQueueResponse(
            username = username,
            puzzleIds = puzzles.mapNotNull { it.id },
            puzzles = puzzleRepository.toDtos(puzzles),
            dueReviews = duePuzzles.size,
            newPuzzles = newPuzzles.size,
            focusTypes = focusTypes,
            tag = focusTag,
            gameId = gameId,
            boxes = (1..MAX_BOX).map { BoxCount(it, boxCounts[it] ?: 0) },
            streakDays = practiceStreak(practiceDays, LocalDate.now(ZoneOffset.UTC)),
            calibration = calibration,
        )
    }

    /**
     * Update the Leitner schedule after a puzzle attempt.
     * Called from the puzzle attempts flow when a user solves/fails.
     *
     * Solved: advance box (up to 5), set next due date per interval.
     * Failed: reset to box 1, due immediately.
     */
    @Transactional
    fun updateSchedule(
        puzzleId: UUID,
        userId: UUID,
        solved: Boolean,
    ) {
        val schedule =
            reviewScheduleRepository.findByPuzzleIdAndUserId(puzzleId, userId)
                ?: ReviewScheduleEntity(puzzleId = puzzleId, userId = userId)

        if (solved) {
            schedule.box = minOf(schedule.box + 1, MAX_BOX)
            schedule.streak += 1
        } else {
            schedule.box = 1
            schedule.streak = 0
        }

        schedule.lastResult = solved
        val intervalHours = BOX_INTERVALS_HOURS[schedule.box] ?: 0L
        schedule.dueAt = Instant.now().plus(Duration.ofHours(intervalHours))

        reviewScheduleRepository.save(schedule)
    }

    /**
     * Record a completed practice session.
     */
    @Transactional
    fun recordSession(
        username: String,
        request: RecordSessionRequest,
    ): PracticeSessionDto {
        val user =
            userService.findByUsername(username)
                ?: throw IllegalArgumentException("User $username not found")

        require(request.puzzlesTotal >= 0 && request.puzzlesSolved in 0..request.puzzlesTotal) {
            "puzzlesSolved must be between 0 and puzzlesTotal"
        }
        require((request.durationMs ?: 0) >= 0) { "durationMs must not be negative" }

        val finishedAt = Instant.now()
        val session =
            PracticeSessionEntity(
                userId = user.id!!,
                // The session is recorded when it ends; derive its start from the duration.
                startedAt = request.durationMs?.let { finishedAt.minusMillis(it) } ?: finishedAt,
                finishedAt = finishedAt,
                puzzlesTotal = request.puzzlesTotal,
                puzzlesSolved = request.puzzlesSolved,
                focusTypes = request.focusTypes,
                durationMs = request.durationMs,
            )

        return sessionRepository.save(session).toDto()
    }

    /**
     * Get recent session history for a user.
     */
    fun getRecentSessions(
        username: String,
        days: Int = 14,
    ): List<PracticeSessionDto> {
        val user = userService.findByUsername(username) ?: return emptyList()
        val since = Instant.now().minus(Duration.ofDays(days.toLong()))
        return sessionRepository.findByUserIdSince(user.id!!, since).map { it.toDto() }
    }
}
