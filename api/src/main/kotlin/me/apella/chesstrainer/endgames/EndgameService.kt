package me.apella.chesstrainer.endgames

import me.apella.chesstrainer.accounts.Trainer
import me.apella.chesstrainer.common.ConflictException
import me.apella.chesstrainer.common.NotFoundException
import me.apella.chesstrainer.diagnosis.CONVERSION_WIN_PCT
import me.apella.chesstrainer.diagnosis.SAVE_WIN_PCT
import me.apella.chesstrainer.practice.BOX_INTERVALS_HOURS
import me.apella.chesstrainer.practice.MAX_BOX
import me.apella.chesstrainer.selfreview.DecisiveMove
import me.apella.chesstrainer.selfreview.SelfReviewService
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import tools.jackson.module.kotlin.jacksonObjectMapper
import tools.jackson.module.kotlin.readValue
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.UUID

/** Own games played within this many days offer Convert it / Save it positions (ADR 0037 §3). */
const val CONVERSION_WINDOW_DAYS = 90L

/** At most this many of the newest candidate games are checked for a position. */
const val CONVERSION_LIST_MAX = 30

/** The player's move limits for game positions. */
const val GAME_WIN_MOVE_LIMIT = 40
const val GAME_DRAW_MOVE_LIMIT = 30

const val SOURCE_LIBRARY = "library"
const val SOURCE_GAME = "game"
const val KIND_CONVERT = "convert"
const val KIND_SAVE = "save"

/** Bullet games are too fast to learn conversion from. */
private const val EXCLUDED_TIME_CLASS = "bullet"

private val UCI = Regex("^[a-h][1-8][a-h][1-8][qrbn]?$")

/**
 * The endgame library, Convert it / Save it positions and play-out against the engine
 * (ADR 0037). Only the account's own player's games give positions; the engine service supplies
 * chess facts and [PlayoutRules] decides the outcome.
 */
@Service
class EndgameService(
    private val jdbc: JdbcTemplate,
    private val content: EndgameContent,
    private val selfReviews: SelfReviewService,
    private val engine: EngineClient,
) {
    private val mapper = jacksonObjectMapper()

    /** Tests move "now" to check the schedule. */
    var clock: Clock = Clock.systemUTC()

    /** What a play-out starts from. */
    private data class PositionSpec(
        val key: String,
        val source: String,
        val title: String,
        val prompt: String,
        val fen: String,
        val goal: String,
        val moveLimit: Int,
        val gameId: UUID? = null,
        val ply: Int? = null,
    )

    private data class StoredMove(
        val uci: String,
        val san: String,
        val by: String,
        val fen: String,
        val playerWinPct: Double? = null,
    )

    // --- Library ---

    fun overview(trainer: Trainer): EndgamesDto {
        val progress = progress(trainer.accountId)
        val lessons =
            content.library.lessons.map { lesson ->
                val positions =
                    lesson.positions.map { p ->
                        val key = EndgameContent.key(lesson, p)
                        EndgamePositionDto(key, p.id, p.title, p.prompt, p.fen, p.goal, p.moveLimit, p.keyMoveSan, progress[key])
                    }
                EndgameLessonDto(
                    lesson.id,
                    lesson.title,
                    lesson.summary,
                    lesson.paragraphs,
                    positions,
                    positions.count { it.progress?.learned == true },
                )
            }
        val due =
            progress
                .filter { (_, p) -> p.due && p.lastResult == STATUS_FAILED }
                .mapNotNull { (key, p) -> dueItem(trainer.accountId, ProgressRow(key, p)) }
                .sortedBy { it.dueAt }
        return EndgamesDto(lessons, due, lessons.sumOf { it.learned }, lessons.sumOf { it.positions.size })
    }

    private fun dueItem(
        accountId: UUID,
        pr: ProgressRow,
    ): DuePositionDto? {
        content.position(pr.key)?.let { (lesson, p) ->
            return DuePositionDto(pr.key, SOURCE_LIBRARY, "${lesson.title}: ${p.title}", p.goal, pr.dto.dueAt, null)
        }
        val (gameId, _) = parseGameKey(pr.key) ?: return null
        val goal = lastGoal(accountId, pr.key) ?: return null
        val label = if (goal == GOAL_DRAW) "Save it" else "Convert it"
        return DuePositionDto(pr.key, SOURCE_GAME, "$label: a position from your game", goal, pr.dto.dueAt, gameId)
    }

    private fun lastGoal(
        accountId: UUID,
        key: String,
    ): String? =
        jdbc
            .query(
                "SELECT goal FROM endgame_attempts WHERE account_id = ? AND position_key = ? ORDER BY created_at DESC LIMIT 1",
                { rs, _ -> rs.getString(1) },
                accountId,
                key,
            ).firstOrNull()

    // --- Positions from own games ---

    fun conversions(trainer: Trainer): ConversionsDto {
        val since = Timestamp.from(clock.instant().minus(Duration.ofDays(CONVERSION_WINDOW_DAYS)))

        data class Candidate(
            val id: UUID,
            val playedAt: Instant?,
            val timeClass: String?,
            val opponent: String?,
        )
        val candidates =
            jdbc.query(
                """
                SELECT g.id, g.played_at, g.time_class, g.opp_username FROM games g
                WHERE g.user_id = ? AND g.current_run_id IS NOT NULL AND g.played_at >= ?
                  AND g.result IN ('loss', 'draw') AND g.time_class IS DISTINCT FROM ?
                  AND EXISTS (
                    SELECT 1 FROM moves m JOIN move_evals me ON me.move_id = m.id AND me.run_id = g.current_run_id
                    WHERE m.game_id = g.id AND m.color = g.user_color AND me.win_pct_before > ?)
                ORDER BY g.played_at DESC, g.id
                LIMIT ?
                """,
                { rs, _ ->
                    Candidate(
                        rs.getObject("id", UUID::class.java),
                        rs.getTimestamp("played_at")?.toInstant(),
                        rs.getString("time_class"),
                        rs.getString("opp_username"),
                    )
                },
                trainer.selfUserId,
                since,
                EXCLUDED_TIME_CLASS,
                SAVE_WIN_PCT,
                CONVERSION_LIST_MAX,
            )
        val progress = progress(trainer.accountId)
        val positions =
            candidates.mapNotNull { c ->
                val d = selfReviews.decisiveOwnMove(c.id) ?: return@mapNotNull null
                val spec = gameSpec(d)
                ConversionPositionDto(
                    key = spec.key,
                    gameId = c.id,
                    ply = d.ply,
                    kind = if (spec.goal == GOAL_DRAW) KIND_SAVE else KIND_CONVERT,
                    goal = spec.goal,
                    moveLimit = spec.moveLimit,
                    fen = d.fenBefore,
                    playedSan = d.san,
                    playerWinPctBefore = d.playerWinPctBefore,
                    playerWinPctAfter = d.playerWinPctAfter,
                    playedAt = c.playedAt,
                    timeClass = c.timeClass,
                    opponent = c.opponent,
                    result = d.result,
                    progress = progress[spec.key],
                )
            }
        return ConversionsDto(positions, CONVERSION_WINDOW_DAYS)
    }

    private fun gameKey(
        gameId: UUID,
        ply: Int,
    ) = "${EndgameContent.GAME_PREFIX}:$gameId:$ply"

    private fun parseGameKey(key: String): Pair<UUID, Int>? {
        val parts = key.split(":")
        if (parts.size != 3 || parts[0] != EndgameContent.GAME_PREFIX) return null
        val id = runCatching { UUID.fromString(parts[1]) }.getOrNull() ?: return null
        val ply = parts[2].toIntOrNull()?.takeIf { it >= 1 } ?: return null
        return id to ply
    }

    private fun gameSpec(d: DecisiveMove): PositionSpec {
        val convert = d.playerWinPctBefore >= CONVERSION_WIN_PCT
        return PositionSpec(
            key = gameKey(d.gameId, d.ply),
            source = SOURCE_GAME,
            title = if (convert) "Convert it" else "Save it",
            prompt =
                if (convert) {
                    "You were winning here and played ${d.san}. Play it out again and win: reach a won position the engine confirms."
                } else {
                    "You lost this game after ${d.san}. Play it out again and hold the draw."
                },
            fen = d.fenBefore,
            goal = if (convert) GOAL_WIN else GOAL_DRAW,
            moveLimit = if (convert) GAME_WIN_MOVE_LIMIT else GAME_DRAW_MOVE_LIMIT,
            gameId = d.gameId,
            ply = d.ply,
        )
    }

    /** The position behind [key], or a 400/404 when it is not one [trainer] may play. */
    private fun resolve(
        trainer: Trainer,
        key: String,
    ): PositionSpec {
        content.position(key)?.let { (lesson, p) ->
            return PositionSpec(key, SOURCE_LIBRARY, "${lesson.title}: ${p.title}", p.prompt, p.fen, p.goal, p.moveLimit)
        }
        val (gameId, ply) = parseGameKey(key) ?: throw IllegalArgumentException("Unknown position $key")
        val owner =
            jdbc
                .query("SELECT user_id FROM games WHERE id = ?", { rs, _ -> rs.getObject(1, UUID::class.java) }, gameId)
                .firstOrNull() ?: throw NotFoundException("Game $gameId not found")
        require(owner == trainer.selfUserId) { "Only positions from your own games can be played out." }
        val d = selfReviews.decisiveOwnMove(gameId)
        require(d != null && d.ply == ply) { "This game has no position to convert or save at ply $ply." }
        return gameSpec(d)
    }

    // --- Play-out ---

    @Transactional
    fun start(
        trainer: Trainer,
        key: String,
    ): AttemptDto {
        val spec = resolve(trainer, key)
        jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(? || ':' || ?, 0))", trainer.accountId.toString(), key)
        val now = Timestamp.from(clock.instant())
        jdbc.update(
            """
            UPDATE endgame_attempts SET status = ?, end_reason = ?, finished_at = ?
            WHERE account_id = ? AND position_key = ? AND status = ?
            """,
            STATUS_ABANDONED,
            REASON_RESTARTED,
            now,
            trainer.accountId,
            key,
            STATUS_PLAYING,
        )
        val id =
            jdbc.queryForObject(
                """
                INSERT INTO endgame_attempts (account_id, user_id, position_key, source, game_id, ply, start_fen, goal, move_limit, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id
                """,
                UUID::class.java,
                trainer.accountId,
                trainer.selfUserId,
                key,
                spec.source,
                spec.gameId,
                spec.ply,
                spec.fen,
                spec.goal,
                spec.moveLimit,
                now,
            )!!
        return attempt(trainer, id)
    }

    fun attempt(
        trainer: Trainer,
        id: UUID,
    ): AttemptDto {
        val row = row(trainer, id, forUpdate = false)
        val spec = specOf(row)
        val progress = if (row.status == STATUS_PLAYING) null else progress(trainer.accountId)[row.key]
        return row.toDto(spec, progress)
    }

    @Transactional
    fun move(
        trainer: Trainer,
        id: UUID,
        uci: String,
    ): AttemptDto {
        require(UCI.matches(uci)) { "$uci is not a UCI move" }
        val row = row(trainer, id, forUpdate = true)
        if (row.status != STATUS_PLAYING) throw ConflictException("This play-out has ended")
        val facts = engine.move(row.startFen, row.moves.map { it.uci }, uci)
        require(facts.legal) { facts.error ?: "Illegal move $uci" }
        val playerMoves = row.moves.count { it.by == "player" } + 1
        val outcome = PlayoutRules.judge(row.goal, row.moveLimit, playerMoves, facts)

        val moves = row.moves.toMutableList()
        moves += StoredMove(uci, facts.playerMove!!.san, "player", facts.fenAfterPlayer!!, facts.playerWinPct)
        if (outcome?.beforeReply != true) {
            facts.engineMove?.let { moves += StoredMove(it.uci, it.san, "engine", facts.fen!!) }
        }
        val now = Timestamp.from(clock.instant())
        jdbc.update(
            """
            UPDATE endgame_attempts SET moves = CAST(? AS jsonb), status = ?, end_reason = ?, finished_at = ?,
                engine = COALESCE(engine, ?), depth = COALESCE(depth, ?)
            WHERE id = ?
            """,
            mapper.writeValueAsString(moves),
            outcome?.status ?: STATUS_PLAYING,
            outcome?.reason,
            outcome?.let { now },
            facts.engine?.name,
            facts.engine?.depth,
            id,
        )
        outcome?.let { schedule(trainer.accountId, row.key, it.status == STATUS_SUCCESS) }
        return attempt(trainer, id)
    }

    @Transactional
    fun resign(
        trainer: Trainer,
        id: UUID,
    ): AttemptDto {
        val row = row(trainer, id, forUpdate = true)
        if (row.status != STATUS_PLAYING) throw ConflictException("This play-out has ended")
        jdbc.update(
            "UPDATE endgame_attempts SET status = ?, end_reason = ?, finished_at = ? WHERE id = ?",
            STATUS_FAILED,
            REASON_RESIGNED,
            Timestamp.from(clock.instant()),
            id,
        )
        schedule(trainer.accountId, row.key, success = false)
        return attempt(trainer, id)
    }

    /** Leitner step (practice intervals): success moves up a box, failure returns to box 1, due now. */
    private fun schedule(
        accountId: UUID,
        key: String,
        success: Boolean,
    ) {
        val box =
            jdbc
                .query(
                    "SELECT box FROM endgame_schedule WHERE account_id = ? AND position_key = ? FOR UPDATE",
                    { rs, _ -> rs.getInt(1) },
                    accountId,
                    key,
                ).firstOrNull() ?: 1
        val next = if (success) minOf(box + 1, MAX_BOX) else 1
        val now = clock.instant()
        val due = now.plus(Duration.ofHours(BOX_INTERVALS_HOURS[next] ?: 0L))
        jdbc.update(
            """
            INSERT INTO endgame_schedule (account_id, position_key, box, due_at, last_result, attempts, successes, updated_at)
            VALUES (?, ?, ?, ?, ?, 1, ?, ?)
            ON CONFLICT (account_id, position_key) DO UPDATE SET
                box = EXCLUDED.box, due_at = EXCLUDED.due_at, last_result = EXCLUDED.last_result,
                attempts = endgame_schedule.attempts + 1,
                successes = endgame_schedule.successes + EXCLUDED.successes,
                updated_at = EXCLUDED.updated_at
            """,
            accountId,
            key,
            next,
            Timestamp.from(due),
            if (success) STATUS_SUCCESS else STATUS_FAILED,
            if (success) 1 else 0,
            Timestamp.from(now),
        )
    }

    // --- Counts for the plan ---

    /** Play-outs the account finished (success or failure) in [from, to). */
    fun finishedBetween(
        accountId: UUID,
        from: Instant,
        to: Instant,
    ): Int =
        jdbc.queryForObject(
            """
            SELECT count(*) FROM endgame_attempts
            WHERE account_id = ? AND status IN ('success', 'failed') AND finished_at >= ? AND finished_at < ?
            """,
            Int::class.java,
            accountId,
            Timestamp.from(from),
            Timestamp.from(to),
        )!!

    // --- Rows ---

    private data class ProgressRow(
        val key: String,
        val dto: PositionProgressDto,
    )

    private fun progress(accountId: UUID): Map<String, PositionProgressDto> {
        val now = clock.instant()
        return jdbc
            .query(
                "SELECT position_key, box, due_at, last_result, attempts, successes FROM endgame_schedule WHERE account_id = ?",
                { rs, _ ->
                    val dueAt = rs.getTimestamp("due_at").toInstant()
                    rs.getString("position_key") to
                        PositionProgressDto(
                            box = rs.getInt("box"),
                            dueAt = dueAt,
                            due = !dueAt.isAfter(now),
                            lastResult = rs.getString("last_result"),
                            attempts = rs.getInt("attempts"),
                            successes = rs.getInt("successes"),
                            learned = rs.getInt("successes") > 0,
                        )
                },
                accountId,
            ).toMap()
    }

    private data class AttemptRow(
        val id: UUID,
        val key: String,
        val source: String,
        val gameId: UUID?,
        val ply: Int?,
        val startFen: String,
        val goal: String,
        val moveLimit: Int,
        val moves: List<StoredMove>,
        val status: String,
        val endReason: String?,
        val engine: String?,
        val depth: Int?,
        val createdAt: Instant,
        val finishedAt: Instant?,
    )

    private fun row(
        trainer: Trainer,
        id: UUID,
        forUpdate: Boolean,
    ): AttemptRow =
        jdbc
            .query(
                """
                SELECT id, position_key, source, game_id, ply, start_fen, goal, move_limit, moves::text AS moves, status,
                       end_reason, engine, depth, created_at, finished_at
                FROM endgame_attempts WHERE id = ? AND account_id = ? ${if (forUpdate) "FOR UPDATE" else ""}
                """,
                { rs, _ -> rs.toAttempt() },
                id,
                trainer.accountId,
            ).firstOrNull() ?: throw NotFoundException("Play-out $id not found")

    private fun ResultSet.toAttempt() =
        AttemptRow(
            id = getObject("id", UUID::class.java),
            key = getString("position_key"),
            source = getString("source"),
            gameId = getObject("game_id", UUID::class.java),
            ply = getObject("ply") as Int?,
            startFen = getString("start_fen"),
            goal = getString("goal"),
            moveLimit = getInt("move_limit"),
            moves = mapper.readValue<List<StoredMove>>(getString("moves")),
            status = getString("status"),
            endReason = getString("end_reason"),
            engine = getString("engine"),
            depth = getObject("depth") as Int?,
            createdAt = getTimestamp("created_at").toInstant(),
            finishedAt = getTimestamp("finished_at")?.toInstant(),
        )

    /** Title and prompt of a stored attempt: from the library, or rebuilt for a game position. */
    private fun specOf(row: AttemptRow): Pair<String, String> {
        content.position(row.key)?.let { (lesson, p) -> return "${lesson.title}: ${p.title}" to p.prompt }
        val convert = row.goal != GOAL_DRAW
        val title = if (convert) "Convert it" else "Save it"
        val prompt =
            if (convert) {
                "You were winning here. Play it out again and win: reach a won position the engine confirms."
            } else {
                "You lost this game from here. Play it out again and hold the draw."
            }
        return title to prompt
    }

    private fun AttemptRow.toDto(
        spec: Pair<String, String>,
        progress: PositionProgressDto?,
    ) = AttemptDto(
        id = id,
        positionKey = key,
        source = source,
        title = spec.first,
        prompt = spec.second,
        gameId = gameId,
        ply = ply,
        startFen = startFen,
        fen = moves.lastOrNull()?.fen ?: startFen,
        playerColor = if (startFen.split(" ").getOrNull(1) == "b") "black" else "white",
        goal = goal,
        moveLimit = moveLimit,
        playerMoves = moves.count { it.by == "player" },
        moves = moves.map { PlayoutMoveDto(it.uci, it.san, it.by, it.fen, it.playerWinPct) },
        status = status,
        endReason = endReason,
        engine = engine,
        depth = depth,
        createdAt = createdAt,
        finishedAt = finishedAt,
        progress = progress,
    )
}
