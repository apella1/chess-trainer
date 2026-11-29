package me.apella.chesstrainer.stats

import me.apella.chesstrainer.users.UserService
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Service

data class SeverityBreakdown(
    val blunders: Int = 0,
    val mistakes: Int = 0,
    val inaccuracies: Int = 0,
)

data class WeaknessEntry(
    val type: String,
    val count: Int,
    val ratePerHundred: Double,
    val frequencyPct: Double = 0.0,
    val phases: Map<String, Int> = emptyMap(),
    val severity: SeverityBreakdown = SeverityBreakdown(),
)

data class WeaknessesResponse(
    val username: String,
    val totalUserMoves: Int,
    val analyzedGames: Int,
    val weaknesses: List<WeaknessEntry>,
)

data class TrendPoint(
    val period: String,
    val type: String,
    val count: Int,
    val totalMoves: Int,
    val ratePerHundred: Double,
)

data class TrendsResponse(
    val username: String,
    val periods: Int,
    val trends: List<TrendPoint>,
)

@Service
class StatsService(
    private val userService: UserService,
    private val jdbcTemplate: JdbcTemplate,
) {
    fun getWeaknesses(
        username: String,
        phase: String? = null,
    ): WeaknessesResponse {
        val user =
            userService.findByUsername(username)
                ?: return WeaknessesResponse(username, 0, 0, emptyList())

        val userId = user.id!!

        // Total user moves across all analyzed games (only user's own moves)
        val totalMoves =
            jdbcTemplate.queryForObject(
                """
                SELECT count(*) FROM moves mo
                JOIN games g ON mo.game_id = g.id
                WHERE g.user_id = ?
                  AND g.current_run_id IS NOT NULL
                  AND mo.color = g.user_color
                """,
                Int::class.java,
                userId,
            ) ?: 0

        // Analyzed game count
        val analyzedGames =
            jdbcTemplate.queryForObject(
                "SELECT count(*) FROM games WHERE user_id = ? AND current_run_id IS NOT NULL",
                Int::class.java,
                userId,
            ) ?: 0

        if (totalMoves == 0) {
            return WeaknessesResponse(username, 0, analyzedGames, emptyList())
        }

        val normalizedPhase = if (phase.isNullOrBlank() || phase.equals("all", ignoreCase = true)) null else phase.lowercase()

        // The user's own mistakes (F23: legacy rows include the opponent's) from each game's
        // current analysis run (V12), grouped by type, phase, and severity classification.
        val rows =
            jdbcTemplate.queryForList(
                """
                SELECT COALESCE(m.type, 'other') as type,
                       COALESCE(m.phase, 'middlegame') as phase,
                       COALESCE(me.classification, 'mistake') as classification,
                       count(*) as cnt
                FROM mistakes m
                JOIN move_evals me ON m.move_eval_id = me.id
                JOIN moves mo ON me.move_id = mo.id
                JOIN games g ON m.game_id = g.id
                WHERE m.user_id = ?
                  AND me.run_id = g.current_run_id
                  AND mo.color = g.user_color
                  AND (CAST(? AS text) IS NULL OR m.phase = ?)
                GROUP BY m.type, m.phase, me.classification
                ORDER BY m.type, m.phase
                """,
                userId,
                normalizedPhase,
                normalizedPhase,
            )

        data class TypeAccumulator(
            val phases: MutableMap<String, Int> = mutableMapOf(),
            var blunders: Int = 0,
            var mistakes: Int = 0,
            var inaccuracies: Int = 0,
        )

        val byType = mutableMapOf<String, TypeAccumulator>()
        var totalMistakesCount = 0

        for (row in rows) {
            val type = row["type"] as String
            val p = row["phase"] as String
            val classification = (row["classification"] as? String)?.lowercase() ?: "mistake"
            val cnt = (row["cnt"] as Number).toInt()

            val acc = byType.getOrPut(type) { TypeAccumulator() }
            acc.phases[p] = (acc.phases[p] ?: 0) + cnt
            totalMistakesCount += cnt

            when (classification) {
                "blunder" -> acc.blunders += cnt
                "inaccuracy" -> acc.inaccuracies += cnt
                else -> acc.mistakes += cnt
            }
        }

        val weaknesses =
            byType
                .map { (type, acc) ->
                    val total = acc.phases.values.sum()
                    val rate = total * 100.0 / totalMoves
                    val freq =
                        if (totalMistakesCount > 0) {
                            Math.round((total * 100.0 / totalMistakesCount) * 10.0) / 10.0
                        } else {
                            0.0
                        }
                    WeaknessEntry(
                        type = type,
                        count = total,
                        ratePerHundred = Math.round(rate * 100.0) / 100.0,
                        frequencyPct = freq,
                        phases = acc.phases,
                        severity =
                            SeverityBreakdown(
                                blunders = acc.blunders,
                                mistakes = acc.mistakes,
                                inaccuracies = acc.inaccuracies,
                            ),
                    )
                }.sortedByDescending { it.ratePerHundred }

        return WeaknessesResponse(
            username = username,
            totalUserMoves = totalMoves,
            analyzedGames = analyzedGames,
            weaknesses = weaknesses,
        )
    }

    /**
     * Trend data: mistake rates by type per rolling 2-week window.
     * Groups analyzed games by the month they were played, computes
     * mistake rate per 100 moves for each type per period.
     */
    fun getTrends(
        username: String,
        periods: Int = 6,
    ): TrendsResponse {
        val user =
            userService.findByUsername(username)
                ?: return TrendsResponse(username, 0, emptyList())

        val userId = user.id!!

        val rows =
            jdbcTemplate.queryForList(
                """
            -- Moves and mistakes are counted separately and joined per period, so mistakes are not
            -- multiplied by the number of moves in the game (F23). Both count the user's own
            -- moves only, and mistakes only from each game's current run (V12).
            WITH ug AS (
                SELECT id, user_color, current_run_id, to_char(played_at, 'YYYY-MM') AS period
                FROM games
                WHERE user_id = ? AND current_run_id IS NOT NULL AND played_at IS NOT NULL
            ),
            mv AS (
                SELECT ug.period, count(*) AS move_count
                FROM ug JOIN moves mo ON mo.game_id = ug.id AND mo.color = ug.user_color
                GROUP BY ug.period
            ),
            mk AS (
                SELECT ug.period, COALESCE(m.type, 'other') AS type, count(*) AS mistake_count
                FROM ug
                JOIN mistakes m ON m.game_id = ug.id
                JOIN move_evals me ON me.id = m.move_eval_id AND me.run_id = ug.current_run_id
                JOIN moves mo ON mo.id = me.move_id AND mo.color = ug.user_color
                GROUP BY ug.period, COALESCE(m.type, 'other')
            )
            SELECT mv.period,
                   COALESCE(mk.type, 'other') AS type,
                   COALESCE(mk.mistake_count, 0) AS mistake_count,
                   mv.move_count
            FROM mv LEFT JOIN mk ON mk.period = mv.period
            ORDER BY mv.period DESC, mistake_count DESC
            """,
                userId,
            )

        val distinctPeriods = rows.map { it["period"] as String }.distinct().take(periods)
        val filtered = rows.filter { (it["period"] as String) in distinctPeriods }

        val trends =
            filtered.map { row ->
                val mistakeCount = (row["mistake_count"] as Number).toInt()
                val moveCount = (row["move_count"] as Number).toInt()
                TrendPoint(
                    period = row["period"] as String,
                    type = row["type"] as String,
                    count = mistakeCount,
                    totalMoves = moveCount,
                    ratePerHundred =
                        if (moveCount > 0) {
                            Math.round(mistakeCount * 100.0 / moveCount * 100) / 100.0
                        } else {
                            0.0
                        },
                )
            }

        return TrendsResponse(username, distinctPeriods.size, trends)
    }
}
