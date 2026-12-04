package me.apella.chesstrainer.puzzles

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.GeneratedValue
import jakarta.persistence.GenerationType
import jakarta.persistence.Id
import jakarta.persistence.Table
import org.hibernate.annotations.JdbcTypeCode
import org.hibernate.type.SqlTypes
import java.time.Instant
import java.util.UUID

@Entity
@Table(name = "puzzles")
class PuzzleEntity(
    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    val id: UUID? = null,
    @Column(name = "user_id")
    val userId: UUID? = null,
    @Column(nullable = false)
    val source: String = "own_game",
    @Column(name = "source_mistake_id")
    val sourceMistakeId: UUID? = null,
    @Column(nullable = false)
    val fen: String,
    @Column(name = "side_to_move", nullable = false)
    val sideToMove: String,
    @Column(name = "solution_uci", nullable = false, columnDefinition = "jsonb")
    @JdbcTypeCode(SqlTypes.JSON)
    val solutionUci: List<String> = emptyList(),
    @Column(nullable = false, columnDefinition = "jsonb")
    @JdbcTypeCode(SqlTypes.JSON)
    val themes: List<String> = emptyList(),
    @Column(name = "difficulty_est")
    val difficultyEst: Double? = null,
    /** Engine difficulty prior, 0–1 (ADR 0015). Null until the worker has computed it. */
    @Column(name = "difficulty_prior")
    val difficultyPrior: Double? = null,
    /** puzzles.DIFFICULTY_VERSION that produced difficultyPrior. */
    @Column(name = "difficulty_version")
    val difficultyVersion: String? = null,
    @Column(nullable = false)
    var active: Boolean = true,
    @Column(name = "created_at", nullable = false)
    val createdAt: Instant = Instant.now(),
    /** Bundled puzzles (ADR 0024): `course:…` or `lichess:<id>`. Null for puzzles from games. */
    @Column(name = "external_id")
    val externalId: String? = null,
    @Column(name = "source_url")
    val sourceUrl: String? = null,
    val license: String? = null,
    /** The Lichess puzzle rating of a supplementary puzzle. */
    val rating: Int? = null,
    /** Set when the source move stopped being an error (ADR 0025). */
    @Column(name = "retired_at")
    val retiredAt: Instant? = null,
    @Column(name = "retired_classifier_version")
    val retiredClassifierVersion: String? = null,
    /** Glicko-2 rating (ADR 0034); null until seeded. Written with JdbcTemplate by TacticsRatingService. */
    @Column(name = "tactics_rating")
    val tacticsRating: Double? = null,
    @Column(name = "tactics_rd")
    val tacticsRd: Double? = null,
    @Column(name = "tactics_volatility")
    val tacticsVolatility: Double? = null,
    @Column(name = "tactics_rating_version")
    val tacticsRatingVersion: String? = null,
    /** `generated` (from a mistake) or `player` (Drill this, ADR 0036). */
    @Column(nullable = false)
    val origin: String = "generated",
    /** A player-made puzzle's game, ply and analysis run (ADR 0036); null for generated ones. */
    @Column(name = "source_game_id")
    val sourceGameId: UUID? = null,
    @Column(name = "source_ply")
    val sourcePly: Int? = null,
    @Column(name = "source_run_id")
    val sourceRunId: UUID? = null,
)

@Entity
@Table(name = "puzzle_attempts")
class PuzzleAttemptEntity(
    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    val id: UUID? = null,
    @Column(name = "puzzle_id", nullable = false)
    val puzzleId: UUID,
    @Column(name = "user_id", nullable = false)
    val userId: UUID,
    @Column(nullable = false)
    val solved: Boolean,
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "moves_tried", columnDefinition = "jsonb")
    val movesTried: List<String> = emptyList(),
    @Column(name = "time_ms")
    val timeMs: Int? = null,
    @Column(name = "hints_used", nullable = false)
    val hintsUsed: Int = 0,
    @Column(name = "attempted_at", nullable = false)
    val attemptedAt: Instant = Instant.now(),
    /** The account that made the attempt (ADR 0017). */
    @Column(name = "account_id")
    val accountId: UUID? = null,
    /** `move` (find the move) or `line` (calculation mode, ADR 0034). */
    @Column(nullable = false)
    val mode: String = "move",
    /** Calculation mode only: `correct`, `first_move`, or `wrong`. */
    @Column(name = "line_result")
    val lineResult: String? = null,
    /** Set by TacticsRatingService when the attempt moved ratings (ADR 0034 §4). */
    @Column(nullable = false)
    val rated: Boolean = false,
)
