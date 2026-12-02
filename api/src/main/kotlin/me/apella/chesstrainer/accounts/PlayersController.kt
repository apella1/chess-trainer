package me.apella.chesstrainer.accounts

import me.apella.chesstrainer.common.ConflictException
import me.apella.chesstrainer.common.NotFoundException
import me.apella.chesstrainer.users.UserEntity
import me.apella.chesstrainer.users.UserRepository
import me.apella.chesstrainer.users.UserService
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

data class PlayerDto(
    val username: String,
    val displayName: String,
    /** "self" (the account's own chess.com player) or "following" (a player it studies). */
    val relation: String,
    val gameCount: Long,
    /** The linked Lichess account (ADR 0028, ADR 0032). */
    val lichessUsername: String? = null,
)

data class FollowRequest(
    val username: String,
)

data class LichessLinkRequest(
    val username: String,
)

/** Lichess usernames: 2 to 30 letters, digits, `_` or `-`, starting and ending with a letter or digit. */
private val LICHESS_USERNAME = Regex("^[a-z0-9][a-z0-9_-]{0,28}[a-z0-9]$")

fun LinkedPlayerRow.toDto() = PlayerDto(username, displayName, relation, gameCount, lichessUsername)

@Service
class PlayersService(
    private val access: PlayerAccess,
    private val userService: UserService,
    private val accountPlayerRepository: AccountPlayerRepository,
    private val userRepository: UserRepository,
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

    /**
     * Link a Lichess account to one of the account's players: its own when [player] is null
     * (ADR 0028), else one it follows (ADR 0032).
     */
    @Transactional
    fun linkLichess(
        username: String,
        player: String? = null,
    ): PlayerDto {
        val name = username.trim().lowercase()
        require(LICHESS_USERNAME.matches(name)) { "Invalid Lichess username" }
        val target = editablePlayer(player)
        val holder = userRepository.findByLichessUsername(name)
        if (holder != null && holder.id != target.id) throw ConflictException("Another player has linked Lichess account $name")
        target.lichessUsername = name
        userRepository.save(target)
        return dto(target.id!!)
    }

    /** Unlink: the imported Lichess games stay (rule 11). */
    @Transactional
    fun unlinkLichess(player: String? = null): PlayerDto {
        val target = editablePlayer(player)
        target.lichessUsername = null
        userRepository.save(target)
        return dto(target.id!!)
    }

    /** A player of this account whose Lichess link it may change: never another account's own player. */
    private fun editablePlayer(player: String?): UserEntity {
        if (player == null) return userRepository.findById(access.trainer().selfUserId).orElseThrow()
        val user = access.player(player)
        val link = accountPlayerRepository.findByAccountIdAndUserId(access.accountId(), user.id!!)!!
        if (link.relation != RELATION_SELF && accountPlayerRepository.existsByUserIdAndRelation(user.id!!, RELATION_SELF)) {
            throw ConflictException("${user.chesscomUsername} has their own account; only they can link their Lichess account")
        }
        return user
    }

    private fun dto(userId: UUID): PlayerDto = accountPlayerRepository.findLinked(access.accountId()).first { it.userId == userId }.toDto()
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

    @PutMapping("/me/lichess")
    fun linkLichess(
        @RequestBody request: LichessLinkRequest,
    ): PlayerDto = playersService.linkLichess(request.username)

    @DeleteMapping("/me/lichess")
    fun unlinkLichess(): PlayerDto = playersService.unlinkLichess()

    /** A followed (or the own) player's Lichess account (ADR 0032). */
    @PutMapping("/{username}/lichess")
    fun linkPlayerLichess(
        @PathVariable username: String,
        @RequestBody request: LichessLinkRequest,
    ): PlayerDto = playersService.linkLichess(request.username, username)

    @DeleteMapping("/{username}/lichess")
    fun unlinkPlayerLichess(
        @PathVariable username: String,
    ): PlayerDto = playersService.unlinkLichess(username)
}
