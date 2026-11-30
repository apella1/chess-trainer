package me.apella.chesstrainer.games

import me.apella.chesstrainer.accounts.PlayerAccess
import me.apella.chesstrainer.common.PagedResponse
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.multipart.MultipartFile
import java.util.UUID

/**
 * Thin HTTP layer for game operations. All business logic is in GameService.
 */
@RestController
@RequestMapping("/api/games")
class GamesController(
    private val gameService: GameService,
    private val access: PlayerAccess,
) {
    @GetMapping
    fun listGames(
        @RequestParam(required = false) player: String?,
        @RequestParam(required = false) result: String?,
        @RequestParam(required = false) color: String?,
        @RequestParam(required = false) timeClass: String?,
        @RequestParam(defaultValue = "0") page: Int,
        @RequestParam(defaultValue = "20") size: Int,
    ): PagedResponse<GameSummaryDto> = gameService.listGames(access.player(player).chesscomUsername, result, color, timeClass, page, size)

    @GetMapping("/{id}")
    fun getGame(
        @PathVariable id: UUID,
    ): GameDetailDto {
        access.requireGame(id)
        return gameService.getGame(id)
    }

    /**
     * Upload PGN games to your own player only. Followed players are shared by every account that
     * follows them, so user-supplied games must not be added to them (ADR 0017); their games come
     * from chess.com sync.
     */
    @PostMapping("/upload")
    fun uploadPgn(
        @RequestParam("file") file: MultipartFile,
    ): ResponseEntity<GameUploadResponse> {
        val username = access.player(null).chesscomUsername
        val pgnText = String(file.bytes, Charsets.UTF_8)
        return ResponseEntity.ok(gameService.uploadPgn(username, pgnText))
    }
}
