package me.apella.chesstrainer.repertoire

import me.apella.chesstrainer.accounts.PlayerAccess
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** The opening repertoire, its drill and deviations (ADR 0038). Thin: RepertoireService decides. */
@RestController
class RepertoireController(
    private val service: RepertoireService,
    private val access: PlayerAccess,
) {
    @GetMapping("/api/repertoire")
    fun tree(
        @RequestParam color: String,
    ): RepertoireDto = service.tree(access.trainer(), color)

    @PostMapping("/api/repertoire/lines/preview")
    fun preview(
        @RequestBody request: LineRequest,
    ): LinePreviewDto = service.preview(access.trainer(), request)

    @PostMapping("/api/repertoire/lines")
    @ResponseStatus(HttpStatus.CREATED)
    fun save(
        @RequestBody request: LineRequest,
    ): SaveLineDto = service.save(access.trainer(), request)

    @DeleteMapping("/api/repertoire/moves/{id}")
    fun remove(
        @PathVariable id: UUID,
    ): RepertoireDto = service.remove(access.trainer(), id)

    @GetMapping("/api/repertoire/drill")
    fun drill(
        @RequestParam(required = false) color: String?,
    ): DrillDto = service.drill(access.trainer(), color)

    @PostMapping("/api/repertoire/drill/answers")
    fun answer(
        @RequestBody request: DrillAnswerRequest,
    ): DrillAnswerDto = service.answer(access.trainer(), request)

    @PostMapping("/api/repertoire/drill/due")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun makeDue(
        @RequestBody request: DueRequest,
    ) = service.makeDue(access.trainer(), request)

    @GetMapping("/api/repertoire/deviations")
    fun deviations(
        @RequestParam color: String,
    ): DeviationsDto = service.deviations(access.trainer(), color)
}
