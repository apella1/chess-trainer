package me.apella.chesstrainer.sync

import org.springframework.beans.factory.annotation.Value
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Component
import org.springframework.web.client.RestClient
import java.io.BufferedReader
import java.io.InputStreamReader

/** Lichess answered 429: wait a minute before the next request (ADR 0028). */
class LichessRateLimitedException : RuntimeException("Lichess rate limit reached")

/** Lichess has no such user (or the account is closed). */
class LichessUserNotFoundException(
    username: String,
) : RuntimeException("Lichess user $username not found")

/**
 * The one Lichess request the app makes (ADR 0028): a user's standard games as a PGN stream, oldest
 * first, from [sinceMs]. Checked against the lichess-org/api OpenAPI spec on 2026-12-01.
 */
@Component
class LichessClient(
    @param:Value("\${lichess.base-url:https://lichess.org}") private val baseUrl: String,
    @param:Value("\${lichess.user-agent:ChessTrainer/1.0 (self-hosted chess training app)}") private val userAgent: String,
) {
    private val client by lazy {
        RestClient
            .builder()
            .baseUrl(baseUrl)
            .defaultHeader("User-Agent", userAgent)
            .build()
    }

    /** Calls [onGame] with each game's PGN as it arrives. */
    fun streamGames(
        username: String,
        sinceMs: Long?,
        onGame: (String) -> Unit,
    ) {
        client
            .get()
            .uri { b ->
                b
                    .path("/api/games/user/{username}")
                    .queryParam("perfType", STANDARD_PERF_TYPES)
                    .queryParam("clocks", true)
                    .queryParam("opening", true)
                    .queryParam("sort", "dateAsc")
                    .apply { if (sinceMs != null) queryParam("since", sinceMs) }
                    .build(username)
            }.header("Accept", "application/x-chess-pgn")
            .exchange { _, response ->
                when {
                    response.statusCode.value() == HttpStatus.TOO_MANY_REQUESTS.value() -> throw LichessRateLimitedException()
                    response.statusCode.value() == HttpStatus.NOT_FOUND.value() -> throw LichessUserNotFoundException(username)
                    !response.statusCode.is2xxSuccessful -> throw IllegalStateException("Lichess answered ${response.statusCode.value()}")
                }
                BufferedReader(InputStreamReader(response.body, Charsets.UTF_8)).use { reader ->
                    LichessPgn.split(reader.lineSequence(), onGame)
                }
            }
    }

    companion object {
        /** Standard chess at every speed; variants are left out (ADR 0028). */
        const val STANDARD_PERF_TYPES = "ultraBullet,bullet,blitz,rapid,classical,correspondence"
    }
}
