package me.apella.chesstrainer.explorer

import me.apella.chesstrainer.accounts.PlayerAccess
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Service
import java.util.UUID
import kotlin.math.round

/** ADR 0030: the band, window, and gates. */
object ExplorerRules {
    const val BAND_MIN = 1000
    const val BAND_MAX = 1400 // exclusive
    const val OPENING_PLY_LIMIT = 24 // worker classify.OPENING_PLY_LIMIT
    const val MIN_GAMES = 10
    const val MIN_REPEATS = 2
    const val TOP_MISTAKES = 5
    val MISTAKE_CLASSIFICATIONS = setOf("mistake", "blunder")

    /** Words that end an opening's family name in chess.com's names, which have no colon. */
    private val FAMILY_END = Regex("\\b(Opening|Defense|Defence|Gambit|Game|Attack|System)\\b")
    private val NOT_AN_OPENING = setOf("", "?", "undefined")

    /**
     * The opening family: the part before `:` (Lichess-style names), else the name up to its first
     * family word ("Caro Kann Defense Advance Variation" → "Caro Kann Defense"), else the whole
     * name. Null for names that say nothing ("Undefined").
     */
    fun family(openingName: String): String? {
        val name = openingName.trim()
        if (name.lowercase() in NOT_AN_OPENING) return null
        if (':' in name) return name.substringBefore(':').trim()
        val end = FAMILY_END.find(name) ?: return name
        return name.substring(0, end.range.last + 1)
    }

    /** Placement, side to move, castling, en passant: the move counters do not change the position. */
    fun positionKey(fen: String): String = fen.split(" ").take(4).joinToString(" ")

    fun per100(
        mistakes: Int,
        moves: Int,
    ): Double = if (moves == 0) 0.0 else round(mistakes * 1000.0 / moves) / 10.0
}

private data class BandMove(
    val gameId: UUID,
    val sideKey: String,
    val moveKey: String,
    val playedAtMs: Long,
    val openingName: String,
    val ply: Int,
    val san: String,
    val uci: String,
    val fen: String,
    val classification: String?,
    val bestUci: String?,
    val winPctLoss: Double?,
) {
    val isMistake get() = classification in ExplorerRules.MISTAKE_CLASSIFICATIONS
    val position get() = ExplorerRules.positionKey(fen)
}

@Service
class ExplorerService(
    private val jdbc: JdbcTemplate,
    private val access: PlayerAccess,
) {
    fun explore(): ExplorerResponse {
        val accountId = access.accountId()
        val version =
            jdbc
                .queryForList(
                    """
                    SELECT ar.classifier_version FROM games g
                    JOIN analysis_runs ar ON ar.id = g.current_run_id
                    WHERE g.user_id IN (SELECT user_id FROM account_players WHERE account_id = ?)
                      AND g.source = 'chesscom' AND ar.classifier_version ~ '^[0-9]+$'
                    ORDER BY CAST(ar.classifier_version AS integer) DESC LIMIT 1
                    """,
                    String::class.java,
                    accountId,
                ).firstOrNull()
        val otherSources =
            jdbc.queryForObject(
                """
                SELECT count(*) FROM games g
                WHERE g.user_id IN (SELECT user_id FROM account_players WHERE account_id = ?)
                  AND g.current_run_id IS NOT NULL AND g.source NOT IN ('chesscom', 'practice')
                """,
                Int::class.java,
                accountId,
            ) ?: 0
        val moves = if (version == null) emptyList() else bandMoves(accountId, version)

        val families =
            moves
                .groupBy { ExplorerRules.family(it.openingName) }
                .mapNotNull { (name, familyMoves) -> name?.let { family(it, familyMoves) } }
                .sortedWith(compareByDescending<FamilyDto> { it.gameSides }.thenBy { it.name })

        return ExplorerResponse(
            bandMin = ExplorerRules.BAND_MIN,
            bandMax = ExplorerRules.BAND_MAX,
            classifierVersion = version,
            gameSides = moves.map { it.sideKey }.toSet().size,
            otherSourceGames = otherSources,
            minGames = ExplorerRules.MIN_GAMES,
            minRepeats = ExplorerRules.MIN_REPEATS,
            openingPlies = ExplorerRules.OPENING_PLY_LIMIT,
            families = families,
        )
    }

    /**
     * Opening moves of the account's players' analyzed chess.com games whose mover was rated in the
     * band, one row per game and ply even when two linked players share the game.
     */
    private fun bandMoves(
        accountId: UUID,
        version: String,
    ): List<BandMove> {
        val rows =
            jdbc.query(
                """
                SELECT g.id AS game_id, g.external_id, g.played_at, g.opening_name, mo.ply, mo.color, mo.san,
                       mo.uci, mo.fen_before, me.classification, me.best_uci, me.win_pct_loss
                FROM games g
                JOIN analysis_runs ar ON ar.id = g.current_run_id
                JOIN move_evals me ON me.run_id = g.current_run_id
                JOIN moves mo ON mo.id = me.move_id
                WHERE g.user_id IN (SELECT user_id FROM account_players WHERE account_id = ?)
                  AND g.source = 'chesscom' AND ar.classifier_version = ?
                  AND g.opening_name IS NOT NULL AND mo.ply <= ?
                  -- Prune whole games first (0.9 s to 0.06 s on the live data), then each move.
                  AND ((g.user_rating >= ? AND g.user_rating < ?) OR (g.opp_rating >= ? AND g.opp_rating < ?))
                  AND (CASE WHEN mo.color = g.user_color THEN g.user_rating ELSE g.opp_rating END) >= ?
                  AND (CASE WHEN mo.color = g.user_color THEN g.user_rating ELSE g.opp_rating END) < ?
                """,
                { rs, _ ->
                    val externalId = rs.getString("external_id")
                    BandMove(
                        gameId = rs.getObject("game_id", UUID::class.java),
                        sideKey = "$externalId/${rs.getString("color")}",
                        moveKey = "$externalId/${rs.getInt("ply")}",
                        playedAtMs = rs.getTimestamp("played_at")?.time ?: 0L,
                        openingName = rs.getString("opening_name"),
                        ply = rs.getInt("ply"),
                        san = rs.getString("san"),
                        uci = rs.getString("uci"),
                        fen = rs.getString("fen_before"),
                        classification = rs.getString("classification"),
                        bestUci = rs.getString("best_uci"),
                        winPctLoss = rs.getObject("win_pct_loss")?.let { (it as Number).toDouble() },
                    )
                },
                accountId,
                version,
                ExplorerRules.OPENING_PLY_LIMIT,
                ExplorerRules.BAND_MIN,
                ExplorerRules.BAND_MAX,
                ExplorerRules.BAND_MIN,
                ExplorerRules.BAND_MAX,
                ExplorerRules.BAND_MIN,
                ExplorerRules.BAND_MAX,
            )
        return rows.distinctBy { it.moveKey }
    }

    private fun family(
        name: String,
        moves: List<BandMove>,
    ): FamilyDto? {
        val sides = moves.map { it.sideKey }.toSet().size
        if (sides < ExplorerRules.MIN_GAMES) return null
        val mistakes = moves.count { it.isMistake }
        val variations =
            moves
                .groupBy { it.openingName }
                .map { (variation, vm) ->
                    val vMistakes = vm.count { it.isMistake }
                    VariationDto(
                        variation,
                        vm.map { it.sideKey }.toSet().size,
                        vm.size,
                        vMistakes,
                        ExplorerRules.per100(vMistakes, vm.size),
                    )
                }.filter { it.gameSides >= ExplorerRules.MIN_GAMES }
                .sortedWith(compareByDescending<VariationDto> { it.gameSides }.thenBy { it.name })
        return FamilyDto(
            name = name,
            gameSides = sides,
            moves = moves.size,
            mistakes = mistakes,
            mistakesPer100 = ExplorerRules.per100(mistakes, moves.size),
            variations = variations,
            commonMistakes = commonMistakes(moves),
        )
    }

    private fun commonMistakes(moves: List<BandMove>): List<CommonMistakeDto> {
        val reachedBy = moves.groupBy { it.position }.mapValues { (_, m) -> m.map { it.sideKey }.toSet().size }
        return moves
            .filter { it.isMistake }
            .groupBy { it.position to it.uci }
            .filterValues { group -> group.map { it.sideKey }.toSet().size >= ExplorerRules.MIN_REPEATS }
            .map { (key, group) ->
                val example = group.maxBy { it.playedAtMs }
                val losses = group.mapNotNull { it.winPctLoss }
                CommonMistakeDto(
                    fen = example.fen,
                    ply = example.ply,
                    san = example.san,
                    uci = example.uci,
                    bestUci = example.bestUci,
                    times = group.map { it.sideKey }.toSet().size,
                    reached = reachedBy[key.first] ?: 0,
                    avgWinPctLoss = if (losses.isEmpty()) 0.0 else round(losses.average() * 10) / 10.0,
                    exampleGameId = example.gameId,
                )
            }.sortedWith(compareByDescending<CommonMistakeDto> { it.times }.thenByDescending { it.avgWinPctLoss })
            .take(ExplorerRules.TOP_MISTAKES)
    }
}
