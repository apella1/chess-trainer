package me.apella.chesstrainer.stats

import me.apella.chesstrainer.accounts.PlayerAccess
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController

/**
 * Thin HTTP layer. All business logic is in StatsService.
 */
@RestController
@RequestMapping("/api/stats")
class StatsController(
    private val statsService: StatsService,
    private val access: PlayerAccess,
) {
    /**
     * GET /api/stats/weaknesses?player=...&phase=...
     *
     * Returns ranked weaknesses by mistakes per 100 user moves.
     * Groups by mistake type across all analyzed games, with optional phase filter.
     */
    @GetMapping("/weaknesses")
    fun getWeaknesses(
        @RequestParam(required = false) player: String?,
        @RequestParam(required = false) phase: String?,
    ): WeaknessesResponse = statsService.getWeaknesses(access.player(player).chesscomUsername, phase)

    /**
     * GET /api/stats/trends?player=...&periods=6
     * Mistake rates by type per month over the last N periods.
     */
    @GetMapping("/trends")
    fun getTrends(
        @RequestParam(required = false) player: String?,
        @RequestParam(defaultValue = "6") periods: Int,
    ): TrendsResponse = statsService.getTrends(access.player(player).chesscomUsername, periods)
}
