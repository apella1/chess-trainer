package me.apella.chesstrainer.endgames

import me.apella.chesstrainer.accounts.PlayerAccess
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** The endgame library and play-out (ADR 0037). Thin: EndgameService decides. */
@RestController
class EndgameController(
    private val service: EndgameService,
    private val access: PlayerAccess,
) {
    @GetMapping("/api/endgames")
    fun overview(): EndgamesDto = service.overview(access.trainer())

    @GetMapping("/api/endgames/conversions")
    fun conversions(): ConversionsDto = service.conversions(access.trainer())

    @PostMapping("/api/endgames/attempts")
    @ResponseStatus(HttpStatus.CREATED)
    fun start(
        @RequestBody request: StartAttemptRequest,
    ): AttemptDto = service.start(access.trainer(), request.positionKey)

    @GetMapping("/api/endgames/attempts/{id}")
    fun attempt(
        @PathVariable id: UUID,
    ): AttemptDto = service.attempt(access.trainer(), id)

    @PostMapping("/api/endgames/attempts/{id}/moves")
    fun move(
        @PathVariable id: UUID,
        @RequestBody request: PlayoutMoveRequest,
    ): AttemptDto = service.move(access.trainer(), id, request.uci)

    @PostMapping("/api/endgames/attempts/{id}/resign")
    fun resign(
        @PathVariable id: UUID,
    ): AttemptDto = service.resign(access.trainer(), id)
}
