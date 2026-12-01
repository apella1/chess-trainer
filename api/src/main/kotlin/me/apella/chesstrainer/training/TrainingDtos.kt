package me.apella.chesstrainer.training

import me.apella.chesstrainer.puzzles.PuzzleDto
import java.time.Instant
import java.util.UUID

/** A course in the catalogue, with the account's progress (ADR 0024 §5). */
data class CourseSummaryDto(
    val id: String,
    val title: String,
    val level: String,
    val summary: String,
    val stepCount: Int,
    val completedSteps: Int,
    /** The first incomplete step, or null when the course is complete. */
    val nextStepId: String?,
    val nextStepTitle: String?,
    val lastPractisedAt: Instant?,
)

data class CourseDto(
    val id: String,
    val title: String,
    val level: String,
    val summary: String,
    val license: String,
    val linesSource: String,
    val steps: List<CourseStepDto>,
    /** Where to resume: the first incomplete step, or null when every step is complete. */
    val currentStepId: String?,
)

data class CourseStepDto(
    val id: String,
    val kind: String,
    val title: String,
    val paragraphs: List<String>,
    val lines: List<CourseLineDto>,
    val practice: List<PracticePositionDto>,
    val complete: Boolean,
)

/** A line in movetext ("1.e4 e5 2.Nf3"); a move marked "?" or "?!" is a mistake or an inaccuracy. */
data class CourseLineDto(
    val id: String,
    val name: String,
    val moves: String,
)

data class PracticePositionDto(
    val id: String,
    val prompt: String,
    val puzzle: PuzzleDto,
    val attempted: Boolean,
    val solved: Boolean,
)

data class LevelDto(
    val id: String,
    val title: String,
)

data class ThemeDto(
    val id: String,
    val title: String,
    val level: String,
    val description: String,
    /** Supplementary puzzles available for the theme. */
    val puzzleCount: Int,
    val attempts: Int,
    /** Solved among the account's last [MASTERY_WINDOW] attempts on the theme. */
    val solvedRecent: Int,
    val recentAttempts: Int,
    /** "new", "learning", or "mastered". */
    val mastery: String,
    val learnNext: Boolean,
    /** Mistake types from the player's games that this theme trains. */
    val mistakeTypes: List<String>,
    /** How many of those mistakes the player made (current analysis of their games). */
    val ownMistakes: Int,
)

data class ThemeCatalogueDto(
    val levels: List<LevelDto>,
    val themes: List<ThemeDto>,
    val learnNextId: String?,
    val source: String,
    val license: String,
)

/** The next supplementary puzzles of a theme: never-attempted first, then not yet solved. */
data class ThemePracticeDto(
    val theme: ThemeDto,
    val puzzles: List<PuzzleDto>,
    val solved: Int,
    val total: Int,
)

data class MasterGameDto(
    val gameId: UUID,
    val white: String,
    val black: String,
    val event: String?,
    val year: String?,
    val result: String?,
    val level: String?,
    val theme: String?,
    val sourceUrl: String?,
    val license: String?,
    val analysisStatus: String,
)

/** Today's suggestion (Sessions page and Training): continue a course, else the learn-next theme. */
data class TrainingTodayDto(
    val kind: String?,
    val courseId: String? = null,
    val courseTitle: String? = null,
    val stepId: String? = null,
    val stepTitle: String? = null,
    val stepNumber: Int? = null,
    val stepCount: Int? = null,
    val themeId: String? = null,
    val themeTitle: String? = null,
    val themeLevel: String? = null,
)
