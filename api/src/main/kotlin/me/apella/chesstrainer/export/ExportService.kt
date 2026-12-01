package me.apella.chesstrainer.export

import me.apella.chesstrainer.accounts.Trainer
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Service
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.TransactionDefinition
import org.springframework.transaction.support.TransactionTemplate
import tools.jackson.core.JsonGenerator
import tools.jackson.module.kotlin.jacksonObjectMapper
import java.io.FilterOutputStream
import java.io.OutputStream
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream
import javax.sql.DataSource

/** Rows fetched per round trip while streaming (the driver streams only inside a transaction). */
private const val FETCH_SIZE = 1000

/**
 * The account's data as a zip (ADR 0027): the own player's games as PGN and their analysis, and
 * the account's attempts, schedule, sessions, reviews, coach conversations, and players as JSON.
 * Everything is read in one read-only, repeatable-read transaction, so the files agree with each
 * other, and written as it is read.
 */
@Service
class ExportService(
    dataSource: DataSource,
    transactionManager: PlatformTransactionManager,
) {
    private val jdbc = JdbcTemplate(dataSource).apply { fetchSize = FETCH_SIZE }
    private val mapper = jacksonObjectMapper()
    private val snapshot =
        TransactionTemplate(transactionManager).apply {
            isReadOnly = true
            isolationLevel = TransactionDefinition.ISOLATION_REPEATABLE_READ
        }

    fun username(trainer: Trainer): String =
        jdbc.queryForObject("SELECT chesscom_username FROM users WHERE id = ?", String::class.java, trainer.selfUserId)!!

    fun write(
        trainer: Trainer,
        out: OutputStream,
    ) {
        snapshot.executeWithoutResult {
            ZipOutputStream(out).use { zip ->
                entry(zip, "README.txt") { it.write(README.toByteArray()) }
                entry(zip, "account.json") { json(it) { g -> account(g, trainer) } }
                entry(zip, "games.pgn") { games(it, trainer.selfUserId) }
                entry(zip, "analysis.json") { json(it) { g -> analysis(g, trainer.selfUserId) } }
                entry(zip, "attempts.json") {
                    json(it) { g ->
                        rows(
                            g,
                            """
                            SELECT pa.id, pa.attempted_at, pa.solved, pa.moves_tried, pa.time_ms, pa.hints_used,
                                   p.id AS puzzle_id, p.source, p.fen, p.side_to_move, p.solution_uci, p.themes,
                                   p.external_id, p.source_url, p.license, m.game_id
                            FROM puzzle_attempts pa
                            JOIN puzzles p ON p.id = pa.puzzle_id
                            LEFT JOIN mistakes m ON m.id = p.source_mistake_id
                            WHERE pa.account_id = ?
                            ORDER BY pa.attempted_at, pa.id
                            """,
                            trainer.accountId,
                        )
                    }
                }
                entry(zip, "schedule.json") {
                    json(it) { g ->
                        rows(
                            g,
                            "SELECT puzzle_id, box, due_at, last_result, streak FROM review_schedule WHERE account_id = ? ORDER BY due_at, puzzle_id",
                            trainer.accountId,
                        )
                    }
                }
                entry(zip, "sessions.json") {
                    json(it) { g ->
                        rows(
                            g,
                            """
                            SELECT id, started_at, finished_at, puzzles_total, puzzles_solved, focus_types, duration_ms
                            FROM practice_sessions WHERE account_id = ? ORDER BY started_at, id
                            """,
                            trainer.accountId,
                        )
                    }
                }
                entry(zip, "reviews.json") {
                    json(it) { g ->
                        rows(
                            g,
                            """
                            SELECT r.id, r.game_id, r.model, r.prompt_version, r.revision, r.validation_status,
                                   r.review_text, r.review_json, r.created_at
                            FROM game_reviews r JOIN games ga ON ga.id = r.game_id
                            WHERE ga.user_id = ?
                            ORDER BY r.created_at, r.id
                            """,
                            trainer.selfUserId,
                        )
                    }
                }
                entry(zip, "coach.json") {
                    json(it) { g ->
                        rows(
                            g,
                            """
                            SELECT t.id AS thread_id, t.game_id, t.ply, t.puzzle_id, m.id, m.role, m.body, m.reply_to,
                                   m.model, m.prompt_version, m.validation_status, m.facts_json, m.created_at
                            FROM coach_threads t JOIN coach_messages m ON m.thread_id = t.id
                            WHERE t.account_id = ?
                            ORDER BY t.created_at, t.id, m.created_at, m.id
                            """,
                            trainer.accountId,
                        )
                    }
                }
            }
        }
    }

    private fun entry(
        zip: ZipOutputStream,
        name: String,
        body: (OutputStream) -> Unit,
    ) {
        zip.putNextEntry(ZipEntry(name))
        // Writers close what they write to; the zip must stay open for the next entry.
        body(
            object : FilterOutputStream(zip) {
                override fun write(
                    b: ByteArray,
                    off: Int,
                    len: Int,
                ) = out.write(b, off, len)

                override fun close() = flush()
            },
        )
        zip.closeEntry()
    }

    private fun json(
        out: OutputStream,
        body: (JsonGenerator) -> Unit,
    ) {
        mapper.createGenerator(out).use { g ->
            body(g)
        }
    }

    private fun account(
        g: JsonGenerator,
        trainer: Trainer,
    ) {
        g.writeStartObject()
        g.writeName("exportedAt")
        g.writeString(Instant.now().toString())
        g.writeName("account")
        jdbc.query(
            "SELECT email, display_name, created_at FROM accounts WHERE id = ?",
            { rs -> rowObject(g, rs) },
            trainer.accountId,
        )
        g.writeName("players")
        rows(
            g,
            """
            SELECT u.chesscom_username AS username, ap.relation, ap.created_at
            FROM account_players ap JOIN users u ON u.id = ap.user_id
            WHERE ap.account_id = ?
            ORDER BY ap.relation DESC, u.chesscom_username
            """,
            trainer.accountId,
        )
        g.writeEndObject()
    }

    /** The own player's games, each exactly as stored, separated by a blank line. */
    private fun games(
        out: OutputStream,
        playerId: UUID,
    ) {
        jdbc.query(
            "SELECT pgn FROM games WHERE user_id = ? ORDER BY played_at NULLS LAST, id",
            { rs ->
                out.write(rs.getString("pgn").trim().toByteArray())
                out.write("\n\n".toByteArray())
            },
            playerId,
        )
    }

    /** Per analyzed game: its current run, every move with its evaluation, and the player's mistakes. */
    private fun analysis(
        g: JsonGenerator,
        playerId: UUID,
    ) {
        val mistakes = mutableMapOf<UUID, MutableList<Map<String, Any?>>>()
        jdbc.query(
            """
            SELECT m.game_id, mo.ply, m.kind, m.type, m.phase, m.severity, m.tags
            FROM mistakes m
            JOIN move_evals me ON me.id = m.move_eval_id
            JOIN moves mo ON mo.id = me.move_id
            JOIN games ga ON ga.id = m.game_id AND ga.current_run_id = me.run_id
            WHERE ga.user_id = ? AND mo.color = ga.user_color
            ORDER BY mo.ply
            """,
            { rs ->
                mistakes.getOrPut(rs.getObject("game_id", UUID::class.java)) { mutableListOf() } +=
                    mapOf(
                        "ply" to rs.getInt("ply"),
                        "kind" to rs.getString("kind"),
                        "type" to rs.getString("type"),
                        "phase" to rs.getString("phase"),
                        "severity" to rs.getObject("severity"),
                        "tags" to (rs.getArray("tags")?.array as? Array<*>)?.toList(),
                    )
            },
            playerId,
        )

        g.writeStartArray()
        var current: UUID? = null
        jdbc.query(
            """
            SELECT ga.id AS game_id, ga.external_id, ga.url, ga.played_at, ga.user_color,
                   ar.engine_name, ar.engine_version, ar.depth, ar.multipv, ar.classifier_version, ar.rating_band,
                   mo.ply, mo.color, mo.san, mo.uci, mo.clock_ms_remaining,
                   me.eval_before_cp, me.eval_after_cp, me.mate_before, me.mate_after, me.best_uci,
                   me.win_pct_before, me.win_pct_after, me.win_pct_loss, me.classification
            FROM games ga
            JOIN analysis_runs ar ON ar.id = ga.current_run_id
            JOIN move_evals me ON me.run_id = ga.current_run_id
            JOIN moves mo ON mo.id = me.move_id
            WHERE ga.user_id = ?
            ORDER BY ga.played_at NULLS LAST, ga.id, mo.ply
            """,
            { rs ->
                val gameId = rs.getObject("game_id", UUID::class.java)
                if (gameId != current) {
                    if (current != null) closeGame(g, mistakes[current].orEmpty())
                    current = gameId
                    g.writeStartObject()
                    for (c in listOf("game_id", "external_id", "url", "played_at", "user_color")) field(g, rs, c)
                    g.writeName("run")
                    g.writeStartObject()
                    for (c in listOf(
                        "engine_name",
                        "engine_version",
                        "depth",
                        "multipv",
                        "classifier_version",
                        "rating_band",
                    )) {
                        field(g, rs, c)
                    }
                    g.writeEndObject()
                    g.writeName("moves")
                    g.writeStartArray()
                }
                g.writeStartObject()
                for (c in MOVE_COLUMNS) field(g, rs, c)
                g.writeEndObject()
            },
            playerId,
        )
        if (current != null) closeGame(g, mistakes[current].orEmpty())
        g.writeEndArray()
    }

    private fun closeGame(
        g: JsonGenerator,
        mistakes: List<Map<String, Any?>>,
    ) {
        g.writeEndArray()
        g.writeName("mistakes")
        g.writePOJO(mistakes)
        g.writeEndObject()
    }

    /** A JSON array with one object per row, keys in camelCase. */
    private fun rows(
        g: JsonGenerator,
        sql: String,
        vararg args: Any,
    ) {
        g.writeStartArray()
        jdbc.query(sql, { rs -> rowObject(g, rs) }, *args)
        g.writeEndArray()
    }

    private fun rowObject(
        g: JsonGenerator,
        rs: ResultSet,
    ) {
        g.writeStartObject()
        for (i in 1..rs.metaData.columnCount) field(g, rs, rs.metaData.getColumnLabel(i))
        g.writeEndObject()
    }

    private fun field(
        g: JsonGenerator,
        rs: ResultSet,
        column: String,
    ) {
        g.writeName(camel(column))
        // json and jsonb columns are written as JSON, not as strings.
        if (rs.metaData.getColumnTypeName(rs.findColumn(column)) in JSON_TYPES) {
            val raw = rs.getString(column)
            if (raw == null) g.writeNull() else g.writeRawValue(raw)
            return
        }
        when (val v = rs.getObject(column)) {
            null -> g.writeNull()
            is Timestamp -> g.writeString(v.toInstant().toString())
            is java.sql.Array -> g.writePOJO((v.array as Array<*>).toList())
            is UUID -> g.writeString(v.toString())
            is Boolean -> g.writeBoolean(v)
            is Int -> g.writeNumber(v)
            is Long -> g.writeNumber(v)
            is Double -> g.writeNumber(v)
            is Number -> g.writeNumber(v.toString())
            else -> g.writeString(v.toString())
        }
    }

    companion object {
        private val JSON_TYPES = setOf("json", "jsonb")

        private val MOVE_COLUMNS =
            listOf(
                "ply",
                "color",
                "san",
                "uci",
                "clock_ms_remaining",
                "eval_before_cp",
                "eval_after_cp",
                "mate_before",
                "mate_after",
                "best_uci",
                "win_pct_before",
                "win_pct_after",
                "win_pct_loss",
                "classification",
            )

        fun camel(column: String): String =
            column
                .split("_")
                .mapIndexed { i, p ->
                    if (i ==
                        0
                    ) {
                        p
                    } else {
                        p.replaceFirstChar { it.uppercase() }
                    }
                }.joinToString("")

        val README =
            """
            Chess Trainer export (ADR 0027)

            games.pgn      Your own player's games, exactly as imported (chess.com PGN with clock
                           comments, or the PGN you uploaded). Followed players' games and the
                           bundled master games are not included.
            analysis.json  For each analyzed game: the current analysis run (engine, depth,
                           classifier version) and every move with its evaluation from the
                           mover's point of view (centipawns, mate, winning chances) and
                           classification, plus your mistakes with their type, phase, and tags.
            attempts.json  Your puzzle attempts with the puzzle's position, solution, and source.
                           Puzzles with source "lichess" come from the Lichess puzzle database
                           (CC0-1.0, sourceUrl); "course" positions are GPL-3.0-or-later with
                           this project.
            schedule.json  Your spaced-repetition schedule (Leitner box and due time per puzzle).
            sessions.json  Your practice sessions.
            reviews.json   The AI reviews of your games, with their validation status.
            coach.json     Your questions to the coach and its answers, with the facts each answer
                           was checked against.
            account.json   Your account (email, display name) and its players. Your password is
                           never exported.

            Times are UTC (ISO 8601). Chess Trainer is free software under the GNU GPL v3 or later.
            """.trimIndent() + "\n"
    }
}
