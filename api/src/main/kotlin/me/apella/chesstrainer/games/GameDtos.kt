package me.apella.chesstrainer.games

import me.apella.chesstrainer.selfreview.TurningPointsDto
import java.time.Instant
import java.util.UUID

data class GameSummaryDto(
    val id: UUID,
    val playedAt: Instant?,
    val timeClass: String?,
    val timeControl: String?,
    val userColor: String?,
    val result: String?,
    val userRating: Int?,
    val oppRating: Int?,
    val oppUsername: String?,
    val eco: String?,
    val openingName: String?,
    val analysisStatus: String,
    /** `chesscom`, `lichess` (ADR 0028), `pgn_upload`, or `library`. */
    val source: String = "chesscom",
)

data class MoveWithEval
    @JvmOverloads
    constructor(
        val ply: Int,
        val color: String,
        val san: String,
        val fenAfter: String,
        val classification: String?,
        val winPctBefore: Double?,
        val winPctAfter: Double?,
        val winPctLoss: Double?,
        val bestUci: String?,
        val isMistake: Boolean,
        /** The engine's best line from the position before this move, in UCI (up to 10 moves). */
        val pvUci: List<String> = emptyList(),
    )

data class GameDetailDto(
    val id: UUID,
    val playedAt: Instant?,
    val timeClass: String?,
    val timeControl: String?,
    val userColor: String?,
    val result: String?,
    val termination: String?,
    val userRating: Int?,
    val oppRating: Int?,
    val oppUsername: String?,
    val eco: String?,
    val openingName: String?,
    val pgn: String,
    val analysisStatus: String,
    val moves: List<MoveWithEval> = emptyList(),
    /** Set for a master game of the training library (ADR 0024); null for a player's own game. */
    val master: MasterGameInfo? = null,
    /** Engine-derived turning points of the current run (ADR 0036); null when not analyzed. */
    val turningPoints: TurningPointsDto? = null,
    /** A practice game against the engine (ADR 0039): kept out of rated statistics. */
    val practice: Boolean = false,
)

/** Who played a master game, where, and under what license, from its PGN headers. */
data class MasterGameInfo(
    val white: String,
    val black: String,
    val event: String?,
    val year: String?,
    val result: String?,
    val theme: String?,
    val sourceUrl: String?,
    val license: String?,
)

data class GameUploadResponse(
    val imported: Int,
    val skipped: Int,
    val message: String,
)

fun GameEntity.toSummary() =
    GameSummaryDto(
        id = id!!,
        playedAt = playedAt,
        timeClass = timeClass,
        timeControl = timeControl,
        userColor = userColor,
        result = result,
        userRating = userRating,
        oppRating = oppRating,
        oppUsername = oppUsername,
        eco = eco,
        openingName = openingName,
        analysisStatus = analysisStatus,
        source = source,
    )

fun GameEntity.toDetail(
    moves: List<MoveWithEval> = emptyList(),
    master: MasterGameInfo? = null,
    turningPoints: TurningPointsDto? = null,
) = GameDetailDto(
    id = id!!,
    playedAt = playedAt,
    timeClass = timeClass,
    timeControl = timeControl,
    userColor = userColor,
    result = result,
    termination = termination,
    userRating = userRating,
    oppRating = oppRating,
    oppUsername = oppUsername,
    eco = eco,
    openingName = openingName,
    pgn = pgn,
    analysisStatus = analysisStatus,
    moves = moves,
    master = master,
    turningPoints = turningPoints,
    practice = source == "practice",
)
