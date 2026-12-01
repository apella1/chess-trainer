package me.apella.chesstrainer.accounts

import me.apella.chesstrainer.IntegrationTestBase
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf
import org.springframework.test.web.servlet.MockMvc
import org.springframework.transaction.annotation.Transactional
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import jakarta.servlet.http.Cookie
import org.springframework.test.web.servlet.ResultActions
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder
import java.util.UUID

/** ADR 0017: registration, login sessions, CSRF, and 401 on every protected endpoint. */
class AuthIntegrationTest : IntegrationTestBase() {
    @Autowired
    private lateinit var mockMvc: MockMvc

    @Autowired
    private lateinit var jdbc: JdbcTemplate

    private fun uniq() = UUID.randomUUID().toString().take(8)

    /** The browser's cookie jar: Spring Session finds the login by the SESSION cookie. */
    private class Jar {
        var cookie: Cookie? = null

        fun send(b: MockHttpServletRequestBuilder): MockHttpServletRequestBuilder = cookie?.let { b.cookie(it) } ?: b

        fun keep(r: ResultActions): ResultActions {
            r.andReturn().response.getCookie("SESSION")?.let { cookie = if (it.maxAge == 0) null else it }
            return r
        }
    }

    private fun register(
        email: String,
        password: String,
        username: String,
        jar: Jar = Jar(),
    ) = jar.keep(
        mockMvc.perform(
            jar.send(
                post("/api/auth/register")
                    .with(csrf())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""{"email":"$email","password":"$password","chesscomUsername":"$username"}"""),
            ),
        ),
    )

    @Test
    fun `protected endpoints return 401 without a session`() {
        for (url in listOf("/api/games", "/api/players", "/api/auth/me", "/api/jobs/summary", "/api/sessions/today", "/api/stats/weaknesses")) {
            mockMvc.perform(get(url)).andExpect(status().isUnauthorized)
        }
        mockMvc.perform(get("/api/status")).andExpect(status().isOk)
        mockMvc.perform(get("/api/users").with(signedIn("legacy-${uniq()}"))).andExpect(status().isNotFound)
    }

    @Test
    fun `mutating requests need a CSRF token`() {
        mockMvc
            .perform(
                post("/api/auth/login")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""{"email":"x@y.z","password":"whatever-123"}"""),
            ).andExpect(status().isForbidden)
        mockMvc.perform(get("/api/auth/csrf")).andExpect(status().isNoContent)
    }

    @Test
    fun `register signs in, me shows the own player, and the password is never returned or stored in clear`() {
        val u = "reg${uniq()}"
        val session = Jar()
        register("$u@Example.com", "correct horse battery", u, session)
            .andExpect(status().isCreated)
            .andExpect(jsonPath("$.email").value("$u@Example.com"))
            .andExpect(jsonPath("$.players[0].username").value(u))
            .andExpect(jsonPath("$.players[0].relation").value("self"))
            .andExpect(jsonPath("$.password").doesNotExist())
            .andExpect(jsonPath("$.passwordHash").doesNotExist())

        val body = mockMvc.perform(session.send(get("/api/auth/me"))).andExpect(status().isOk).andReturn().response.contentAsString
        assertFalse(body.contains("correct horse"))
        val hash = jdbc.queryForObject("SELECT password_hash FROM accounts WHERE lower(email) = ?", String::class.java, "$u@example.com")!!
        assertTrue(hash.startsWith("\$2a\$12\$"), "BCrypt strength 12")
    }

    @Test
    fun `registration rejects duplicates and weak input`() {
        val u = "dup${uniq()}"
        register("$u@example.com", "correct horse battery", u).andExpect(status().isCreated)
        register("${u.uppercase()}@EXAMPLE.com", "correct horse battery", "other${uniq()}").andExpect(status().isConflict)
        register("new${uniq()}@example.com", "correct horse battery", u).andExpect(status().isConflict)
        register("short${uniq()}@example.com", "short", "p${uniq()}").andExpect(status().isBadRequest)
        register("long${uniq()}@example.com", "x".repeat(73), "p${uniq()}").andExpect(status().isBadRequest)
        register("not-an-email", "correct horse battery", "p${uniq()}").andExpect(status().isBadRequest)
        register("bad${uniq()}@example.com", "correct horse battery", "no spaces!").andExpect(status().isBadRequest)
    }

    @Test
    fun `login, logout, and wrong passwords`() {
        val u = "log${uniq()}"
        register("$u@example.com", "correct horse battery", u).andExpect(status().isCreated)
        val login = { pw: String, s: Jar ->
            s.keep(
                mockMvc.perform(
                    s.send(
                        post("/api/auth/login")
                            .with(csrf())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""{"email":"$u@example.com","password":"$pw"}"""),
                    ),
                ),
            )
        }
        login("wrong password!!", Jar()).andExpect(status().isUnauthorized)

        val session = Jar()
        login("correct horse battery", session).andExpect(status().isOk).andExpect(jsonPath("$.players[0].username").value(u))
        val before = session.cookie!!
        mockMvc.perform(session.send(get("/api/players"))).andExpect(status().isOk)
        session.keep(mockMvc.perform(session.send(post("/api/auth/logout").with(csrf())))).andExpect(status().isNoContent)
        // The old session cookie no longer works: the session was deleted server side.
        mockMvc.perform(get("/api/players").cookie(before)).andExpect(status().isUnauthorized)
    }

    @Test
    fun `password change needs the current password`() {
        val u = "pw${uniq()}"
        val session = Jar()
        register("$u@example.com", "correct horse battery", u, session).andExpect(status().isCreated)
        val change = { current: String, next: String ->
            mockMvc.perform(
                session.send(post("/api/auth/password"))
                    .with(csrf())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""{"currentPassword":"$current","newPassword":"$next"}"""),
            )
        }
        change("not the password", "another long password").andExpect(status().isUnauthorized)
        change("correct horse battery", "tiny").andExpect(status().isBadRequest)
        change("correct horse battery", "another long password").andExpect(status().isNoContent)
        mockMvc
            .perform(
                post("/api/auth/login")
                    .with(csrf())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""{"email":"$u@example.com","password":"another long password"}"""),
            ).andExpect(status().isOk)
    }

    @Autowired
    private lateinit var authService: AuthService

    @Test
    fun `the first-registration claim links unowned players and adopts only unowned training`() {
        // Data as it exists before accounts: an owner, a studied opponent, unowned training rows.
        val owner = "own${uniq()}"
        val opponent = "opp${uniq()}"
        val ownerId = UUID.randomUUID()
        val oppId = UUID.randomUUID()
        for ((id, name) in listOf(ownerId to owner, oppId to opponent)) {
            jdbc.update("INSERT INTO users (id, chesscom_username, display_name) VALUES (?, ?, ?)", id, name, name)
        }
        val puzzle = UUID.randomUUID()
        jdbc.update("INSERT INTO puzzles (id, user_id, fen, side_to_move) VALUES (?, ?, ?, 'white')", puzzle, oppId, "8/8/8/8/8/8/8/K6k w - - 0 1 $puzzle")
        jdbc.update("INSERT INTO puzzle_attempts (puzzle_id, user_id, solved) VALUES (?, ?, true)", puzzle, ownerId)
        jdbc.update("INSERT INTO review_schedule (puzzle_id, user_id, box) VALUES (?, ?, 2)", puzzle, oppId)
        jdbc.update("INSERT INTO practice_sessions (user_id, puzzles_total, puzzles_solved) VALUES (?, 3, 2)", ownerId)
        // A row that already belongs to another account must not move.
        val other = UUID.randomUUID()
        jdbc.update("INSERT INTO accounts (id, email, password_hash, display_name) VALUES (?, ?, 'x', 'o')", other, "other-$other@test.local")
        jdbc.update("INSERT INTO practice_sessions (user_id, account_id, puzzles_total, puzzles_solved) VALUES (?, ?, 1, 1)", ownerId, other)

        val account = UUID.randomUUID()
        jdbc.update("INSERT INTO accounts (id, email, password_hash, display_name) VALUES (?, ?, 'x', ?)", account, "$owner@test.local", owner)
        jdbc.update("INSERT INTO account_players (account_id, user_id, relation) VALUES (?, ?, 'self')", account, ownerId)
        authService.claimExistingData(account)

        val relation = { u: UUID ->
            jdbc.queryForObject("SELECT relation FROM account_players WHERE account_id = ? AND user_id = ?", String::class.java, account, u)
        }
        assertEquals("self", relation(ownerId))
        assertEquals("following", relation(oppId))
        // The library player of the master games (ADR 0024) is never followed.
        val library =
            jdbc.queryForObject(
                "SELECT count(*) FROM account_players ap JOIN users u ON u.id = ap.user_id WHERE ap.account_id = ? AND u.kind = 'library'",
                Int::class.java,
                account,
            )
        assertEquals(0, library)
        val owned = { table: String ->
            jdbc.queryForObject("SELECT count(*) FROM $table WHERE account_id = ? AND user_id IN (?, ?)", Int::class.java, account, ownerId, oppId)
        }
        assertEquals(1, owned("puzzle_attempts"))
        assertEquals(1, owned("review_schedule"))
        assertEquals(1, owned("practice_sessions"))
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM practice_sessions WHERE account_id = ?", Int::class.java, other))
        // Nothing was deleted or rewritten: training values are intact.
        assertEquals(2, jdbc.queryForObject("SELECT box FROM review_schedule WHERE puzzle_id = ?", Int::class.java, puzzle))
    }

    /**
     * Regression: registering the first account runs the claim right after JPA saves the account,
     * so the account must be flushed first (the claim's FK failed with a 500 in the cold-start
     * check). Runs in a test transaction that is rolled back, so "no accounts yet" can be staged
     * without touching other tests' rows.
     */
    @Test
    @Transactional
    fun `the first registration through the endpoint claims existing players and training`() {
        val owner = "first${uniq()}"
        val opponent = "foe${uniq()}"
        val ownerId = UUID.randomUUID()
        val oppId = UUID.randomUUID()
        for ((id, name) in listOf(ownerId to owner, oppId to opponent)) {
            jdbc.update("INSERT INTO users (id, chesscom_username, display_name) VALUES (?, ?, ?)", id, name, name)
        }
        jdbc.update("INSERT INTO practice_sessions (user_id, puzzles_total, puzzles_solved) VALUES (?, 5, 4)", ownerId)
        jdbc.update("DELETE FROM accounts WHERE id IS NOT NULL") // staged "before accounts"; rolled back

        register("$owner@example.com", "correct horse battery", owner)
            .andExpect(status().isCreated)
            .andExpect(jsonPath("$.players[0].username").value(owner))
            .andExpect(jsonPath("$.players[?(@.username == '$opponent')].relation").value("following"))

        val account = jdbc.queryForObject("SELECT id FROM accounts WHERE lower(email) = ?", UUID::class.java, "$owner@example.com")
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM practice_sessions WHERE account_id = ? AND user_id = ?", Int::class.java, account, ownerId))
    }
}
