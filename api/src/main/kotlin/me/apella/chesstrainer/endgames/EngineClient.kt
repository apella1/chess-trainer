package me.apella.chesstrainer.endgames

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import org.springframework.beans.factory.annotation.Value
import org.springframework.http.HttpStatusCode
import org.springframework.http.MediaType
import org.springframework.stereotype.Component
import org.springframework.web.client.RestClient
import org.springframework.web.client.RestClientException
import tools.jackson.module.kotlin.jacksonObjectMapper
import tools.jackson.module.kotlin.readValue

data class MoveRef(
    val uci: String,
    val san: String,
)

data class ScoreFacts(
    val cp: Int?,
    val mate: Int?,
)

data class EngineInfo(
    val name: String,
    val depth: Int,
)

/** The engine service's answer to one play-out move (ADR 0037 §1): chess facts only. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PlayoutFacts(
    val legal: Boolean,
    val error: String? = null,
    val playerMove: MoveRef? = null,
    val promoted: Boolean = false,
    val fenAfterPlayer: String? = null,
    val gameOverAfterPlayer: String? = null,
    val defenderBareKing: Boolean = false,
    val playerCanMate: Boolean = false,
    val playerScore: ScoreFacts? = null,
    val playerWinPct: Double? = null,
    val engineMove: MoveRef? = null,
    val fen: String? = null,
    val gameOverAfterEngine: String? = null,
    val engine: EngineInfo? = null,
)

/** The engine service is not reachable or refused the request for its own reasons (HTTP 503). */
class EngineUnavailableException(
    message: String,
) : RuntimeException(message)

/** Talks to the engine service. An interface so tests replace it without Stockfish. */
interface EngineClient {
    fun move(
        startFen: String,
        moves: List<String>,
        move: String,
    ): PlayoutFacts
}

@Component
class HttpEngineClient(
    @Value("\${engine.url:http://engine:8090}") baseUrl: String,
) : EngineClient {
    private val client = RestClient.builder().baseUrl(baseUrl).build()
    private val mapper = jacksonObjectMapper()

    override fun move(
        startFen: String,
        moves: List<String>,
        move: String,
    ): PlayoutFacts {
        val body =
            try {
                client
                    .post()
                    .uri("/playout/move")
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(mapper.writeValueAsString(mapOf("startFen" to startFen, "moves" to moves, "move" to move)))
                    .retrieve()
                    .onStatus(HttpStatusCode::isError) { _, response ->
                        val text = response.body.readAllBytes().decodeToString()
                        val error = runCatching { mapper.readValue<Map<String, Any?>>(text)["error"]?.toString() }.getOrNull()
                        if (response.statusCode.value() == 400) throw IllegalArgumentException(error ?: "The engine refused the move")
                        throw EngineUnavailableException(error ?: "The engine service answered ${response.statusCode.value()}")
                    }.body(String::class.java)
            } catch (e: RestClientException) {
                throw EngineUnavailableException("The engine service is not running, so positions cannot be played out right now.")
            }
        return mapper.readValue<PlayoutFacts>(body ?: throw EngineUnavailableException("The engine service gave no answer"))
    }
}
