package me.apella.chesstrainer.coach

import me.apella.chesstrainer.accounts.PlayerAccess
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** The AI coach (ADR 0022): one conversation per account and move, or per account and puzzle. */
@RestController
@RequestMapping("/api/coach")
class CoachController(
    private val coach: CoachService,
    private val access: PlayerAccess,
) {
    /** GET /api/coach/thread?gameId=&ply= or ?puzzleId= — the conversation (empty if none yet). */
    @GetMapping("/thread")
    fun thread(
        @RequestParam(required = false) gameId: UUID?,
        @RequestParam(required = false) ply: Int?,
        @RequestParam(required = false) puzzleId: UUID?,
    ): CoachThreadDto {
        val context = CoachContext.of(gameId, ply, puzzleId)
        context.require(access)
        return coach.thread(access.accountId(), context)
    }

    /**
     * POST /api/coach/questions — ask about a move or a puzzle. 201 with the conversation; 409 if
     * a question is still open, the game is not analyzed, or the puzzle has not been attempted.
     */
    @PostMapping("/questions")
    @ResponseStatus(HttpStatus.CREATED)
    fun ask(
        @RequestBody request: AskRequest,
    ): CoachThreadDto {
        val context = CoachContext.of(request.gameId, request.ply, request.puzzleId)
        context.require(access)
        return coach.ask(access.trainer(), context, request.question)
    }
}
