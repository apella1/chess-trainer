package me.apella.chesstrainer.practice

import me.apella.chesstrainer.accounts.PlayerAccess
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/**
 * Thin HTTP layer. All business logic is in PracticeService.
 */
@RestController
@RequestMapping("/api/sessions")
class PracticeController(
    private val practiceService: PracticeService,
    private val access: PlayerAccess,
) {
    /**
     * GET /api/sessions/today?player=...&focus=type1,type2&tag=time_pressure&gameId=...
     * Returns today's practice queue: due reviews + new puzzles up to SESSION_SIZE, optionally
     * limited to the given mistake types.
     */
    @GetMapping("/today")
    fun getTodayQueue(
        @RequestParam(required = false) player: String?,
        @RequestParam(required = false) focus: List<String>?,
        @RequestParam(required = false) tag: String?,
        @RequestParam(required = false) gameId: UUID?,
    ): DailyQueueResponse {
        gameId?.let { access.requireGame(it) }
        return practiceService.getTodayQueue(access.trainer(), access.player(player), focus.orEmpty(), tag, gameId)
    }

    /**
     * POST /api/sessions
     * Record a completed practice session.
     */
    @PostMapping
    fun recordSession(
        @RequestBody request: RecordSessionRequest,
    ): ResponseEntity<PracticeSessionDto> {
        val session = practiceService.recordSession(access.trainer(), request)
        return ResponseEntity.status(HttpStatus.CREATED).body(session)
    }

    /**
     * GET /api/sessions
     * Recent session history (last 14 days).
     */
    @GetMapping
    fun getRecentSessions(
        @RequestParam(defaultValue = "14") days: Int,
    ): List<PracticeSessionDto> = practiceService.getRecentSessions(access.trainer(), days)
}
