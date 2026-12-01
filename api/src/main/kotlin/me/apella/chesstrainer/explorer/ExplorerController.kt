package me.apella.chesstrainer.explorer

import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

/** The rating-band opening explorer (ADR 0030). */
@RestController
@RequestMapping("/api/explorer")
class ExplorerController(
    private val explorer: ExplorerService,
) {
    @GetMapping
    fun explore(): ExplorerResponse = explorer.explore()
}
