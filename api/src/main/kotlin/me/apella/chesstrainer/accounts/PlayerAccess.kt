package me.apella.chesstrainer.accounts

import me.apella.chesstrainer.common.NotFoundException
import me.apella.chesstrainer.users.UserEntity
import me.apella.chesstrainer.users.UserRepository
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.security.core.context.SecurityContextHolder
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * Who is training: the account, and its own chess.com player. Training rows are written with
 * account_id = [accountId] and user_id = [selfUserId] (ADR 0017).
 */
data class Trainer(
    val accountId: UUID,
    val selfUserId: UUID,
)

/**
 * Tenant isolation in one place (ADR 0017). Every controller resolves the signed-in account and
 * the player it asks about through here. An account sees a player only if it links that player
 * (self or following); anything else is a 404, so the existence of other data never leaks.
 */
@Component
class PlayerAccess(
    private val jdbc: JdbcTemplate,
    private val userRepository: UserRepository,
    private val accountPlayerRepository: AccountPlayerRepository,
) {
    /** The signed-in account. The security config guarantees one on every protected endpoint. */
    fun accountId(): UUID {
        val principal = SecurityContextHolder.getContext().authentication?.principal
        return (principal as? AccountPrincipal)?.accountId
            ?: throw IllegalStateException("No signed-in account")
    }

    fun trainer(): Trainer {
        val accountId = accountId()
        val self =
            accountPlayerRepository.findByAccountIdAndRelation(accountId, RELATION_SELF)
                ?: throw IllegalStateException("Account $accountId has no own player")
        return Trainer(accountId, self.userId)
    }

    /** The requested player ([username], or the account's own when null), if linked; else 404. */
    fun player(username: String?): UserEntity {
        val accountId = accountId()
        if (username.isNullOrBlank()) {
            val self = accountPlayerRepository.findByAccountIdAndRelation(accountId, RELATION_SELF)
            return self?.let { userRepository.findById(it.userId).orElse(null) }
                ?: throw NotFoundException("No player linked")
        }
        val user =
            userRepository
                .findByChesscomUsername(normalizeUsername(username))
                .orElse(null)
                ?.takeIf { accountPlayerRepository.findByAccountIdAndUserId(accountId, it.id!!) != null }
        return user ?: throw NotFoundException("Player $username not found")
    }

    /** All players the account links. */
    fun linkedUserIds(): List<UUID> =
        jdbc.queryForList("SELECT user_id FROM account_players WHERE account_id = ?", UUID::class.java, accountId()).filterNotNull()

    /** A game of a linked player, or a master game of the library player (ADR 0024), which every account can read. */
    fun requireGame(gameId: UUID) =
        require(
            "SELECT 1 FROM games g JOIN users u ON u.id = g.user_id WHERE g.id = ? AND (u.kind = 'library' OR " +
                "g.user_id IN (SELECT user_id FROM account_players WHERE account_id = ?))",
            gameId,
            "Game",
        )

    /** A game of a linked player only: reviews are about the player's own games, never master games. */
    fun requireLinkedGame(gameId: UUID) =
        require(
            "SELECT 1 FROM games g JOIN account_players ap ON ap.user_id = g.user_id WHERE g.id = ? AND ap.account_id = ?",
            gameId,
            "Game",
        )

    fun requirePuzzle(puzzleId: UUID) =
        require(
            "SELECT 1 FROM puzzles p WHERE p.id = ? AND (p.user_id IS NULL OR p.user_id IN " +
                "(SELECT user_id FROM account_players WHERE account_id = ?))",
            puzzleId,
            "Puzzle",
        )

    fun requireJob(jobId: UUID) =
        require(
            "SELECT 1 FROM analysis_jobs j JOIN account_players ap ON ap.user_id = j.user_id WHERE j.id = ? AND ap.account_id = ?",
            jobId,
            "Job",
        )

    private fun require(
        sql: String,
        id: UUID,
        what: String,
    ) {
        val found = jdbc.queryForList("$sql LIMIT 1", id, accountId()).isNotEmpty()
        if (!found) throw NotFoundException("$what $id not found")
    }
}

/** chess.com usernames are case-insensitive; they are stored lowercase. */
fun normalizeUsername(username: String): String = username.trim().lowercase()

/** chess.com allows letters, digits, `_` and `-`, 3 to 25 characters. */
private val USERNAME_PATTERN = Regex("^[a-z0-9_-]{3,25}$")

fun requireValidUsername(username: String): String {
    val normalized = normalizeUsername(username)
    require(USERNAME_PATTERN.matches(normalized)) { "Invalid chess.com username" }
    return normalized
}
