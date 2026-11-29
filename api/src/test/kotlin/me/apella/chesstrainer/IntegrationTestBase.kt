package me.apella.chesstrainer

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
@SpringBootTest
@AutoConfigureMockMvc
abstract class IntegrationTestBase {
    companion object {
        @ServiceConnection
        @JvmStatic
        val postgres: PostgreSQLContainer<*> = PostgreSQLContainer("postgres:16").apply { start() }
    }
}
