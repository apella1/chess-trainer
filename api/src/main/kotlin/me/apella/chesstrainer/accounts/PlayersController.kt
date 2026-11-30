package me.apella.chesstrainer.accounts

import me.apella.chesstrainer.common.ConflictException
import me.apella.chesstrainer.common.NotFoundException
import me.apella.chesstrainer.users.UserService
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

data class PlayerDto(
    val username: String,
    val displayName: String,
    /** "self" (the account's own chess.com player) or "following" (a player it studies). */
    val relation: String,
    val gameCount: Long,
)

data class FollowRequest(
    val username: String,
)

fun LinkedPlayerRow.toDto() = PlayerDto(username, displayName, relation, gameCount)

@Service
class PlayersService(
    private val access: PlayerAccess,
    private val userService: UserService,
    private val accountPlayerRepository: AccountPlayerRepository,
) {
    fun list(): List<PlayerDto> = accountPlayerRepository.findLinked(access.accountId()).map { it.toDto() }

    /** Follow a player (creating the player row if new). Idempotent: an existing link is kept. */
    @Transactional
    fun follow(username: String): PlayerDto {
        val accountId = access.accountId()
        val user = userService.findOrCreateByUsername(requireValidUsername(username))
        if (accountPlayerRepository.findByAccountIdAndUserId(accountId, user.id!!) == null) {
            accountPlayerRepository.save(AccountPlayerEntity(accountId, user.id!!, RELATION_FOLLOWING))
        }
        return accountPlayerRepository.findLinked(accountId).first { it.userId == user.id }.toDto()
    }

    /** Stop following. The player's games stay (other accounts may follow them); nothing is deleted. */
    @Transactional
    fun unfollow(username: String) {
        val accountId = access.accountId()
        val user = access.player(username)
        val link =
            accountPlayerRepository.findByAccountIdAndUserId(accountId, user.id!!)
                ?: throw NotFoundException("Player $username not found")
        if (link.relation == RELATION_SELF) throw ConflictException("You cannot unfollow your own player")
        accountPlayerRepository.delete(link)
    }
}

/** The account's players: its own and the ones it follows (ADR 0017). */
@RestController
@RequestMapping("/api/players")
class PlayersController(
    private val playersService: PlayersService,
) {
    @GetMapping
    fun list(): List<PlayerDto> = playersService.list()

    @PostMapping
    fun follow(
        @RequestBody request: FollowRequest,
    ): ResponseEntity<PlayerDto> = ResponseEntity.status(HttpStatus.CREATED).body(playersService.follow(request.username))

    @DeleteMapping("/{username}")
    fun unfollow(
        @PathVariable username: String,
    ): ResponseEntity<Void> {
        playersService.unfollow(username)
        return ResponseEntity.noContent().build()
    }
}
