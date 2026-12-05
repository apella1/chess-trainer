package me.apella.chesstrainer.selfreview

import me.apella.chesstrainer.accounts.Trainer
import me.apella.chesstrainer.common.ConflictException
import me.apella.chesstrainer.common.NotFoundException
import me.apella.chesstrainer.common.PagedResponse
import me.apella.chesstrainer.diagnosis.SERIOUS_TIME_CLASSES
import me.apella.chesstrainer.games.GameRepository
import me.apella.chesstrainer.games.toSummary
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import tools.jackson.module.kotlin.jacksonObjectMapper
import tools.jackson.module.kotlin.readValue
import java.sql.Timestamp
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.UUID

/** Serious games played within this many days are queued for review (ADR 0036 §4). */
const val REVIEW_QUEUE_DAYS = 30L

/** The theme of a player-made puzzle on a move the classifier did not flag. */
const val DRILL_THEME = "drill"

private val UCI = Regex("^[a-h][1-8][a-h][1-8][qrbn]?$")

/** A game's decisive own move and the position before it (ADR 0036 §1, used by ADR 0037 §3). */
data class DecisiveMove(
    val gameId: UUID,
    val runId: UUID,
    val userId: UUID,
    val result: String?,
    val ply: Int,
    val san: String,
    val fenBefore: String,
    val playerWinPctBefore: Double,
    val playerWinPctAfter: Double,
)

/** Self-review counts for the weekly report and the plan (ADR 0036 §5). */
data class ReviewStats(
    val seriousGames: Int,
    val seriousReviewed: Int,
    val selfReviews: Int,
    val turningPointsFound: Int,
    val turningPointsTotal: Int,
)

/**
 * Turning points, review-it-yourself, Drill this and the review queue (ADR 0036). Only the
 * account's own player's analyzed games take part: followed players stay read-only.
 */
@Service
class SelfReviewService(
    private val jdbc: JdbcTemplate,
    private val gameRepository: GameRepository,
) {
    private val mapper = jacksonObjectMapper()

    /** Tests move "now" to check the queue window. */
    var clock: Clock = Clock.systemUTC()

    private data class GameFacts(
        val userId: UUID,
        val userColor: String?,
        val result: String?,
        val runId: UUID?,
        val source: String,
    )

    private data class PlyRow(
        val facts: PlyFacts,
        val uci: String?,
        val fenBefore: String,
        val classification: String?,
        val bestUci: String?,
        val lines: List<EngineLine>,
        val mistakeType: String?,
    )

    private data class EngineLine(
        val firstUci: String?,
        val winPct: Double,
    )

    private fun game(gameId: UUID): GameFacts =
        jdbc
            .query(
                "SELECT user_id, user_color, result, current_run_id, source FROM games WHERE id = ?",
                { rs, _ ->
                    GameFacts(
                        rs.getObject("user_id", UUID::class.java),
                        rs.getString("user_color"),
                        rs.getString("result"),
                        rs.getObject("current_run_id", UUID::class.java),
                        rs.getString("source"),
                    )
                },
                gameId,
            ).firstOrNull() ?: throw NotFoundException("Game $gameId not found")

    /** True when [userId] is the account's practice player: its practice games are its own (ADR 0039 §1). */
    private fun isPracticePlayer(
        userId: UUID,
        trainer: Trainer,
    ) = jdbc
        .queryForList(
            "SELECT 1 FROM account_players WHERE account_id = ? AND user_id = ? AND relation = 'practice'",
            trainer.accountId,
            userId,
        ).isNotEmpty()

    /** Why [trainer] cannot self-review or drill this game, or null when it can. */
    private fun refusal(
        g: GameFacts,
        trainer: Trainer,
    ): String? =
        when {
            g.userId != trainer.selfUserId && !isPracticePlayer(g.userId, trainer) -> "Only your own games can be reviewed and drilled."
            g.runId == null -> "This game has not been analyzed yet."
            g.userColor == null -> "Your colour in this game is unknown."
            else -> null
        }

    private fun plies(
        gameId: UUID,
        runId: UUID,
    ): List<PlyRow> =
        jdbc.query(
            """
            SELECT m.ply, m.color, m.san, m.uci, m.fen_before, me.win_pct_before, me.win_pct_after, me.win_pct_loss,
                   me.classification, me.best_uci, me.pv_json::text AS pv,
                   (SELECT mk.type FROM mistakes mk WHERE mk.move_eval_id = me.id LIMIT 1) AS mistake_type
            FROM moves m
            LEFT JOIN move_evals me ON me.move_id = m.id AND me.run_id = ?
            WHERE m.game_id = ?
            ORDER BY m.ply
            """,
            { rs, _ ->
                PlyRow(
                    facts =
                        PlyFacts(
                            ply = rs.getInt("ply"),
                            color = rs.getString("color"),
                            san = rs.getString("san"),
                            winPctBefore = rs.getObject("win_pct_before") as Double?,
                            winPctAfter = rs.getObject("win_pct_after") as Double?,
                            winPctLoss = rs.getObject("win_pct_loss") as Double?,
                        ),
                    uci = rs.getString("uci"),
                    fenBefore = rs.getString("fen_before"),
                    classification = rs.getString("classification"),
                    bestUci = rs.getString("best_uci"),
                    lines = parseLines(rs.getString("pv")),
                    mistakeType = rs.getString("mistake_type"),
                )
            },
            runId,
            gameId,
        )

    private fun parseLines(json: String?): List<EngineLine> {
        if (json.isNullOrBlank()) return emptyList()
        val raw: List<Map<String, Any?>> = runCatching { mapper.readValue<List<Map<String, Any?>>>(json) }.getOrElse { emptyList() }
        return raw.map { line ->
            val moves = line["moves"] as? List<*>
            EngineLine(
                firstUci = moves?.firstOrNull()?.toString(),
                winPct = winPct((line["score_cp"] as? Number)?.toInt(), (line["mate"] as? Number)?.toInt()),
            )
        }
    }

    /** The turning points of [gameId]'s current run, or null when it has none. */
    fun turningPoints(gameId: UUID): TurningPointsDto? {
        val g = game(gameId)
        val runId = g.runId ?: return null
        return TurningPointsDto(
            runId,
            TURNING_POINTS_VERSION,
            TurningPoints.of(plies(gameId, runId).map { it.facts }, g.userColor, g.result),
        )
    }

    /**
     * The own move that lost or drew [gameId] (its `decisive` turning point, ADR 0036 §1) with the
     * position before it, or null when the game has none (won, unanalyzed, or recovered later).
     * Endgame play-out starts from it (ADR 0037 §3).
     */
    fun decisiveOwnMove(gameId: UUID): DecisiveMove? {
        val g = game(gameId)
        val runId = g.runId ?: return null
        val rows = plies(gameId, runId)
        val point =
            TurningPoints
                .of(rows.map { it.facts }, g.userColor, g.result)
                .firstOrNull { it.ownMove && KIND_DECISIVE in it.kinds } ?: return null
        val row = rows.first { it.facts.ply == point.ply }
        return DecisiveMove(
            gameId,
            runId,
            g.userId,
            g.result,
            point.ply,
            point.san,
            row.fenBefore,
            point.playerWinPctBefore,
            point.playerWinPctAfter,
        )
    }

    // --- Self-review ---

    fun state(
        gameId: UUID,
        trainer: Trainer,
    ): SelfReviewStateDto {
        val g = game(gameId)
        val reason = refusal(g, trainer)
        val attempt = latestAttempt(gameId, trainer.accountId, g.runId)
        val canReview = reason == null && (attempt == null || attempt.stale)
        return SelfReviewStateDto(canReview = canReview, reason = reason, attempt = attempt)
    }

    private fun latestAttempt(
        gameId: UUID,
        accountId: UUID,
        currentRun: UUID?,
    ): SelfReviewDto? =
        jdbc
            .query(
                """
                SELECT id, run_id, turning_points_version, created_at, found, total, result::text AS result
                FROM self_reviews WHERE game_id = ? AND account_id = ? ORDER BY created_at DESC LIMIT 1
                """,
                { rs, _ ->
                    val result = mapper.readValue<SelfReviewResult>(rs.getString("result"))
                    val runId = rs.getObject("run_id", UUID::class.java)
                    SelfReviewDto(
                        id = rs.getObject("id", UUID::class.java),
                        gameId = gameId,
                        runId = runId,
                        turningPointsVersion = rs.getString("turning_points_version"),
                        createdAt = rs.getTimestamp("created_at").toInstant(),
                        found = rs.getInt("found"),
                        total = rs.getInt("total"),
                        turningPoints = result.turningPoints,
                        marks = result.marks,
                        stale = runId != currentRun,
                    )
                },
                gameId,
                accountId,
            ).firstOrNull()

    @Transactional
    fun submit(
        gameId: UUID,
        trainer: Trainer,
        request: SelfReviewRequest,
    ): SelfReviewDto {
        val g = game(gameId)
        refusal(g, trainer)?.let { throw IllegalArgumentException(it) }
        val runId = g.runId!!
        val rows = plies(gameId, runId)
        val byPly = rows.associateBy { it.facts.ply }
        val marks = request.marks.distinctBy { it.ply }.sortedBy { it.ply }
        marks.forEach { m ->
            require(m.ply in byPly) { "Ply ${m.ply} is not in this game" }
            m.proposedUci?.let { require(UCI.matches(it)) { "Proposed move ${m.proposedUci} is not a UCI move" } }
            require(m.proposedUci == null || byPly.getValue(m.ply).facts.color == g.userColor) {
                "A better move can be proposed only for your own moves"
            }
        }
        val exists =
            jdbc.queryForObject(
                "SELECT count(*) FROM self_reviews WHERE account_id = ? AND game_id = ? AND run_id = ?",
                Int::class.java,
                trainer.accountId,
                gameId,
                runId,
            )!! > 0
        if (exists) throw ConflictException("You already reviewed this game")

        val result = score(TurningPoints.of(rows.map { it.facts }, g.userColor, g.result), marks, byPly, g.userColor!!)
        val found = result.turningPoints.count { it.found }
        jdbc.update(
            """
            INSERT INTO self_reviews (account_id, user_id, game_id, run_id, turning_points_version, marks, result, found, total, created_at)
            VALUES (?, ?, ?, ?, ?, CAST(? AS jsonb), CAST(? AS jsonb), ?, ?, ?)
            """,
            trainer.accountId,
            g.userId,
            gameId,
            runId,
            TURNING_POINTS_VERSION,
            mapper.writeValueAsString(marks),
            mapper.writeValueAsString(result),
            found,
            result.turningPoints.size,
            Timestamp.from(clock.instant()),
        )
        return latestAttempt(gameId, trainer.accountId, runId)!!
    }

    private fun score(
        points: List<TurningPoint>,
        marks: List<SelfReviewMark>,
        byPly: Map<Int, PlyRow>,
        userColor: String,
    ): SelfReviewResult {
        fun near(
            a: Int,
            b: Int,
        ) = kotlin.math.abs(a - b) <= MATCH_WINDOW_PLIES

        val scored =
            points.map { tp ->
                val by = marks.map { it.ply }.filter { near(it, tp.ply) }.minByOrNull { kotlin.math.abs(it - tp.ply) }
                ScoredTurningPoint(tp, found = by != null, foundBy = by)
            }
        val results =
            marks.map { m ->
                val row = byPly.getValue(m.ply)
                MarkResult(
                    ply = m.ply,
                    san = row.facts.san,
                    color = row.facts.color,
                    ownMove = row.facts.color == userColor,
                    turningPointPly = points.map { it.ply }.filter { near(m.ply, it) }.minByOrNull { kotlin.math.abs(it - m.ply) },
                    playedClassification = row.classification,
                    playedLoss = row.facts.winPctLoss,
                    bestUci = row.bestUci,
                    proposal = m.proposedUci?.let { judge(it, row) },
                )
            }
        return SelfReviewResult(scored, results)
    }

    /** Grades a proposed move from the stored engine facts only (ADR 0036 §2, AGENTS rule 5). */
    private fun judge(
        uci: String,
        row: PlyRow,
    ): ProposalVerdict {
        val best = row.lines.firstOrNull()
        val bestUci = row.bestUci ?: best?.firstUci
        if (uci == bestUci) return ProposalVerdict(uci, "best", 0.0, bestUci = bestUci)
        val line = row.lines.drop(1).firstOrNull { it.firstUci == uci }
        if (line != null && best != null) {
            val loss = round1((best.winPct - line.winPct).coerceAtLeast(0.0))
            return ProposalVerdict(uci, grade(loss), loss, bestUci = bestUci)
        }
        if (uci == row.uci && row.facts.winPctLoss != null) {
            val loss = round1(row.facts.winPctLoss.coerceAtLeast(0.0))
            return ProposalVerdict(uci, grade(loss), loss, bestUci = bestUci)
        }
        // Outside the stored lines: no better than the last stored line.
        val bound =
            if (best != null && row.lines.size > 1) round1((best.winPct - row.lines.last().winPct).coerceAtLeast(0.0)) else null
        return ProposalVerdict(uci, "unchecked", atLeastLoss = bound?.takeIf { it >= GOOD_MAX_LOSS }, bestUci = bestUci)
    }

    private fun round1(v: Double) = kotlin.math.round(v * 10) / 10

    // --- Drill this ---

    @Transactional
    fun drill(
        gameId: UUID,
        trainer: Trainer,
        ply: Int,
    ): DrillDto {
        val g = game(gameId)
        refusal(g, trainer)?.let { throw IllegalArgumentException(it) }
        val row = plies(gameId, g.runId!!).firstOrNull { it.facts.ply == ply } ?: throw NotFoundException("Ply $ply is not in this game")
        require(row.facts.color == g.userColor) { "Only your own moves can be drilled" }
        val solution = row.bestUci ?: row.lines.firstOrNull()?.firstUci
        requireNotNull(solution) { "The engine has no best move for this position" }
        val gap =
            if (row.lines.size > 1) round1((row.lines[0].winPct - row.lines[1].winPct).coerceAtLeast(0.0)) else null
        val themes = listOf(row.mistakeType ?: DRILL_THEME)

        // One active own puzzle per position: serialize concurrent drills of the same FEN.
        jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(? || ':' || ?, 0))", g.userId.toString(), row.fenBefore)
        val existing =
            jdbc
                .query(
                    "SELECT id FROM puzzles WHERE user_id = ? AND source = 'own_game' AND active AND fen = ? ORDER BY created_at LIMIT 1",
                    { rs, _ -> rs.getObject("id", UUID::class.java) },
                    g.userId,
                    row.fenBefore,
                ).firstOrNull()
        val puzzleId =
            existing ?: jdbc.queryForObject(
                """
                INSERT INTO puzzles (user_id, source, origin, fen, side_to_move, solution_uci, themes, source_game_id, source_ply, source_run_id)
                VALUES (?, 'own_game', 'player', ?, ?, CAST(? AS jsonb), CAST(? AS jsonb), ?, ?, ?)
                RETURNING id
                """,
                UUID::class.java,
                g.userId,
                row.fenBefore,
                row.facts.color,
                mapper.writeValueAsString(listOf(solution)),
                mapper.writeValueAsString(themes),
                gameId,
                ply,
                g.runId,
            )!!
        // Due now in the account's schedule (an existing row only moves earlier, never later).
        jdbc.update(
            """
            INSERT INTO review_schedule (puzzle_id, user_id, account_id, box, due_at)
            VALUES (?, ?, ?, 1, now())
            ON CONFLICT (puzzle_id, user_id) DO UPDATE SET due_at = LEAST(review_schedule.due_at, now())
            """,
            puzzleId,
            trainer.selfUserId,
            trainer.accountId,
        )
        val storedThemes =
            if (existing == null) {
                themes
            } else {
                mapper.readValue<List<String>>(
                    jdbc.queryForObject("SELECT themes::text FROM puzzles WHERE id = ?", String::class.java, existing)!!,
                )
            }
        return DrillDto(
            puzzleId = puzzleId,
            created = existing == null,
            solutionUci = solution,
            clearBest = gap == null || gap >= CLEAR_BEST_GAP,
            gapToSecond = gap,
            themes = storedThemes,
        )
    }

    // --- Review queue ---

    private fun queueWhere() =
        """
        g.user_id = ? AND g.current_run_id IS NOT NULL AND g.time_class = ANY(CAST(? AS text[]))
          AND g.played_at >= ?
          AND NOT EXISTS (SELECT 1 FROM self_reviews s WHERE s.game_id = g.id AND s.account_id = ?)
        """

    private fun queueArgs(trainer: Trainer): Array<Any> =
        arrayOf(
            trainer.selfUserId,
            SERIOUS_TIME_CLASSES.toTypedArray(),
            Timestamp.from(clock.instant().minus(Duration.ofDays(REVIEW_QUEUE_DAYS))),
            trainer.accountId,
        )

    fun queueCount(trainer: Trainer): Int =
        jdbc.queryForObject("SELECT count(*) FROM games g WHERE ${queueWhere()}", Int::class.java, *queueArgs(trainer))!!

    fun queue(
        trainer: Trainer,
        page: Int,
        size: Int,
    ): PagedResponse<ReviewQueueItemDto> {
        require(page >= 0 && size in 1..100) { "page must be ≥ 0 and size 1–100" }
        val ids =
            jdbc.query(
                "SELECT g.id FROM games g WHERE ${queueWhere()} ORDER BY g.played_at DESC, g.id LIMIT ? OFFSET ?",
                { rs, _ -> rs.getObject("id", UUID::class.java) },
                *queueArgs(trainer),
                size,
                page * size,
            )
        val games = gameRepository.findAllById(ids).associateBy { it.id }
        val items =
            ids.mapNotNull { id ->
                games[id]?.let { ReviewQueueItemDto(it.toSummary(), turningPoints(id)?.points?.size ?: 0) }
            }
        return PagedResponse.of(items, page, size, queueCount(trainer).toLong())
    }

    // --- Counts for the plan and the weekly report ---

    /** Self-reviews the account submitted in [from, to). */
    fun submittedBetween(
        accountId: UUID,
        from: Instant,
        to: Instant,
    ): Int =
        jdbc.queryForObject(
            "SELECT count(*) FROM self_reviews WHERE account_id = ? AND created_at >= ? AND created_at < ?",
            Int::class.java,
            accountId,
            Timestamp.from(from),
            Timestamp.from(to),
        )!!

    /**
     * Serious analyzed games of [trainer]'s own player played in [from, to), how many of them the account
     * self-reviewed (at any time), and the self-reviews submitted in the period.
     */
    fun stats(
        trainer: Trainer,
        from: Instant,
        to: Instant,
    ): ReviewStats {
        val (games, reviewed) =
            jdbc.queryForObject(
                """
                SELECT count(*) AS games,
                       count(*) FILTER (WHERE EXISTS (SELECT 1 FROM self_reviews s WHERE s.game_id = g.id AND s.account_id = ?)) AS reviewed
                FROM games g
                WHERE g.user_id = ? AND g.current_run_id IS NOT NULL AND g.time_class = ANY(CAST(? AS text[]))
                  AND g.played_at >= ? AND g.played_at < ?
                """,
                { rs, _ -> rs.getInt("games") to rs.getInt("reviewed") },
                trainer.accountId,
                trainer.selfUserId,
                SERIOUS_TIME_CLASSES.toTypedArray(),
                Timestamp.from(from),
                Timestamp.from(to),
            )!!
        return jdbc.queryForObject(
            """
            SELECT count(*) AS n, coalesce(sum(found), 0) AS found, coalesce(sum(total), 0) AS total
            FROM self_reviews WHERE account_id = ? AND created_at >= ? AND created_at < ?
            """,
            { rs, _ -> ReviewStats(games, reviewed, rs.getInt("n"), rs.getInt("found"), rs.getInt("total")) },
            trainer.accountId,
            Timestamp.from(from),
            Timestamp.from(to),
        )!!
    }
}
