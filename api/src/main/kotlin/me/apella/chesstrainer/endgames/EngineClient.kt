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

data class MoveCheck(
    val bestUci: String?,
    val bestSan: String?,
    val winPctBest: Double,
    val winPctPlayed: Double,
    val loss: Double,
)

@JsonIgnoreProperties(ignoreUnknown = true)
data class LineMoveFacts(
    val uci: String,
    val san: String,
    val color: String,
    val fenBefore: String,
    val fenAfter: String,
    val check: MoveCheck? = null,
)

/** The engine service's answer to POST /line (ADR 0038 §1). */
@JsonIgnoreProperties(ignoreUnknown = true)
data class LineFacts(
    val legal: Boolean,
    val illegalAt: Int? = null,
    val error: String? = null,
    val moves: List<LineMoveFacts> = emptyList(),
    val engine: EngineInfo? = null,
)

data class ThreatFacts(
    val uci: String,
    val san: String,
    val gainPct: Double,
)

/** The engine service's answer to POST /practice/move (ADR 0039 §2): chess facts and the engine's choice. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PracticeFacts(
    val legal: Boolean,
    val error: String? = null,
    val playerMove: MoveRef? = null,
    val gameOverAfterPlayer: String? = null,
    val engineMove: MoveRef? = null,
    val engineKind: String? = null,
    val engineName: String? = null,
    val thinkMs: Long? = null,
    val fen: String? = null,
    val gameOverAfterEngine: String? = null,
    val threat: ThreatFacts? = null,
    val threatChecked: Boolean = false,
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

    /** Positions and SAN of a line from the initial position; [checkColor]'s moves engine-checked. */
    fun line(
        moves: List<String>,
        checkColor: String?,
    ): LineFacts

    /** The player's [move] (none when the engine moves first) and the engine's reply at [level]; the threat after it when [threat]. */
    fun practiceMove(
        startFen: String,
        moves: List<String>,
        move: String?,
        level: Int,
        threat: Boolean,
    ): PracticeFacts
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
    ): PlayoutFacts = mapper.readValue<PlayoutFacts>(post("/playout/move", mapOf("startFen" to startFen, "moves" to moves, "move" to move)))

    override fun line(
        moves: List<String>,
        checkColor: String?,
    ): LineFacts = mapper.readValue<LineFacts>(post("/line", mapOf("moves" to moves, "checkColor" to checkColor)))

    override fun practiceMove(
        startFen: String,
        moves: List<String>,
        move: String?,
        level: Int,
        threat: Boolean,
    ): PracticeFacts =
        mapper.readValue<PracticeFacts>(
            post("/practice/move", mapOf("startFen" to startFen, "moves" to moves, "move" to move, "level" to level, "threat" to threat)),
        )

    private fun post(
        path: String,
        payload: Map<String, Any?>,
    ): String {
        val body =
            try {
                client
                    .post()
                    .uri(path)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(mapper.writeValueAsString(payload))
                    .retrieve()
                    .onStatus(HttpStatusCode::isError) { _, response ->
                        val text = response.body.readAllBytes().decodeToString()
                        val error = runCatching { mapper.readValue<Map<String, Any?>>(text)["error"]?.toString() }.getOrNull()
                        if (response.statusCode.value() == 400) throw IllegalArgumentException(error ?: "The engine refused the move")
                        throw EngineUnavailableException(error ?: "The engine service answered ${response.statusCode.value()}")
                    }.body(String::class.java)
            } catch (e: RestClientException) {
                throw EngineUnavailableException("The engine service is not running, so moves cannot be played or checked right now.")
            }
        return body ?: throw EngineUnavailableException("The engine service gave no answer")
    }
}
