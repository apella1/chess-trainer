package me.apella.chesstrainer.training

import me.apella.chesstrainer.accounts.Trainer
import me.apella.chesstrainer.common.NotFoundException
import me.apella.chesstrainer.common.PgnHeaders
import me.apella.chesstrainer.puzzles.DifficultyCalibrator
import me.apella.chesstrainer.puzzles.PuzzleDto
import me.apella.chesstrainer.puzzles.PuzzleRepository
import me.apella.chesstrainer.puzzles.toDto
import me.apella.chesstrainer.tactics.TacticsRatingService
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Service
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** Theme mastery (ADR 0024 §5): the last this-many attempts on a theme count. */
const val MASTERY_WINDOW = 10

/** Mastered: at least this many solved among the last [MASTERY_WINDOW] attempts (and that many attempts). */
const val MASTERY_SOLVED = 8

/** Supplementary puzzles handed out per request of a theme's practice. */
const val THEME_PRACTICE_BATCH = 10

/**
 * The training ground (ADR 0024): the course and theme catalogue from the bundled content, with
 * progress derived from the account's puzzle attempts, and the master games of the library player.
 */
@Service
class TrainingService(
    private val content: TrainingContent,
    private val jdbc: JdbcTemplate,
    private val puzzleRepository: PuzzleRepository,
    private val ratings: TacticsRatingService,
    private val calibrator: DifficultyCalibrator,
) {
    private data class PracticeState(
        val puzzleId: UUID,
        val attempted: Boolean,
        val solved: Boolean,
        val last: Instant?,
    )

    private data class ThemeStats(
        val attempts: Int,
        val recent: Int,
        val solvedRecent: Int,
    )

    fun courses(accountId: UUID): List<CourseSummaryDto> =
        content.courses.map { course ->
            val states = practiceStates(accountId, course)
            val next = course.steps.firstOrNull { !stepComplete(course, it, states) }
            CourseSummaryDto(
                id = course.id,
                title = course.title,
                level = course.level,
                summary = course.summary,
                stepCount = course.steps.size,
                completedSteps = course.steps.count { stepComplete(course, it, states) },
                nextStepId = next?.id,
                nextStepTitle = next?.title,
                lastPractisedAt = states.values.mapNotNull { it.last }.maxOrNull(),
            )
        }

    fun course(
        accountId: UUID,
        courseId: String,
    ): CourseDto {
        val course = content.course(courseId) ?: throw NotFoundException("Course $courseId not found")
        val states = practiceStates(accountId, course)
        val puzzles = puzzleDtos(states.values.map { it.puzzleId })
        val steps =
            course.steps.map { step ->
                CourseStepDto(
                    id = step.id,
                    kind = step.kind,
                    title = step.title,
                    paragraphs = step.paragraphs,
                    lines = step.lines.map { CourseLineDto(it.id, it.name, it.moves) },
                    practice =
                        step.practice.mapNotNull { p ->
                            val state = states[TrainingContent.practiceId(course, step, p)] ?: return@mapNotNull null
                            PracticePositionDto(p.id, p.prompt, puzzles.getValue(state.puzzleId), state.attempted, state.solved)
                        },
                    complete = stepComplete(course, step, states),
                )
            }
        return CourseDto(
            id = course.id,
            title = course.title,
            level = course.level,
            summary = course.summary,
            license = course.license,
            linesSource = course.linesSource,
            steps = steps,
            currentStepId = steps.firstOrNull { !it.complete }?.id,
        )
    }

    fun themes(trainer: Trainer): ThemeCatalogueDto {
        val themes = themeDtos(trainer)
        return ThemeCatalogueDto(
            levels = content.themes.levels.map { LevelDto(it.id, it.title) },
            themes = themes,
            learnNextId = themes.firstOrNull { it.learnNext }?.id,
            source = content.lichess.source,
            license = content.lichess.license,
        )
    }

    fun themePractice(
        trainer: Trainer,
        themeId: String,
    ): ThemePracticeDto {
        val theme = themeDtos(trainer).firstOrNull { it.id == themeId } ?: throw NotFoundException("Theme $themeId not found")
        // ADR 0034 §6: once rated, puzzles nearest the motif rating first (NULL target: by rating).
        val target =
            ratings.motifTarget(trainer.accountId, ratings.themeMotif(themeId), calibrator.forAccount(trainer.accountId))
        val ids =
            jdbc
                .queryForList(
                    """
                SELECT p.id FROM puzzles p
                LEFT JOIN LATERAL (
                    SELECT count(*) AS n, bool_or(a.solved) AS solved FROM puzzle_attempts a
                    WHERE a.puzzle_id = p.id AND a.account_id = ?
                ) x ON true
                WHERE p.source = ? AND p.active AND p.themes->>0 = ? AND NOT COALESCE(x.solved, false)
                ORDER BY x.n > 0, abs(COALESCE(p.tactics_rating, p.rating) - CAST(? AS double precision)),
                         p.rating, p.external_id
                LIMIT ?
                """,
                    UUID::class.java,
                    trainer.accountId,
                    LICHESS_SOURCE,
                    themeId,
                    target,
                    THEME_PRACTICE_BATCH,
                ).filterNotNull()
        val counts =
            jdbc.queryForMap(
                """
                SELECT count(*) AS total,
                       count(*) FILTER (WHERE EXISTS (
                           SELECT 1 FROM puzzle_attempts a WHERE a.puzzle_id = p.id AND a.account_id = ? AND a.solved
                       )) AS solved
                FROM puzzles p WHERE p.source = ? AND p.active AND p.themes->>0 = ?
                """,
                trainer.accountId,
                LICHESS_SOURCE,
                themeId,
            )
        val puzzles = puzzleDtos(ids)
        return ThemePracticeDto(
            theme = theme,
            puzzles = ids.map { puzzles.getValue(it) },
            solved = (counts["solved"] as Number).toInt(),
            total = (counts["total"] as Number).toInt(),
        )
    }

    fun masterGames(): List<MasterGameDto> {
        val order = content.masterGames.mapIndexed { i, g -> g.externalId to i }.toMap()
        return jdbc
            .query(
                """
                SELECT g.id, g.external_id, g.pgn, g.url, g.license, g.analysis_status
                FROM games g JOIN users u ON u.id = g.user_id
                WHERE u.kind = 'library' AND g.source = ?
                """,
                { rs, _ ->
                    val headers = PgnHeaders.parse(rs.getString("pgn"))
                    rs.getString("external_id") to
                        MasterGameDto(
                            gameId = rs.getObject("id", UUID::class.java),
                            white = headers["White"] ?: "?",
                            black = headers["Black"] ?: "?",
                            event = headers["Event"],
                            year = headers["Date"]?.take(4)?.takeIf { y -> y.all { it.isDigit() } },
                            result = headers["Result"],
                            level = headers["Level"],
                            theme = headers["Theme"],
                            sourceUrl = rs.getString("url"),
                            license = rs.getString("license"),
                            analysisStatus = rs.getString("analysis_status"),
                        )
                },
                LIBRARY_GAME_SOURCE,
            ).sortedBy { order[it.first] ?: Int.MAX_VALUE }
            .map { it.second }
    }

    /** Continue the course practised most recently that is not complete; otherwise the learn-next theme. */
    fun today(trainer: Trainer): TrainingTodayDto {
        val course =
            courses(trainer.accountId)
                .filter { it.lastPractisedAt != null && it.nextStepId != null }
                .maxByOrNull { it.lastPractisedAt!! }
        if (course != null) {
            val steps = content.course(course.id)!!.steps
            return TrainingTodayDto(
                kind = "course",
                courseId = course.id,
                courseTitle = course.title,
                stepId = course.nextStepId,
                stepTitle = course.nextStepTitle,
                stepNumber = steps.indexOfFirst { it.id == course.nextStepId } + 1,
                stepCount = steps.size,
            )
        }
        val theme = themeDtos(trainer).firstOrNull { it.learnNext }
        return if (theme != null) {
            TrainingTodayDto(kind = "theme", themeId = theme.id, themeTitle = theme.title, themeLevel = theme.level)
        } else {
            TrainingTodayDto(kind = null)
        }
    }

    /** Every theme with the account's mastery, in catalogue order (used by recommendations, ADR 0026). */
    fun themeProgress(trainer: Trainer): List<ThemeDto> = themeDtos(trainer)

    private fun themeDtos(trainer: Trainer): List<ThemeDto> {
        val stats = themeStats(trainer.accountId)
        val counts =
            jdbc
                .query(
                    "SELECT themes->>0 AS theme, count(*) AS n FROM puzzles WHERE source = ? AND active GROUP BY 1",
                    { rs, _ -> rs.getString("theme") to rs.getInt("n") },
                    LICHESS_SOURCE,
                ).toMap()
        val own = ownMistakesByType(trainer.selfUserId)
        var learnNextGiven = false
        return content.themes.themes.map { t ->
            val s = stats[t.id] ?: ThemeStats(0, 0, 0)
            val mastery =
                when {
                    s.attempts == 0 -> "new"
                    s.recent >= MASTERY_WINDOW && s.solvedRecent >= MASTERY_SOLVED -> "mastered"
                    else -> "learning"
                }
            val learnNext = !learnNextGiven && mastery != "mastered"
            if (learnNext) learnNextGiven = true
            ThemeDto(
                id = t.id,
                title = t.title,
                level = t.level,
                description = t.description,
                puzzleCount = counts[t.id] ?: 0,
                attempts = s.attempts,
                solvedRecent = s.solvedRecent,
                recentAttempts = s.recent,
                mastery = mastery,
                learnNext = learnNext,
                mistakeTypes = t.mistakeTypes,
                ownMistakes = t.mistakeTypes.sumOf { own[it] ?: 0 },
            )
        }
    }

    private fun themeStats(accountId: UUID): Map<String, ThemeStats> =
        jdbc
            .query(
                """
                WITH ranked AS (
                    SELECT p.themes->>0 AS theme, a.solved,
                           row_number() OVER (PARTITION BY p.themes->>0 ORDER BY a.attempted_at DESC) AS rn
                    FROM puzzle_attempts a JOIN puzzles p ON p.id = a.puzzle_id
                    WHERE a.account_id = ? AND p.source = ?
                )
                SELECT theme, count(*) AS attempts,
                       count(*) FILTER (WHERE rn <= ?) AS recent,
                       count(*) FILTER (WHERE rn <= ? AND solved) AS solved_recent
                FROM ranked GROUP BY theme
                """,
                { rs, _ -> rs.getString("theme") to ThemeStats(rs.getInt("attempts"), rs.getInt("recent"), rs.getInt("solved_recent")) },
                accountId,
                LICHESS_SOURCE,
                MASTERY_WINDOW,
                MASTERY_WINDOW,
            ).toMap()

    /** The player's mistakes per type, in the current analysis of each game (the weakness view's source). */
    private fun ownMistakesByType(userId: UUID): Map<String, Int> =
        jdbc
            .query(
                """
                SELECT m.type, count(*) AS n
                FROM mistakes m
                JOIN move_evals me ON me.id = m.move_eval_id
                JOIN games g ON g.id = m.game_id AND g.current_run_id = me.run_id
                WHERE m.user_id = ? AND m.type IS NOT NULL
                GROUP BY m.type
                """,
                { rs, _ -> rs.getString("type") to rs.getInt("n") },
                userId,
            ).toMap()

    /** Each practice position of [course] (by external id), with the account's attempts on it. */
    private fun practiceStates(
        accountId: UUID,
        course: CourseContent,
    ): Map<String, PracticeState> =
        jdbc
            .query(
                """
                SELECT p.id, p.external_id, count(a.id) > 0 AS attempted,
                       COALESCE(bool_or(a.solved), false) AS solved, max(a.attempted_at) AS last
                FROM puzzles p
                LEFT JOIN puzzle_attempts a ON a.puzzle_id = p.id AND a.account_id = ?
                WHERE p.source = ? AND p.external_id LIKE ?
                GROUP BY p.id, p.external_id
                """,
                { rs, _ ->
                    rs.getString("external_id") to
                        PracticeState(
                            puzzleId = rs.getObject("id", UUID::class.java),
                            attempted = rs.getBoolean("attempted"),
                            solved = rs.getBoolean("solved"),
                            last = rs.getObject("last", Timestamp::class.java)?.toInstant(),
                        )
                },
                accountId,
                COURSE_SOURCE,
                "course:${course.id}:%",
            ).toMap()

    /** Complete when every practice position of the step has a solved attempt. */
    private fun stepComplete(
        course: CourseContent,
        step: StepContent,
        states: Map<String, PracticeState>,
    ) = step.practice.all { states[TrainingContent.practiceId(course, step, it)]?.solved == true }

    private fun puzzleDtos(ids: Collection<UUID>): Map<UUID, PuzzleDto> =
        if (ids.isEmpty()) emptyMap() else puzzleRepository.findAllById(ids).associate { it.id!! to it.toDto() }
}
