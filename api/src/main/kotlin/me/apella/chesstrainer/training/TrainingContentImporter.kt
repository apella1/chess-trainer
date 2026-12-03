package me.apella.chesstrainer.training

import me.apella.chesstrainer.jobs.JobService
import me.apella.chesstrainer.tactics.INITIAL_VOLATILITY
import me.apella.chesstrainer.tactics.LICHESS_SEED_RD
import me.apella.chesstrainer.tactics.RATING_SYSTEM_VERSION
import org.slf4j.LoggerFactory
import org.springframework.boot.ApplicationArguments
import org.springframework.boot.ApplicationRunner
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Component
import tools.jackson.module.kotlin.jacksonObjectMapper
import java.util.UUID

/** Username of the library player that owns the master games; a colon never occurs in a chess.com name. */
const val LIBRARY_USERNAME = "library:masters"
const val COURSE_SOURCE = "course"
const val LICHESS_SOURCE = "lichess"
const val LIBRARY_GAME_SOURCE = "library"
const val COURSE_LICENSE = "GPL-3.0-or-later"

/**
 * Imports the playable training content at startup (ADR 0024): course practice positions and
 * Lichess puzzles as shared puzzles, master games as games of the library player with one
 * analysis job each. Insert-only and keyed on external ids, so a restart changes nothing and
 * existing rows are never rewritten (AGENTS rule 11).
 */
@Component
class TrainingContentImporter(
    private val content: TrainingContent,
    private val jdbc: JdbcTemplate,
    private val jobs: JobService,
) : ApplicationRunner {
    private val log = LoggerFactory.getLogger(TrainingContentImporter::class.java)
    private val mapper = jacksonObjectMapper()

    override fun run(args: ApplicationArguments) {
        val practice = importCoursePractice()
        val puzzles = importLichessPuzzles()
        val games = importMasterGames()
        log.info("Training content: {} new practice position(s), {} new puzzle(s), {} new master game(s)", practice, puzzles, games)
    }

    fun importCoursePractice(): Int {
        val rows =
            content.courses.flatMap { course ->
                course.steps.flatMap { step ->
                    step.practice.map { p ->
                        arrayOf<Any?>(
                            TrainingContent.practiceId(course, step, p),
                            p.fen,
                            p.sideToMove,
                            json(p.solutionUci),
                            json(listOf(course.id)),
                            COURSE_SOURCE,
                            null,
                            COURSE_LICENSE,
                            null,
                            // Course positions are not tactics: no rating (ADR 0034 §2).
                            null,
                            null,
                            null,
                            null,
                        )
                    }
                }
            }
        return insertPuzzles(rows)
    }

    fun importLichessPuzzles(): Int {
        val rows =
            content.lichess.puzzles.map { p ->
                val sideToMove = if (p.fen.split(" ")[1] == "w") "white" else "black"
                arrayOf<Any?>(
                    TrainingContent.lichessId(p),
                    p.fen,
                    sideToMove,
                    json(p.solution),
                    json(listOf(p.theme)),
                    LICHESS_SOURCE,
                    p.url,
                    content.lichess.license,
                    p.rating,
                    // Seeded from the published rating (ADR 0034 §2).
                    p.rating.toDouble(),
                    LICHESS_SEED_RD,
                    INITIAL_VOLATILITY,
                    RATING_SYSTEM_VERSION,
                )
            }
        return insertPuzzles(rows)
    }

    fun importMasterGames(): Int {
        jdbc.update(
            "INSERT INTO users (chesscom_username, display_name, kind) VALUES (?, 'Master games', 'library') " +
                "ON CONFLICT (chesscom_username) DO NOTHING",
            LIBRARY_USERNAME,
        )
        val libraryId = jdbc.queryForObject("SELECT id FROM users WHERE chesscom_username = ?", UUID::class.java, LIBRARY_USERNAME)!!
        var created = 0
        for (game in content.masterGames) {
            val ids =
                jdbc.queryForList(
                    """
                    INSERT INTO games (user_id, source, external_id, url, pgn, eco, opening_name, license)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT (user_id, source, external_id) DO NOTHING
                    RETURNING id
                    """,
                    UUID::class.java,
                    libraryId,
                    LIBRARY_GAME_SOURCE,
                    game.externalId,
                    game.headers["Source"],
                    game.pgn,
                    game.headers["ECO"],
                    game.headers["Opening"],
                    game.headers["License"],
                )
            ids.firstOrNull()?.let {
                jobs.enqueueAnalysis(libraryId, it)
                created++
            }
        }
        return created
    }

    private fun insertPuzzles(rows: List<Array<Any?>>): Int =
        jdbc
            .batchUpdate(
                """
                INSERT INTO puzzles (external_id, fen, side_to_move, solution_uci, themes, source, source_url, license, rating,
                    tactics_rating, tactics_rd, tactics_volatility, tactics_rating_version)
                VALUES (?, ?, ?, CAST(? AS jsonb), CAST(? AS jsonb), ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (external_id) WHERE external_id IS NOT NULL DO NOTHING
                """,
                rows,
            ).sum()

    private fun json(values: List<String>): String = mapper.writeValueAsString(values)
}
