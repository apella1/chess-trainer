package me.apella.chesstrainer.repertoire

import me.apella.chesstrainer.accounts.PlayerAccess
import me.apella.chesstrainer.accounts.Trainer
import me.apella.chesstrainer.common.ConflictException
import me.apella.chesstrainer.common.NotFoundException
import me.apella.chesstrainer.diagnosis.CLOCK_OPENING_PLIES
import me.apella.chesstrainer.diagnosis.DiagnosisMath
import me.apella.chesstrainer.endgames.EngineClient
import me.apella.chesstrainer.endgames.LineFacts
import me.apella.chesstrainer.practice.BOX_INTERVALS_HOURS
import me.apella.chesstrainer.practice.MAX_BOX
import me.apella.chesstrainer.training.TrainingContent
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

/** The time class whose rating sets the band when there is no goal (as in the plan). */
private const val DEFAULT_BAND_TIME_CLASS = "rapid"

/**
 * The opening repertoire (ADR 0038): one tree per colour keyed by position, engine-checked lines,
 * a per-position drill, and deviations found in own games.
 */
@Service
class RepertoireService(
    private val jdbc: JdbcTemplate,
    private val engine: EngineClient,
    private val content: TrainingContent,
    private val access: PlayerAccess,
) {
    private val mapper = jacksonObjectMapper()

    /** Tests move "now" to check the drill schedule. */
    var clock: Clock = Clock.systemUTC()

    private data class Row(
        val id: UUID,
        val color: String,
        val positionKey: String,
        val fenBefore: String,
        val fenAfter: String,
        val uci: String,
        val san: String,
        val by: String,
        val path: List<String>,
        val source: String,
        val sourceRef: String?,
        val checkLoss: Double?,
        val checkBestUci: String?,
        val checkBestSan: String?,
        val checkVerdict: String?,
        val flagged: Boolean,
        val createdAt: Instant,
    )

    private fun requireColor(color: String) = require(color in COLORS) { "color is white or black" }

    // --- The tree ---

    private fun rows(
        accountId: UUID,
        color: String,
    ): List<Row> =
        jdbc.query(
            """
            SELECT id, color, position_key, fen_before, fen_after, uci, san, by_side, path_uci::text AS path, source, source_ref,
                   check_loss, check_best_uci, check_best_san, check_verdict, flagged, created_at
            FROM repertoire_moves WHERE account_id = ? AND color = ? AND removed_at IS NULL
            ORDER BY jsonb_array_length(path_uci), created_at
            """,
            { rs, _ -> rs.toRow() },
            accountId,
            color,
        )

    private fun ResultSet.toRow() =
        Row(
            id = getObject("id", UUID::class.java),
            color = getString("color"),
            positionKey = getString("position_key"),
            fenBefore = getString("fen_before"),
            fenAfter = getString("fen_after"),
            uci = getString("uci"),
            san = getString("san"),
            by = getString("by_side"),
            path = mapper.readValue<List<String>>(getString("path")),
            source = getString("source"),
            sourceRef = getString("source_ref"),
            checkLoss = getObject("check_loss") as Double?,
            checkBestUci = getString("check_best_uci"),
            checkBestSan = getString("check_best_san"),
            checkVerdict = getString("check_verdict"),
            flagged = getBoolean("flagged"),
            createdAt = getTimestamp("created_at").toInstant(),
        )

    private fun Row.toDto() =
        RepertoireMoveDto(
            id = id,
            positionKey = positionKey,
            afterKey = RepertoireRules.positionKey(fenAfter),
            fenBefore = fenBefore,
            fenAfter = fenAfter,
            uci = uci,
            san = san,
            by = by,
            ply = path.size + 1,
            path = path,
            source = source,
            sourceRef = sourceRef,
            check = checkLoss?.let { MoveCheckDto(it, checkBestUci, checkBestSan, checkVerdict ?: RepertoireRules.verdict(it)) },
            flagged = flagged,
            createdAt = createdAt,
        )

    fun tree(
        trainer: Trainer,
        color: String,
    ): RepertoireDto {
        requireColor(color)
        val rating = rating(trainer)
        val rows = rows(trainer.accountId, color)
        return RepertoireDto(
            color = color,
            rating = rating,
            maxPlayerMoves = RepertoireRules.maxPlayerMoves(rating),
            moves = rows.map { it.toDto() },
            positions = rows.count { it.by == SIDE_PLAYER },
            due = dueCount(trainer.accountId, color),
        )
    }

    /** The player's latest rating in the goal's time class (rapid without a goal). */
    private fun rating(trainer: Trainer): Int? {
        val timeClass =
            jdbc
                .query(
                    "SELECT time_class FROM training_goals WHERE account_id = ? AND replaced_at IS NULL",
                    { rs, _ -> rs.getString(1) },
                    trainer.accountId,
                ).firstOrNull() ?: DEFAULT_BAND_TIME_CLASS
        return jdbc
            .query(
                """
                SELECT user_rating FROM games WHERE user_id = ? AND time_class = ? AND user_rating IS NOT NULL
                  AND played_at IS NOT NULL ORDER BY played_at DESC LIMIT 1
                """,
                { rs, _ -> rs.getInt(1) },
                trainer.selfUserId,
                timeClass,
            ).firstOrNull()
    }

    // --- Adding lines ---

    private data class ResolvedLine(
        val moves: List<String>,
        val sourceRef: String?,
    )

    /** The moves of a line request from the initial position, with its source reference. */
    private fun resolve(
        trainer: Trainer,
        r: LineRequest,
    ): ResolvedLine {
        requireColor(r.color)
        require(r.source in SOURCES) { "Unknown source ${r.source}" }
        return when (r.source) {
            "manual" -> {
                val moves = r.moves
                require(!moves.isNullOrEmpty()) { "A manual line needs moves" }
                ResolvedLine(moves, null)
            }
            "course" -> {
                val course = r.courseId?.let { content.course(it) } ?: throw IllegalArgumentException("Unknown course ${r.courseId}")
                val step = course.steps.firstOrNull { it.id == r.stepId } ?: throw IllegalArgumentException("Unknown step ${r.stepId}")
                val line = step.lines.firstOrNull { it.id == r.lineId } ?: throw IllegalArgumentException("Unknown line ${r.lineId}")
                ResolvedLine(listOf(line.moves), "course:${course.id}:${step.id}:${line.id}")
            }
            else -> {
                val gameId = r.gameId ?: throw IllegalArgumentException("A ${r.source} line needs a game")
                val ply = r.ply ?: throw IllegalArgumentException("A ${r.source} line needs a ply")
                // The opening, as the web and the explorer count it (ADR 0040 §4).
                require(ply in 1..CLOCK_OPENING_PLIES) { "ply must be within the opening (1 to $CLOCK_OPENING_PLIES)" }
                access.requireGame(gameId)
                val game = gameMoves(gameId)
                when (r.source) {
                    "game" -> {
                        require(ply <= game.size) { "Ply $ply is not in this game" }
                        ResolvedLine(game.take(ply).map { it.uci }, "game:$gameId:$ply")
                    }
                    "explorer" -> {
                        // The common mistake's position, then the engine's best move there.
                        val best = game.getOrNull(ply - 1)?.bestUci ?: throw IllegalArgumentException("No engine move at ply $ply")
                        ResolvedLine(game.take(ply - 1).map { it.uci } + best, "explorer:$gameId:$ply")
                    }
                    else -> {
                        // deviation: an own game's unprepared opponent reply, then the player's best answer.
                        require(gameOwner(gameId) == trainer.selfUserId) { "Only your own games give deviations" }
                        val best = game.getOrNull(ply)?.bestUci ?: throw IllegalArgumentException("No engine move after ply $ply")
                        ResolvedLine(game.take(ply).map { it.uci } + best, "deviation:$gameId:$ply")
                    }
                }
            }
        }
    }

    private data class GameMove(
        val ply: Int,
        val color: String,
        val uci: String,
        val san: String,
        val fenBefore: String,
        val bestUci: String?,
        val winPctLoss: Double?,
    )

    private fun gameMoves(gameId: UUID): List<GameMove> =
        jdbc.query(
            """
            SELECT m.ply, m.color, m.uci, m.san, m.fen_before, me.best_uci, me.win_pct_loss
            FROM moves m JOIN games g ON g.id = m.game_id
            LEFT JOIN move_evals me ON me.move_id = m.id AND me.run_id = g.current_run_id
            WHERE m.game_id = ? ORDER BY m.ply
            """,
            { rs, _ ->
                GameMove(
                    rs.getInt("ply"),
                    rs.getString("color"),
                    rs.getString("uci"),
                    rs.getString("san"),
                    rs.getString("fen_before"),
                    rs.getString("best_uci"),
                    rs.getObject("win_pct_loss") as Double?,
                )
            },
            gameId,
        )

    private fun gameOwner(gameId: UUID): UUID? =
        jdbc.query("SELECT user_id FROM games WHERE id = ?", { rs, _ -> rs.getObject(1, UUID::class.java) }, gameId).firstOrNull()

    private fun build(
        trainer: Trainer,
        r: LineRequest,
        facts: LineFacts,
        sourceRef: String?,
        maxPlayerMoves: Int,
    ): LinePreviewDto {
        val stored = rows(trainer.accountId, r.color)
        val players = stored.filter { it.by == SIDE_PLAYER }.associateBy { it.positionKey }
        val all = stored.associateBy { it.positionKey to it.uci }
        var playerMoves = 0
        var cutAt: Int? = null
        val moves =
            facts.moves.mapIndexed { i, m ->
                val by = if (m.color == r.color) SIDE_PLAYER else SIDE_OPPONENT
                if (by == SIDE_PLAYER) playerMoves++
                if (cutAt == null && playerMoves > maxPlayerMoves) cutAt = i
                val key = RepertoireRules.positionKey(m.fenBefore)
                val check =
                    if (by ==
                        SIDE_PLAYER
                    ) {
                        m.check?.let { MoveCheckDto(it.loss, it.bestUci, it.bestSan, RepertoireRules.verdict(it.loss)) }
                    } else {
                        null
                    }
                val conflict = if (by == SIDE_PLAYER) players[key]?.takeIf { it.uci != m.uci } else null
                val status =
                    when {
                        cutAt != null -> "cut"
                        conflict != null -> "conflict"
                        all.containsKey(key to m.uci) -> "existing"
                        else -> "new"
                    }
                LineMoveDto(m.uci, m.san, by, i + 1, m.fenBefore, m.fenAfter, status, check, conflict?.let { ConflictDto(it.id, it.san) })
            }
        val conflicts = moves.count { it.status == "conflict" }
        val mistakes = moves.count { it.status == "new" && it.check?.verdict == VERDICT_MISTAKE }
        val added = moves.count { it.status == "new" }
        return LinePreviewDto(
            color = r.color,
            source = r.source,
            sourceRef = sourceRef,
            moves = moves,
            maxPlayerMoves = maxPlayerMoves,
            cutAt = cutAt,
            conflicts = conflicts,
            mistakes = mistakes,
            added = added,
            canSave = conflicts == 0 && added > 0 && (mistakes == 0 || r.acceptFlagged),
            engine = facts.engine?.let { "${it.name}, depth ${it.depth}" },
        )
    }

    private fun check(
        trainer: Trainer,
        r: LineRequest,
    ): Pair<LinePreviewDto, LineFacts> {
        val resolved = resolve(trainer, r)
        val facts = engine.line(resolved.moves, r.color)
        require(facts.legal) { facts.error ?: "The line has an illegal move" }
        require(facts.moves.isNotEmpty()) { "The line has no moves" }
        val preview = build(trainer, r, facts, resolved.sourceRef, RepertoireRules.maxPlayerMoves(rating(trainer)))
        return preview to facts
    }

    fun preview(
        trainer: Trainer,
        r: LineRequest,
    ): LinePreviewDto = check(trainer, r).first

    @Transactional
    fun save(
        trainer: Trainer,
        r: LineRequest,
    ): SaveLineDto {
        // One writer per account and colour: the one-move rule is checked and written together.
        jdbc.queryForList(
            "SELECT pg_advisory_xact_lock(hashtextextended(? || ':repertoire:' || ?, 0))",
            trainer.accountId.toString(),
            r.color,
        )
        val (preview, facts) = check(trainer, r)
        if (preview.conflicts > 0) {
            val c = preview.moves.first { it.status == "conflict" }
            throw ConflictException(
                "Your repertoire already plays ${c.conflictWith!!.san} in this position, not ${c.san}. Remove it first to change it.",
            )
        }
        if (preview.mistakes > 0 && !r.acceptFlagged) {
            val m = preview.moves.first { it.status == "new" && it.check?.verdict == VERDICT_MISTAKE }
            throw ConflictException(
                "The engine calls ${m.san} a mistake (it loses ${m.check!!.loss} win-percentage points; best is ${m.check.bestSan}). " +
                    "Save it anyway only on purpose.",
            )
        }
        require(preview.added > 0) { "Every move of this line is already in your repertoire." }
        val path = facts.moves.map { it.uci }
        val now = Timestamp.from(clock.instant())
        preview.moves.forEachIndexed { i, m ->
            if (m.status != "new") return@forEachIndexed
            val key = RepertoireRules.positionKey(m.fenBefore)
            jdbc.update(
                """
                INSERT INTO repertoire_moves (account_id, color, position_key, fen_before, fen_after, uci, san, by_side, path_uci, source,
                    source_ref, check_loss, check_best_uci, check_best_san, check_verdict, flagged, engine, check_depth, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, CAST(? AS jsonb), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                trainer.accountId,
                r.color,
                key,
                m.fenBefore,
                m.fenAfter,
                m.uci,
                m.san,
                m.by,
                mapper.writeValueAsString(path.take(i)),
                r.source,
                preview.sourceRef,
                m.check?.loss,
                m.check?.bestUci,
                m.check?.bestSan,
                m.check?.verdict,
                m.check?.verdict == VERDICT_MISTAKE,
                facts.engine?.name,
                facts.engine?.depth,
                now,
            )
            if (m.by == SIDE_PLAYER) {
                jdbc.update(
                    """
                    INSERT INTO repertoire_drill_schedule (account_id, color, position_key, box, due_at, updated_at)
                    VALUES (?, ?, ?, 1, ?, ?) ON CONFLICT (account_id, color, position_key) DO UPDATE SET due_at = LEAST(repertoire_drill_schedule.due_at, EXCLUDED.due_at)
                    """,
                    trainer.accountId,
                    r.color,
                    key,
                    now,
                    now,
                )
            }
        }
        return SaveLineDto(preview, tree(trainer, r.color))
    }

    /** Removes a move and every move below it (soft: `removed_at`). */
    @Transactional
    fun remove(
        trainer: Trainer,
        id: UUID,
    ): RepertoireDto {
        val row =
            jdbc
                .query(
                    """
                    SELECT id, color, position_key, fen_before, fen_after, uci, san, by_side, path_uci::text AS path, source, source_ref,
                           check_loss, check_best_uci, check_best_san, check_verdict, flagged, created_at
                    FROM repertoire_moves WHERE id = ? AND account_id = ? AND removed_at IS NULL
                    """,
                    { rs, _ -> rs.toRow() },
                    id,
                    trainer.accountId,
                ).firstOrNull() ?: throw NotFoundException("Repertoire move $id not found")
        val prefix = row.path + row.uci
        val ids =
            rows(trainer.accountId, row.color)
                .filter { it.id == row.id || (it.path.size >= prefix.size && it.path.subList(0, prefix.size) == prefix) }
                .map { it.id }
        val now = Timestamp.from(clock.instant())
        // One statement for the move and everything below it (ADR 0040 §5).
        jdbc.update { con ->
            con.prepareStatement("UPDATE repertoire_moves SET removed_at = ? WHERE id = ANY(?) AND removed_at IS NULL").apply {
                setTimestamp(1, now)
                setArray(2, con.createArrayOf("uuid", ids.toTypedArray()))
            }
        }
        return tree(trainer, row.color)
    }

    // --- Drill ---

    private fun dueCount(
        accountId: UUID,
        color: String?,
    ): Int =
        jdbc.queryForObject(
            """
            SELECT count(*) FROM repertoire_drill_schedule s
            WHERE s.account_id = ? AND (CAST(? AS text) IS NULL OR s.color = ?) AND s.due_at <= ?
              AND EXISTS (SELECT 1 FROM repertoire_moves m WHERE m.account_id = s.account_id AND m.color = s.color
                          AND m.position_key = s.position_key AND m.by_side = 'player' AND m.removed_at IS NULL)
            """,
            Int::class.java,
            accountId,
            color,
            color,
            Timestamp.from(clock.instant()),
        )!!

    /** Positions due for the plan (both colours). */
    fun dueCount(trainer: Trainer): Int = dueCount(trainer.accountId, null)

    fun drill(
        trainer: Trainer,
        color: String?,
    ): DrillDto {
        color?.let { requireColor(it) }
        val items =
            jdbc.query(
                """
                SELECT s.color, s.position_key, s.box, s.due_at, m.fen_before, m.path_uci::text AS path
                FROM repertoire_drill_schedule s
                JOIN repertoire_moves m ON m.account_id = s.account_id AND m.color = s.color AND m.position_key = s.position_key
                     AND m.by_side = 'player' AND m.removed_at IS NULL
                WHERE s.account_id = ? AND (CAST(? AS text) IS NULL OR s.color = ?) AND s.due_at <= ?
                ORDER BY s.due_at, jsonb_array_length(m.path_uci)
                LIMIT ?
                """,
                { rs, _ ->
                    DrillItemDto(
                        color = rs.getString("color"),
                        positionKey = rs.getString("position_key"),
                        fen = rs.getString("fen_before"),
                        path = mapper.readValue<List<String>>(rs.getString("path")),
                        box = rs.getInt("box"),
                        dueAt = rs.getTimestamp("due_at").toInstant(),
                    )
                },
                trainer.accountId,
                color,
                color,
                Timestamp.from(clock.instant()),
                DRILL_BATCH,
            )
        val positions =
            jdbc.queryForObject(
                """
                SELECT count(*) FROM repertoire_moves WHERE account_id = ? AND by_side = 'player' AND removed_at IS NULL
                  AND (CAST(? AS text) IS NULL OR color = ?)
                """,
                Int::class.java,
                trainer.accountId,
                color,
                color,
            )!!
        return DrillDto(items, dueCount(trainer.accountId, color), positions)
    }

    private fun playerMove(
        accountId: UUID,
        color: String,
        key: String,
    ): Row =
        jdbc
            .query(
                """
                SELECT id, color, position_key, fen_before, fen_after, uci, san, by_side, path_uci::text AS path, source, source_ref,
                       check_loss, check_best_uci, check_best_san, check_verdict, flagged, created_at
                FROM repertoire_moves WHERE account_id = ? AND color = ? AND position_key = ? AND by_side = 'player' AND removed_at IS NULL
                """,
                { rs, _ -> rs.toRow() },
                accountId,
                color,
                key,
            ).firstOrNull() ?: throw NotFoundException("No repertoire move in this position")

    @Transactional
    fun answer(
        trainer: Trainer,
        request: DrillAnswerRequest,
    ): DrillAnswerDto {
        requireColor(request.color)
        val expected = playerMove(trainer.accountId, request.color, request.positionKey)
        val correct = request.uci == expected.uci
        val now = clock.instant()
        jdbc.update(
            """
            INSERT INTO repertoire_drill_attempts (account_id, color, position_key, expected_uci, played_uci, correct, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            trainer.accountId,
            request.color,
            request.positionKey,
            expected.uci,
            request.uci,
            correct,
            Timestamp.from(now),
        )
        val box =
            jdbc
                .query(
                    "SELECT box FROM repertoire_drill_schedule WHERE account_id = ? AND color = ? AND position_key = ? FOR UPDATE",
                    { rs, _ -> rs.getInt(1) },
                    trainer.accountId,
                    request.color,
                    request.positionKey,
                ).firstOrNull() ?: 1
        val next = if (correct) minOf(box + 1, MAX_BOX) else 1
        val due =
            if (correct) {
                now.plus(
                    Duration.ofHours(BOX_INTERVALS_HOURS[next] ?: 0L),
                )
            } else {
                now.plus(Duration.ofHours(DRILL_MISSED_RETRY_HOURS))
            }
        val progress =
            jdbc.queryForObject(
                """
                INSERT INTO repertoire_drill_schedule (account_id, color, position_key, box, due_at, last_result, attempts, correct, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
                ON CONFLICT (account_id, color, position_key) DO UPDATE SET
                    box = EXCLUDED.box, due_at = EXCLUDED.due_at, last_result = EXCLUDED.last_result,
                    attempts = repertoire_drill_schedule.attempts + 1,
                    correct = repertoire_drill_schedule.correct + EXCLUDED.correct,
                    updated_at = EXCLUDED.updated_at
                RETURNING box, due_at, attempts, correct
                """,
                {
                    rs,
                    _,
                    ->
                    DrillProgressDto(rs.getInt("box"), rs.getTimestamp("due_at").toInstant(), rs.getInt("attempts"), rs.getInt("correct"))
                },
                trainer.accountId,
                request.color,
                request.positionKey,
                next,
                Timestamp.from(due),
                if (correct) "correct" else "missed",
                if (correct) 1 else 0,
                Timestamp.from(now),
            )
        return DrillAnswerDto(correct, expected.uci, expected.san, progress, coursePlan(expected.sourceRef))
    }

    /** The course step behind a `course:` source reference: its title and first paragraph (the plan). */
    private fun coursePlan(ref: String?): CoursePlanDto? {
        val parts = ref?.split(":") ?: return null
        if (parts.size != 4 || parts[0] != "course") return null
        val course = content.course(parts[1]) ?: return null
        val step = course.steps.firstOrNull { it.id == parts[2] } ?: return null
        return CoursePlanDto(course.id, course.title, step.id, step.title, step.paragraphs.firstOrNull() ?: "")
    }

    /** Drill this: a repertoire position becomes due now. */
    @Transactional
    fun makeDue(
        trainer: Trainer,
        request: DueRequest,
    ) {
        requireColor(request.color)
        playerMove(trainer.accountId, request.color, request.positionKey)
        val now = Timestamp.from(clock.instant())
        jdbc.update(
            """
            INSERT INTO repertoire_drill_schedule (account_id, color, position_key, box, due_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)
            ON CONFLICT (account_id, color, position_key) DO UPDATE SET due_at = LEAST(repertoire_drill_schedule.due_at, EXCLUDED.due_at)
            """,
            trainer.accountId,
            request.color,
            request.positionKey,
            now,
            now,
        )
    }

    /** Drill answers the account gave in [from, to), for the plan. */
    fun answersBetween(
        accountId: UUID,
        from: Instant,
        to: Instant,
    ): Int =
        jdbc.queryForObject(
            "SELECT count(*) FROM repertoire_drill_attempts WHERE account_id = ? AND created_at >= ? AND created_at < ?",
            Int::class.java,
            accountId,
            Timestamp.from(from),
            Timestamp.from(to),
        )!!

    // --- Deviations ---

    private data class GameInfo(
        val id: UUID,
        val playedAt: Instant?,
        val opponent: String?,
        val timeClass: String?,
    )

    private data class OpeningMove(
        val gameId: UUID,
        val ply: Int,
        val color: String,
        val uci: String,
        val san: String,
        val fenBefore: String,
        val winPctLoss: Double?,
        val bestUci: String?,
    )

    fun deviations(
        trainer: Trainer,
        color: String,
    ): DeviationsDto {
        requireColor(color)
        val rows = rows(trainer.accountId, color)
        val empty = DeviationsDto(color, DEVIATION_WINDOW_DAYS, 0, emptyList())
        if (rows.isEmpty()) return empty
        val player = rows.filter { it.by == SIDE_PLAYER }.associateBy { it.positionKey }
        val replies = rows.filter { it.by == SIDE_OPPONENT }.groupBy { it.positionKey }
        val games =
            jdbc.query(
                """
                SELECT id, played_at, opp_username, time_class FROM games
                WHERE user_id = ? AND user_color = ? AND current_run_id IS NOT NULL AND played_at >= ?
                ORDER BY played_at DESC, id LIMIT ?
                """,
                { rs, _ ->
                    GameInfo(
                        rs.getObject("id", UUID::class.java),
                        rs.getTimestamp("played_at")?.toInstant(),
                        rs.getString("opp_username"),
                        rs.getString("time_class"),
                    )
                },
                trainer.selfUserId,
                color,
                Timestamp.from(clock.instant().minus(Duration.ofDays(DEVIATION_WINDOW_DAYS))),
                DEVIATION_MAX_GAMES,
            )
        if (games.isEmpty()) return empty
        val moves =
            jdbc
                .query(
                    """
                    SELECT m.game_id, m.ply, m.color, m.uci, m.san, m.fen_before, me.win_pct_loss, me.best_uci
                    FROM moves m JOIN games g ON g.id = m.game_id
                    LEFT JOIN move_evals me ON me.move_id = m.id AND me.run_id = g.current_run_id
                    WHERE m.game_id = ANY(CAST(? AS uuid[])) AND m.ply <= ?
                    ORDER BY m.game_id, m.ply
                    """,
                    { rs, _ ->
                        OpeningMove(
                            rs.getObject("game_id", UUID::class.java),
                            rs.getInt("ply"),
                            rs.getString("color"),
                            rs.getString("uci"),
                            rs.getString("san"),
                            rs.getString("fen_before"),
                            rs.getObject("win_pct_loss") as Double?,
                            rs.getString("best_uci"),
                        )
                    },
                    games.map { it.id.toString() }.toTypedArray(),
                    CLOCK_OPENING_PLIES,
                ).groupBy { it.gameId }
        val deviations =
            games.mapNotNull { g ->
                val list = moves[g.id] ?: return@mapNotNull null
                firstDeviation(list, color, player, replies)?.let { (i, by) ->
                    val m = list[i]
                    val key = RepertoireRules.positionKey(m.fenBefore)
                    val (loss, bestReply) =
                        if (by == SIDE_PLAYER) {
                            m.winPctLoss to null
                        } else {
                            val reply = list.getOrNull(i + 1)
                            reply?.winPctLoss to reply?.bestUci
                        }
                    DeviationDto(
                        gameId = g.id,
                        ply = m.ply,
                        by = by,
                        playedUci = m.uci,
                        playedSan = m.san,
                        expected =
                            if (by == SIDE_PLAYER) {
                                listOf(player.getValue(key).let { ExpectedMoveDto(it.uci, it.san) })
                            } else {
                                replies.getValue(key).map { ExpectedMoveDto(it.uci, it.san) }
                            },
                        positionKey = key,
                        fen = m.fenBefore,
                        costPoints = DiagnosisMath.round2(DiagnosisMath.points(loss)),
                        winPctLoss = loss,
                        bestReplyUci = bestReply,
                        playedAt = g.playedAt,
                        opponent = g.opponent,
                        timeClass = g.timeClass,
                    )
                }
            }
        return DeviationsDto(
            color,
            DEVIATION_WINDOW_DAYS,
            games.size,
            deviations.sortedWith(compareByDescending<DeviationDto> { it.costPoints }.thenByDescending { it.playedAt }),
        )
    }

    /**
     * The index and side of the first move that leaves the repertoire, or null when the game
     * follows it until it ends (a position the repertoire does not cover).
     */
    private fun firstDeviation(
        list: List<OpeningMove>,
        color: String,
        player: Map<String, Row>,
        replies: Map<String, List<Row>>,
    ): Pair<Int, String>? {
        for ((i, m) in list.withIndex()) {
            val key = RepertoireRules.positionKey(m.fenBefore)
            if (m.color == color) {
                val mine = player[key] ?: return null
                if (mine.uci != m.uci) return i to SIDE_PLAYER
            } else {
                val prepared = replies[key] ?: return null
                if (prepared.none { it.uci == m.uci }) return i to SIDE_OPPONENT
            }
        }
        return null
    }
}
