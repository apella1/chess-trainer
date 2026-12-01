package me.apella.chesstrainer.puzzles

import me.apella.chesstrainer.accounts.PlayerAccess
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/**
 * Thin HTTP layer. All business logic is in PuzzleService.
 */
@RestController
@RequestMapping("/api/puzzles")
class PuzzlesController(
    private val puzzleService: PuzzleService,
    private val access: PlayerAccess,
) {
    /**
     * GET /api/puzzles/next?player=... — next unsolved puzzle for the user.
     */
    @GetMapping("/next")
    fun getNextPuzzle(
        @RequestParam(required = false) player: String?,
        @RequestParam(required = false) theme: String?,
    ): ResponseEntity<PuzzleDto> {
        val puzzle = puzzleService.getNextPuzzle(access.trainer(), access.player(player).id!!, theme)
        return if (puzzle != null) {
            ResponseEntity.ok(puzzle)
        } else {
            ResponseEntity.noContent().build()
        }
    }

    @GetMapping("/themes")
    fun getThemes(
        @RequestParam(required = false) player: String?,
    ): List<String> = puzzleService.getThemes(access.player(player).id!!)

    /**
     * GET /api/puzzles/{id}/solution — full solution for refutation display.
     */
    @GetMapping("/{id}/solution")
    fun getSolution(
        @PathVariable id: UUID,
    ): PuzzleSolutionDto {
        access.requirePuzzle(id)
        return puzzleService.getSolution(id, access.accountId())
    }

    /**
     * GET /api/puzzles/{id}/hint — the square of the piece to move (ADR 0023).
     */
    @GetMapping("/{id}/hint")
    fun getHint(
        @PathVariable id: UUID,
    ): PuzzleHintDto {
        access.requirePuzzle(id)
        return puzzleService.getHint(id)
    }

    /**
     * POST /api/puzzles/{id}/attempts — record a solve attempt.
     */
    @PostMapping("/{id}/attempts")
    fun recordAttempt(
        @PathVariable id: UUID,
        @RequestBody request: AttemptRequest,
    ): AttemptResponse {
        access.requirePuzzle(id)
        return puzzleService.recordAttempt(id, access.trainer(), request)
    }
}
