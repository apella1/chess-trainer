package me.apella.chesstrainer.progress

import me.apella.chesstrainer.accounts.PlayerAccess
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

/** Progress of the signed-in account's own player (ADR 0026). No `player` parameter: progress is about your own games. */
@RestController
@RequestMapping("/api/progress")
class ProgressController(
    private val progress: ProgressService,
    private val access: PlayerAccess,
) {
    @GetMapping
    fun report(): ProgressReportDto = progress.report(access.trainer())

    @GetMapping("/recommendations")
    fun recommendations(): RecommendationsDto = progress.recommendations(access.trainer())
}
