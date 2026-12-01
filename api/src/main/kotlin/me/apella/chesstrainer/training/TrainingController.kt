package me.apella.chesstrainer.training

import me.apella.chesstrainer.accounts.PlayerAccess
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

/** The training ground (ADR 0024): courses, themes, master games, and today's suggestion. */
@RestController
@RequestMapping("/api/training")
class TrainingController(
    private val training: TrainingService,
    private val access: PlayerAccess,
) {
    @GetMapping("/today")
    fun today(): TrainingTodayDto = training.today(access.trainer())

    @GetMapping("/courses")
    fun courses(): List<CourseSummaryDto> = training.courses(access.accountId())

    @GetMapping("/courses/{courseId}")
    fun course(
        @PathVariable courseId: String,
    ): CourseDto = training.course(access.accountId(), courseId)

    @GetMapping("/themes")
    fun themes(): ThemeCatalogueDto = training.themes(access.trainer())

    @GetMapping("/themes/{themeId}/puzzles")
    fun themePuzzles(
        @PathVariable themeId: String,
    ): ThemePracticeDto = training.themePractice(access.trainer(), themeId)

    @GetMapping("/master-games")
    fun masterGames(): List<MasterGameDto> = training.masterGames()
}
