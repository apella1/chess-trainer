package me.apella.chesstrainer

import me.apella.chesstrainer.accounts.AccountPrincipal
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf
import org.springframework.test.web.servlet.request.RequestPostProcessor
import java.util.UUID
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.testcontainers.service.connection.ServiceConnection
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
import org.testcontainers.containers.PostgreSQLContainer

/**
 * Base class for integration tests.
 * Starts one real PostgreSQL 16 container for the whole test JVM (singleton container pattern)
 * and wires it into Spring's datasource using @ServiceConnection.
 *
 * Why singleton: Spring caches application contexts across test classes. With a per-class
 * `@Container`, the container restarts for each class while the cached context keeps pointing
 * at it, so later classes can hit a fresh, unmigrated database ("relation users does not
 * exist"). Testcontainers stops the container when the JVM exits (Ryuk).
 *
 * Auto-configures MockMvc for HTTP testing.
 * Subclasses mock external services (e.g. ChesscomClient) as needed.
 */
// The practice flag sweep runs on the real clock; tests call it themselves (ADR 0040 §2).
@SpringBootTest(properties = ["chess-trainer.practice.flag-sweep=false"])
@AutoConfigureMockMvc
abstract class IntegrationTestBase {
    @Autowired
    private lateinit var baseJdbc: JdbcTemplate

    /**
     * Sign the request in as the account whose own player (ADR 0017) is the chess.com user
     * [username], with a CSRF token. The player row and the account are created on first use.
     * Training rows a test inserted for that player directly (user_id only) are attached to the
     * account, as the first-registration claim does for live data.
     */
    protected fun signedIn(username: String): RequestPostProcessor {
        val name = username.lowercase()
        baseJdbc.update(
            "INSERT INTO users (chesscom_username, display_name) VALUES (?, ?) ON CONFLICT (chesscom_username) DO NOTHING",
            name,
            name,
        )
        val userId = baseJdbc.queryForObject("SELECT id FROM users WHERE chesscom_username = ?", UUID::class.java, name)!!
        val existing =
            baseJdbc.queryForList(
                "SELECT account_id FROM account_players WHERE user_id = ? AND relation = 'self'",
                UUID::class.java,
                userId,
            )
        val accountId =
            existing.firstOrNull() ?: UUID.randomUUID().also { id ->
                baseJdbc.update(
                    "INSERT INTO accounts (id, email, password_hash, display_name) VALUES (?, ?, 'x', ?)",
                    id,
                    "$name-$id@test.local",
                    name,
                )
                baseJdbc.update("INSERT INTO account_players (account_id, user_id, relation) VALUES (?, ?, 'self')", id, userId)
            }
        for (table in listOf("puzzle_attempts", "review_schedule", "practice_sessions")) {
            baseJdbc.update("UPDATE $table SET account_id = ? WHERE user_id = ? AND account_id IS NULL", accountId, userId)
        }
        return signedInAccount(accountId, name)
    }

    /** Sign in as an existing account. */
    protected fun signedInAccount(
        accountId: UUID,
        email: String = "test",
    ): RequestPostProcessor {
        val principal = AccountPrincipal(accountId, email, null)
        val auth = UsernamePasswordAuthenticationToken.authenticated(principal, null, principal.authorities)
        return RequestPostProcessor { request -> csrf().postProcessRequest(authentication(auth).postProcessRequest(request)) }
    }

    companion object {
        @ServiceConnection
        @JvmStatic
        val postgres: PostgreSQLContainer<*> = PostgreSQLContainer("postgres:16").apply { start() }
    }
}
