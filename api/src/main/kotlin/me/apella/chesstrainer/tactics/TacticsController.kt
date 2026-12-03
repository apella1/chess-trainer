package me.apella.chesstrainer.tactics

import me.apella.chesstrainer.accounts.PlayerAccess
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

/** The signed-in account's tactics ratings (ADR 0034). */
@RestController
@RequestMapping("/api/tactics")
class TacticsController(
    private val service: TacticsRatingService,
    private val access: PlayerAccess,
) {
    @GetMapping("/rating")
    fun rating(): TacticsRatingDto = service.ratings(access.accountId())
}
