package me.apella.chesstrainer.tactics

import me.apella.chesstrainer.puzzles.CalibrationDto
import me.apella.chesstrainer.puzzles.OWN_GAME_SOURCE
import me.apella.chesstrainer.puzzles.PLAYER_ORIGIN
import me.apella.chesstrainer.puzzles.PuzzleEntity
import me.apella.chesstrainer.training.LICHESS_SOURCE
import me.apella.chesstrainer.training.TrainingContent
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.util.UUID
import kotlin.math.roundToInt

/** Glicko-2 tactics ratings of accounts and puzzles (ADR 0034). */
@Service
class TacticsRatingService(
    private val jdbc: JdbcTemplate,
    content: TrainingContent,
) {
    /** Lichess theme id → motif: the theme's first mistake type, else the theme id (§3). */
    private val themeMotifs: Map<String, String> =
        content.themes.themes.associate { it.id to (it.mistakeTypes.firstOrNull() ?: it.id) }

    /** The motif of a puzzle, or null when the puzzle is not rated (course positions). */
    fun motif(puzzle: PuzzleEntity): String? =
        when (puzzle.source) {
            OWN_GAME_SOURCE -> puzzle.themes.firstOrNull() ?: "other"
            LICHESS_SOURCE -> puzzle.themes.firstOrNull()?.let { themeMotif(it) }
            else -> null
        }

    fun themeMotif(themeId: String): String = themeMotifs[themeId] ?: themeId

    /**
     * Rates an attempt already saved (and flushed) as [attemptId] when §4 allows: a rated puzzle,
     * no hint, no time limit, and the account's first attempt on it in this [mode]. Returns null
     * when the attempt is not rated. Runs in the caller's transaction.
     */
    @Transactional
    fun rate(
        accountId: UUID,
        attemptId: UUID,
        puzzle: PuzzleEntity,
        mode: String,
        solved: Boolean,
        hintsUsed: Int,
        timed: Boolean,
    ): RatingChangeDto? {
        val motif = motif(puzzle) ?: return null
        // Player-made puzzles (ADR 0036 §3): the player saw the engine's answer when making them.
        if (hintsUsed > 0 || timed || puzzle.origin == PLAYER_ORIGIN) return null
        // Lock the account's rows (fixed order), so concurrent first attempts rate once.
        for (m in listOf(OVERALL_MOTIF, motif).sorted()) ensureRow(accountId, mode, m)
        val rows = lockRows(accountId, mode, listOf(OVERALL_MOTIF, motif))
        val earlier =
            jdbc.queryForObject(
                "SELECT count(*) FROM puzzle_attempts WHERE account_id = ? AND puzzle_id = ? AND mode = ? AND id <> ?",
                Long::class.java,
                accountId,
                puzzle.id,
                mode,
                attemptId,
            ) ?: 0L
        if (earlier > 0) return null

        val puzzleBefore = lockPuzzle(puzzle.id!!) ?: return null
        val overallBefore = rows.getValue(OVERALL_MOTIF)
        val motifBefore = rows.getValue(motif)
        val overallAfter = TacticsRules.rate(overallBefore.glicko, puzzleBefore, solved)
        val motifAfter = TacticsRules.rate(motifBefore.glicko, puzzleBefore, solved)
        // Only find-the-move attempts move a puzzle's rating (§2); the puzzle "wins" when missed.
        val puzzleAfter = if (mode == MODE_MOVE) TacticsRules.rate(puzzleBefore, overallBefore.glicko, !solved) else puzzleBefore
        jdbc.update(
            """
            UPDATE puzzles SET tactics_rating = ?, tactics_rd = ?, tactics_volatility = ?, tactics_rating_version = ?
            WHERE id = ?
            """,
            puzzleAfter.rating,
            puzzleAfter.rd,
            puzzleAfter.volatility,
            RATING_SYSTEM_VERSION,
            puzzle.id,
        )
        for ((m, before, after) in listOf(Triple(OVERALL_MOTIF, overallBefore, overallAfter), Triple(motif, motifBefore, motifAfter))) {
            jdbc.update(
                """
                UPDATE tactics_ratings SET rating = ?, rd = ?, volatility = ?, attempts = attempts + 1,
                       system_version = ?, updated_at = now()
                WHERE account_id = ? AND mode = ? AND motif = ?
                """,
                after.rating,
                after.rd,
                after.volatility,
                RATING_SYSTEM_VERSION,
                accountId,
                mode,
                m,
            )
            jdbc.update(
                """
                INSERT INTO tactics_rating_history (account_id, attempt_id, mode, motif, solved, rating_before,
                    rating_after, rd_after, puzzle_rating_before, puzzle_rating_after, system_version)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                accountId,
                attemptId,
                mode,
                m,
                solved,
                before.glicko.rating,
                after.rating,
                after.rd,
                puzzleBefore.rating,
                puzzleAfter.rating,
                RATING_SYSTEM_VERSION,
            )
        }
        jdbc.update("UPDATE puzzle_attempts SET rated = true WHERE id = ?", attemptId)
        return RatingChangeDto(
            mode = mode,
            motif = motif,
            before = overallBefore.glicko.rating.roundToInt(),
            after = overallAfter.rating.roundToInt(),
            motifRating = motifAfter.rating.roundToInt(),
            provisional = overallAfter.rd > PROVISIONAL_RD,
            puzzleRating = puzzleBefore.rating.roundToInt(),
        )
    }

    /** The selection target for new find-the-move puzzles (§6), or null before enough attempts. */
    fun target(
        accountId: UUID,
        calibration: CalibrationDto,
    ): RatingTarget? {
        val overall = ratedRow(accountId, OVERALL_MOTIF) ?: return null
        return RatingTarget(overall, TacticsRules.bandOffset(calibration.recentSuccessRate))
    }

    /** The target for one motif: its rating once rated enough, else the overall one, plus the band offset. */
    fun motifTarget(
        accountId: UUID,
        motif: String,
        calibration: CalibrationDto,
    ): Double? {
        val base = ratedRow(accountId, motif) ?: ratedRow(accountId, OVERALL_MOTIF) ?: return null
        return base + TacticsRules.bandOffset(calibration.recentSuccessRate)
    }

    /** The account's ratings and their history, for the rating page (GET /api/tactics/rating). */
    fun ratings(accountId: UUID): TacticsRatingDto {
        val rows =
            jdbc.query(
                "SELECT mode, motif, rating, rd, attempts FROM tactics_ratings WHERE account_id = ? AND attempts > 0 ORDER BY mode, motif",
                { rs, _ ->
                    val rd = rs.getDouble("rd")
                    TacticsRatingRowDto(
                        mode = rs.getString("mode"),
                        motif = rs.getString("motif"),
                        rating = rs.getDouble("rating").roundToInt(),
                        rd = rd.roundToInt(),
                        attempts = rs.getInt("attempts"),
                        provisional = rd > PROVISIONAL_RD,
                    )
                },
                accountId,
            )
        val history =
            jdbc
                .query(
                    """
                    SELECT mode, motif, rating_after, solved, created_at FROM tactics_rating_history
                    WHERE account_id = ? ORDER BY created_at DESC, motif LIMIT ?
                    """,
                    { rs, _ ->
                        TacticsHistoryPointDto(
                            mode = rs.getString("mode"),
                            motif = rs.getString("motif"),
                            rating = rs.getDouble("rating_after").roundToInt(),
                            solved = rs.getBoolean("solved"),
                            at = rs.getTimestamp("created_at").toInstant(),
                        )
                    },
                    accountId,
                    HISTORY_LIMIT,
                ).reversed()
        return TacticsRatingDto(RATING_SYSTEM_VERSION, MIN_RATED_ATTEMPTS, rows, history)
    }

    private data class Row(
        val glicko: Glicko,
    )

    private fun ratedRow(
        accountId: UUID,
        motif: String,
    ): Double? =
        jdbc
            .query(
                "SELECT rating FROM tactics_ratings WHERE account_id = ? AND mode = ? AND motif = ? AND attempts >= ?",
                { rs, _ -> rs.getDouble("rating") },
                accountId,
                MODE_MOVE,
                motif,
                MIN_RATED_ATTEMPTS,
            ).firstOrNull()

    private fun ensureRow(
        accountId: UUID,
        mode: String,
        motif: String,
    ) {
        jdbc.update(
            """
            INSERT INTO tactics_ratings (account_id, mode, motif, rating, rd, volatility, system_version)
            VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING
            """,
            accountId,
            mode,
            motif,
            INITIAL_RATING,
            INITIAL_RD,
            INITIAL_VOLATILITY,
            RATING_SYSTEM_VERSION,
        )
    }

    private fun lockRows(
        accountId: UUID,
        mode: String,
        motifs: List<String>,
    ): Map<String, Row> =
        motifs.sorted().associateWith { m ->
            jdbc.queryForObject(
                "SELECT rating, rd, volatility FROM tactics_ratings WHERE account_id = ? AND mode = ? AND motif = ? FOR UPDATE",
                { rs, _ -> Row(Glicko(rs.getDouble("rating"), rs.getDouble("rd"), rs.getDouble("volatility"))) },
                accountId,
                mode,
                m,
            )!!
        }

    /** The puzzle's rating, seeding it first when it has none (§2). Null for unrated sources. */
    private fun lockPuzzle(puzzleId: UUID): Glicko? {
        val row =
            jdbc.queryForMap(
                """
                SELECT source, rating, difficulty_prior, tactics_rating, tactics_rd, tactics_volatility
                FROM puzzles WHERE id = ? FOR UPDATE
                """,
                puzzleId,
            )
        val rating = (row["tactics_rating"] as Number?)?.toDouble()
        if (rating != null) {
            return Glicko(rating, (row["tactics_rd"] as Number).toDouble(), (row["tactics_volatility"] as Number).toDouble())
        }
        return when (row["source"]) {
            OWN_GAME_SOURCE -> {
                val seed = TacticsRules.seedFromPrior((row["difficulty_prior"] as Number?)?.toDouble())
                Glicko(seed, OWN_SEED_RD, INITIAL_VOLATILITY)
            }
            LICHESS_SOURCE -> (row["rating"] as Number?)?.let { Glicko(it.toDouble(), LICHESS_SEED_RD, INITIAL_VOLATILITY) }
            else -> null
        }
    }
}
