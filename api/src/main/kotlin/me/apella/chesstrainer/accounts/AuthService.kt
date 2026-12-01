package me.apella.chesstrainer.accounts

import me.apella.chesstrainer.common.ConflictException
import me.apella.chesstrainer.users.UserService
import org.slf4j.LoggerFactory
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.security.crypto.password.PasswordEncoder
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Instant
import java.util.UUID

data class RegisterRequest(
    val email: String,
    val password: String,
    /** The account's own chess.com username. */
    val chesscomUsername: String,
    val displayName: String? = null,
) {
    override fun toString() = "RegisterRequest(email=$email, chesscomUsername=$chesscomUsername)"
}

data class LoginRequest(
    val email: String,
    val password: String,
) {
    override fun toString() = "LoginRequest(email=$email)"
}

data class ChangePasswordRequest(
    val currentPassword: String,
    val newPassword: String,
) {
    override fun toString() = "ChangePasswordRequest()"
}

data class MeResponse(
    val email: String,
    val displayName: String,
    val players: List<PlayerDto>,
    /** False until the first-login wizard is finished or skipped (ADR 0021). */
    val onboarded: Boolean,
)

/** BCrypt reads at most 72 bytes; longer passwords would be silently truncated, so they are refused. */
const val PASSWORD_MIN_CHARS = 10
const val PASSWORD_MAX_BYTES = 72
private val EMAIL_PATTERN = Regex("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$")
private const val EMAIL_MAX = 254
private const val DISPLAY_NAME_MAX = 60

/** Serializes registrations so exactly one account can be first and claim the existing data. */
private const val REGISTRATION_LOCK_KEY = 8_017_001L

fun validatePassword(password: String) {
    require(password.length >= PASSWORD_MIN_CHARS) { "Password must be at least $PASSWORD_MIN_CHARS characters" }
    require(password.toByteArray(Charsets.UTF_8).size <= PASSWORD_MAX_BYTES) { "Password must be at most $PASSWORD_MAX_BYTES bytes" }
}

@Service
class AuthService(
    private val accountRepository: AccountRepository,
    private val accountPlayerRepository: AccountPlayerRepository,
    private val userService: UserService,
    private val passwordEncoder: PasswordEncoder,
    private val jdbc: JdbcTemplate,
) {
    private val log = LoggerFactory.getLogger(AuthService::class.java)

    /**
     * Create an account linked to its own chess.com player. The very first account also claims the
     * data that existed before accounts (ADR 0017): every other existing player becomes a followed
     * player, and unowned training rows become this account's. Only WHERE-scoped updates of null
     * account_id columns; nothing is deleted or overwritten (AGENTS rule 11).
     */
    @Transactional
    fun register(request: RegisterRequest): AccountPrincipal {
        val email = request.email.trim()
        require(email.length <= EMAIL_MAX && EMAIL_PATTERN.matches(email)) { "Enter a valid email address" }
        validatePassword(request.password)
        val username = requireValidUsername(request.chesscomUsername)
        val displayName = request.displayName?.trim()?.takeIf { it.isNotEmpty() } ?: username
        require(displayName.length <= DISPLAY_NAME_MAX) { "Display name must be at most $DISPLAY_NAME_MAX characters" }

        jdbc.execute("SELECT pg_advisory_xact_lock($REGISTRATION_LOCK_KEY)")
        if (accountRepository.findByEmailIgnoreCase(email) != null) {
            throw ConflictException("An account with this email already exists")
        }
        val player = userService.findOrCreateByUsername(username)
        if (accountPlayerRepository.existsByUserIdAndRelation(player.id!!, RELATION_SELF)) {
            throw ConflictException("That chess.com username already belongs to an account")
        }
        val first = accountRepository.count() == 0L

        val account =
            accountRepository.saveAndFlush(
                AccountEntity(email = email, passwordHash = passwordEncoder.encode(request.password)!!, displayName = displayName),
            )
        val accountId = account.id!!
        // Flushed: the claim below is plain SQL and must see the account and its own player.
        accountPlayerRepository.saveAndFlush(AccountPlayerEntity(accountId, player.id!!, RELATION_SELF))
        if (first) claimExistingData(accountId)
        log.info("Registered account id={} first={}", accountId, first)
        return AccountPrincipal(accountId, account.email, null)
    }

    /** Internal for tests: the claim the first registration runs (ADR 0017). */
    internal fun claimExistingData(accountId: UUID) {
        val followed =
            jdbc.update(
                """
                INSERT INTO account_players (account_id, user_id, relation)
                SELECT ?, u.id, 'following' FROM users u
                WHERE u.kind = 'chesscom'  -- never the library player of the master games (ADR 0024)
                  AND NOT EXISTS (SELECT 1 FROM account_players ap WHERE ap.user_id = u.id)
                """,
                accountId,
            )
        val attempts = jdbc.update("UPDATE puzzle_attempts SET account_id = ? WHERE account_id IS NULL", accountId)
        val schedule = jdbc.update("UPDATE review_schedule SET account_id = ? WHERE account_id IS NULL", accountId)
        val sessions = jdbc.update("UPDATE practice_sessions SET account_id = ? WHERE account_id IS NULL", accountId)
        log.info(
            "First account claimed existing data: {} followed player(s), {} attempt(s), {} schedule row(s), {} session(s)",
            followed,
            attempts,
            schedule,
            sessions,
        )
    }

    fun me(accountId: UUID): MeResponse {
        val account = accountRepository.findById(accountId).orElseThrow { IllegalStateException("Account missing") }
        return MeResponse(
            account.email,
            account.displayName,
            accountPlayerRepository.findLinked(accountId).map { it.toDto() },
            onboarded = account.onboardedAt != null,
        )
    }

    /** Returns false when the current password is wrong. */
    @Transactional
    fun changePassword(
        accountId: UUID,
        request: ChangePasswordRequest,
    ): Boolean {
        val account = accountRepository.findById(accountId).orElseThrow { IllegalStateException("Account missing") }
        if (!passwordEncoder.matches(request.currentPassword, account.passwordHash)) return false
        validatePassword(request.newPassword)
        account.passwordHash = passwordEncoder.encode(request.newPassword)!!
        account.passwordChangedAt = Instant.now()
        accountRepository.save(account)
        log.info("Password changed for account id={}", accountId)
        return true
    }
}
