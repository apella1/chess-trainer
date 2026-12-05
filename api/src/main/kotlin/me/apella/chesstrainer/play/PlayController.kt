package me.apella.chesstrainer.play

import me.apella.chesstrainer.accounts.PlayerAccess
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** Practice play against the engine (ADR 0039). Thin: PlayService decides. */
@RestController
class PlayController(
    private val service: PlayService,
    private val access: PlayerAccess,
) {
    @GetMapping("/api/practice")
    fun overview(): PracticeOverviewDto = service.overview(access.trainer())

    @PostMapping("/api/practice/games")
    @ResponseStatus(HttpStatus.CREATED)
    fun start(
        @RequestBody request: StartPracticeRequest,
    ): PracticeGameDto = service.start(access.trainer(), request)

    @GetMapping("/api/practice/games/{id}")
    fun game(
        @PathVariable id: UUID,
    ): PracticeGameDto = service.game(access.trainer(), id)

    @PostMapping("/api/practice/games/{id}/moves")
    fun move(
        @PathVariable id: UUID,
        @RequestBody request: PracticeMoveRequest,
    ): PracticeGameDto = service.move(access.trainer(), id, request.uci)

    @PostMapping("/api/practice/games/{id}/threat")
    fun answer(
        @PathVariable id: UUID,
        @RequestBody request: ThreatAnswerRequest,
    ): ThreatAnswerDto = service.answer(access.trainer(), id, request)

    @PostMapping("/api/practice/games/{id}/resign")
    fun resign(
        @PathVariable id: UUID,
    ): PracticeGameDto = service.resign(access.trainer(), id)
}
