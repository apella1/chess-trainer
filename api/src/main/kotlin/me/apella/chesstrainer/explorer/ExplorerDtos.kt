package me.apella.chesstrainer.explorer

import java.util.UUID

/** GET /api/explorer (ADR 0030). Every count is of engine-classified moves by 1000–1399 movers. */
data class ExplorerResponse(
    val bandMin: Int,
    val bandMax: Int,
    val classifierVersion: String?,
    /** Analyzed chess.com game-sides with a mover in the band (a game can give two). */
    val gameSides: Int,
    /** Analyzed games of the account's players left out for being Lichess or uploaded games. */
    val otherSourceGames: Int,
    val minGames: Int,
    val minRepeats: Int,
    val openingPlies: Int,
    val families: List<FamilyDto>,
)

data class FamilyDto(
    val name: String,
    val gameSides: Int,
    val moves: Int,
    val mistakes: Int,
    val mistakesPer100: Double,
    val variations: List<VariationDto>,
    val commonMistakes: List<CommonMistakeDto>,
)

data class VariationDto(
    val name: String,
    val gameSides: Int,
    val moves: Int,
    val mistakes: Int,
    val mistakesPer100: Double,
)

data class CommonMistakeDto(
    /** The position before the move (full FEN of the most recent example). */
    val fen: String,
    val ply: Int,
    val san: String,
    val uci: String,
    val bestUci: String?,
    /** Band game-sides that played this move here and the engine called it a mistake or blunder. */
    val times: Int,
    /** Band game-sides that reached this position with the same side to move. */
    val reached: Int,
    val avgWinPctLoss: Double,
    val exampleGameId: UUID,
)
