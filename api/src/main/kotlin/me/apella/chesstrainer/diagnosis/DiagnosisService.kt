package me.apella.chesstrainer.diagnosis

import me.apella.chesstrainer.accounts.Trainer
import me.apella.chesstrainer.explorer.ExplorerRules
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Service
import java.sql.Timestamp
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

/**
 * What is costing the player the most rating right now (Phase 13, ADR 0033): the player's own
 * mistakes in a window of recent analyzed games, priced in expected points and grouped by type,
 * phase, and opening; how they use the clock; and how often they convert won positions. Derived on
 * read; weekly reports store a snapshot of it.
 */
@Service
class DiagnosisService(
    private val jdbc: JdbcTemplate,
) {
    private data class Game(
        val id: UUID,
        val playedAt: Instant,
        val timeClass: String?,
        val timeControl: String?,
        val result: String?,
        val termination: String?,
        val openingName: String?,
        val opponent: String?,
    )

    private data class Mistake(
        val gameId: UUID,
        val ply: Int,
        val type: String,
        val phase: String,
        val before: Double?,
        val after: Double?,
        val points: Double,
    )

    private data class OwnMove(
        val gameId: UUID,
        val ply: Int,
        val fenAfter: String?,
        val clockMs: Long?,
        val winPctAfter: Double?,
        val winPctLoss: Double?,
    )

    /** The diagnosis of the trainer's own player, from games played before [until] (all games when null). */
    fun diagnose(
        trainer: Trainer,
        until: Instant? = null,
    ): DiagnosisDto {
        val userId = trainer.selfUserId
        val username = jdbc.queryForObject("SELECT chesscom_username FROM users WHERE id = ?", String::class.java, userId)!!
        val end = Timestamp.from(until ?: FAR_FUTURE)
        val version = classifierVersion(userId)
        val all = if (version == null) emptyList() else games(userId, version, end)
        val serious = all.filter { it.timeClass in SERIOUS_TIME_CLASSES }
        val scope = if (serious.size >= MIN_SERIOUS_GAMES) "serious" else "all"
        val window = (if (scope == "serious") serious else all).take(DIAGNOSIS_GAMES)
        if (window.isEmpty()) return empty(username, scope, version)

        val byId = window.associateBy { it.id }
        val since = Timestamp.from(window.minOf { it.playedAt })
        val mistakes = mistakes(userId, since, end).filter { it.gameId in byId }
        val moves = ownMoves(userId, since, end).filter { it.gameId in byId }.groupBy { it.gameId }

        return DiagnosisDto(
            username = username,
            scope = scope,
            games = window.size,
            classifierVersion = version,
            modelVersion = COST_MODEL_VERSION,
            byType = rankTypes(groups(mistakes, byId, window.size) { m, _ -> m.type }),
            byPhase = rank(groups(mistakes, byId, window.size) { m, _ -> m.phase }),
            byOpening = rank(groups(mistakes, byId, window.size) { _, g -> g.openingName?.let { ExplorerRules.family(it) } }),
            clock = clock(window, moves),
            conversion = conversion(window, moves),
            blunders = blunders(moves.values.flatten()),
        )
    }

    private fun blunders(moves: List<OwnMove>): BlunderRateDto {
        val evaluated = moves.filter { it.winPctLoss != null }
        val blunders = evaluated.count { it.winPctLoss!! >= BLUNDER_PCT }
        val rate = if (evaluated.isEmpty()) null else DiagnosisMath.round2(blunders * 100.0 / evaluated.size)
        return BlunderRateDto(evaluated.size, blunders, rate)
    }

    fun trends(trainer: Trainer): TrendsDto {
        val userId = trainer.selfUserId
        val ratings =
            jdbc.query(
                """
                SELECT played_at, time_class, user_rating FROM games
                WHERE user_id = ? AND user_rating IS NOT NULL AND played_at IS NOT NULL AND time_class IS NOT NULL
                ORDER BY played_at
                """,
                { rs, _ -> RatingPointDto(rs.getTimestamp(1).toInstant().toString(), rs.getString(2), rs.getInt(3)) },
                userId,
            )

        data class GameTrend(
            val id: UUID,
            val playedAt: Instant,
            val timeClass: String?,
            val result: String?,
            val avgLoss: Double,
            val best: Double?,
            val worst: Double?,
        )
        val games =
            jdbc
                .query(
                    """
                    SELECT g.id, g.played_at, g.time_class, g.result,
                           avg(GREATEST(COALESCE(me.win_pct_loss, 0), 0)) AS avg_loss,
                           max(me.win_pct_after) AS best, min(me.win_pct_after) AS worst
                    FROM games g
                    JOIN moves mo ON mo.game_id = g.id AND mo.color = g.user_color
                    JOIN move_evals me ON me.move_id = mo.id AND me.run_id = g.current_run_id
                    WHERE g.user_id = ? AND g.played_at IS NOT NULL
                    GROUP BY g.id
                    ORDER BY g.played_at DESC
                    LIMIT ?
                    """,
                    { rs, _ ->
                        GameTrend(
                            rs.getObject(1, UUID::class.java),
                            rs.getTimestamp(2).toInstant(),
                            rs.getString(3),
                            rs.getString(4),
                            rs.getDouble(5),
                            rs.getObject(6) as Double?,
                            rs.getObject(7) as Double?,
                        )
                    },
                    userId,
                    TREND_GAMES,
                ).reversed()

        val serious = games.filter { it.timeClass in SERIOUS_TIME_CLASSES }
        val scoped = if (serious.size >= MIN_SERIOUS_GAMES) serious else games
        val months =
            scoped
                .groupBy { it.playedAt.atZone(ZoneOffset.UTC).let { d -> "%04d-%02d".format(d.year, d.monthValue) } }
                .map { (month, rows) ->
                    val winning = rows.filter { (it.best ?: 0.0) >= CONVERSION_WIN_PCT }
                    val losing = rows.filter { (it.worst ?: 100.0) <= SAVE_WIN_PCT }
                    ConversionMonthDto(
                        month = month,
                        winningGames = winning.size,
                        converted = winning.count { it.result == "win" },
                        losingGames = losing.size,
                        saved = losing.count { it.result != null && it.result != "loss" },
                    )
                }.sortedBy { it.month }

        return TrendsDto(
            ratings = ratings,
            accuracy =
                games.map {
                    AccuracyPointDto(it.id, it.playedAt.toString(), it.timeClass, DiagnosisMath.round2(it.avgLoss))
                },
            conversionByMonth = months,
        )
    }

    private fun empty(
        username: String,
        scope: String,
        version: String?,
    ) = DiagnosisDto(
        username = username,
        scope = scope,
        games = 0,
        classifierVersion = version,
        modelVersion = COST_MODEL_VERSION,
        byType = emptyList(),
        byPhase = emptyList(),
        byOpening = emptyList(),
        clock = ClockProfileDto(0, 0, 0, PhaseSecondsDto(null, null, null), null, 0.0, 0, 0, 0),
        conversion = ConversionDto(0, 0, null, 0, 0, null),
    )

    /** The newest classifier version among the player's current runs (as ADR 0026 §2). */
    private fun classifierVersion(userId: UUID): String? =
        jdbc
            .query(
                """
                SELECT ar.classifier_version FROM games g JOIN analysis_runs ar ON ar.id = g.current_run_id
                WHERE g.user_id = ? AND ar.classifier_version ~ '^[0-9]+$'
                ORDER BY CAST(ar.classifier_version AS integer) DESC LIMIT 1
                """,
                { rs, _ -> rs.getString(1) },
                userId,
            ).firstOrNull()

    private fun games(
        userId: UUID,
        version: String,
        end: Timestamp,
    ): List<Game> =
        jdbc.query(
            """
            SELECT g.id, g.played_at, g.time_class, g.time_control, g.result, g.termination, g.opening_name, g.opp_username
            FROM games g JOIN analysis_runs ar ON ar.id = g.current_run_id
            WHERE g.user_id = ? AND ar.classifier_version = ? AND g.played_at IS NOT NULL AND g.played_at < ?
            ORDER BY g.played_at DESC, g.id
            """,
            { rs, _ ->
                Game(
                    rs.getObject(1, UUID::class.java),
                    rs.getTimestamp(2).toInstant(),
                    rs.getString(3),
                    rs.getString(4),
                    rs.getString(5),
                    rs.getString(6),
                    rs.getString(7),
                    rs.getString(8),
                )
            },
            userId,
            version,
            end,
        )

    private fun mistakes(
        userId: UUID,
        since: Timestamp,
        end: Timestamp,
    ): List<Mistake> =
        jdbc.query(
            """
            SELECT m.game_id, mo.ply, COALESCE(m.type, 'other'), COALESCE(m.phase, 'middlegame'),
                   me.win_pct_before, me.win_pct_after, me.win_pct_loss
            FROM mistakes m
            JOIN move_evals me ON me.id = m.move_eval_id
            JOIN moves mo ON mo.id = me.move_id
            JOIN games g ON g.id = m.game_id
            WHERE g.user_id = ? AND m.user_id = g.user_id
              AND me.run_id = g.current_run_id AND mo.color = g.user_color
              AND g.played_at >= ? AND g.played_at < ?
            """,
            { rs, _ ->
                Mistake(
                    rs.getObject(1, UUID::class.java),
                    rs.getInt(2),
                    rs.getString(3),
                    rs.getString(4),
                    rs.getObject(5) as Double?,
                    rs.getObject(6) as Double?,
                    DiagnosisMath.points(rs.getObject(7) as Double?),
                )
            },
            userId,
            since,
            end,
        )

    private fun ownMoves(
        userId: UUID,
        since: Timestamp,
        end: Timestamp,
    ): List<OwnMove> =
        jdbc.query(
            """
            SELECT mo.game_id, mo.ply, mo.fen_after, mo.clock_ms_remaining, me.win_pct_after, me.win_pct_loss
            FROM moves mo
            JOIN games g ON g.id = mo.game_id
            LEFT JOIN move_evals me ON me.move_id = mo.id AND me.run_id = g.current_run_id
            WHERE g.user_id = ? AND mo.color = g.user_color AND g.played_at >= ? AND g.played_at < ?
            ORDER BY mo.game_id, mo.ply
            """,
            { rs, _ ->
                OwnMove(
                    rs.getObject(1, UUID::class.java),
                    rs.getInt(2),
                    rs.getString(3),
                    rs.getObject(4)?.let { (it as Number).toLong() },
                    rs.getObject(5) as Double?,
                    rs.getObject(6) as Double?,
                )
            },
            userId,
            since,
            end,
        )

    private fun groups(
        mistakes: List<Mistake>,
        games: Map<UUID, Game>,
        windowGames: Int,
        keyOf: (Mistake, Game) -> String?,
    ): List<CostGroupDto> {
        val keyed = mistakes.mapNotNull { m -> games[m.gameId]?.let { g -> keyOf(m, g)?.let { it to m } } }
        return keyed
            .groupBy({ it.first }, { it.second })
            .map { (key, ms) ->
                val points = ms.sumOf { it.points }
                val turning = ms.filter { DiagnosisMath.isResultTurning(it.before, it.after, games[it.gameId]?.result) }
                val evidence =
                    ms
                        .sortedByDescending { it.points }
                        .distinctBy { it.gameId }
                        .take(COST_EVIDENCE_GAMES)
                        .map {
                            val g = games.getValue(it.gameId)
                            CostEvidenceDto(it.gameId, it.ply, g.playedAt.toString(), g.opponent, DiagnosisMath.round2(it.points))
                        }
                CostGroupDto(
                    key = key,
                    mistakes = ms.size,
                    games = ms.map { it.gameId }.distinct().size,
                    pointsLost = DiagnosisMath.round2(points),
                    pointsPerGame = DiagnosisMath.round2(points / windowGames),
                    resultTurningGames = turning.map { it.gameId }.distinct().size,
                    evidence = evidence,
                )
            }
    }

    private fun rank(groups: List<CostGroupDto>): List<CostGroupDto> =
        groups.sortedWith(
            compareByDescending<CostGroupDto> { it.pointsLost }
                .thenByDescending { it.resultTurningGames }
                .thenBy { it.key },
        )

    /** As [rank], with the catch-all type last: it is reported, never a priority. */
    private fun rankTypes(groups: List<CostGroupDto>): List<CostGroupDto> = rank(groups).sortedBy { it.key == OTHER_COST_TYPE }

    private fun clock(
        window: List<Game>,
        moves: Map<UUID, List<OwnMove>>,
    ): ClockProfileDto {
        val seconds = mutableMapOf<String, MutableList<Double>>()
        var included = 0
        var counted = 0
        var troubleMoves = 0
        var troublePoints = 0.0
        var lossesInTrouble = 0
        for (game in window) {
            val control = DiagnosisMath.timeControl(game.timeControl)
            val own = moves[game.id].orEmpty().filter { it.clockMs != null }
            if (control == null || own.isEmpty()) continue
            val (base, inc) = control
            included++
            var previous = base
            var lastInTrouble = false
            for (move in own) {
                val clock = move.clockMs!!
                val spent = (previous + inc - clock).coerceAtLeast(0)
                previous = clock
                seconds.getOrPut(DiagnosisMath.phase(move.ply, move.fenAfter)) { mutableListOf() } += spent / 1000.0
                counted++
                lastInTrouble = clock < base * TIME_TROUBLE_SHARE
                if (lastInTrouble) {
                    troubleMoves++
                    troublePoints += DiagnosisMath.points(move.winPctLoss)
                }
            }
            if (game.result == "loss" && lastInTrouble) lossesInTrouble++
        }

        fun median(phase: String) = DiagnosisMath.median(seconds[phase].orEmpty())?.let(DiagnosisMath::round1)
        return ClockProfileDto(
            games = included,
            excludedGames = window.size - included,
            moves = counted,
            medianSecondsPerMove = PhaseSecondsDto(median("opening"), median("middlegame"), median("endgame")),
            timeTroubleMovesPct = DiagnosisMath.share(troubleMoves, counted),
            timeTroublePointsPerGame = if (included == 0) 0.0 else DiagnosisMath.round2(troublePoints / included),
            lossesOnTime = window.count { DiagnosisMath.isLossOnTime(it.result, it.termination) },
            lossesInTimeTrouble = lossesInTrouble,
            losses = window.count { it.result == "loss" },
        )
    }

    private fun conversion(
        window: List<Game>,
        moves: Map<UUID, List<OwnMove>>,
    ): ConversionDto {
        var winning = 0
        var converted = 0
        var losing = 0
        var saved = 0
        for (game in window) {
            val wins = moves[game.id].orEmpty().mapNotNull { it.winPctAfter }
            if (wins.isEmpty()) continue
            if (wins.max() >= CONVERSION_WIN_PCT) {
                winning++
                if (game.result == "win") converted++
            }
            if (wins.min() <= SAVE_WIN_PCT) {
                losing++
                if (game.result == "win" || game.result == "draw") saved++
            }
        }
        return ConversionDto(winning, converted, DiagnosisMath.share(converted, winning), losing, saved, DiagnosisMath.share(saved, losing))
    }

    private companion object {
        val FAR_FUTURE: Instant = Instant.parse("9999-01-01T00:00:00Z")
    }
}
