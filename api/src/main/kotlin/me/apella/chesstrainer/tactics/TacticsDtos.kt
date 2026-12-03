package me.apella.chesstrainer.tactics

import java.time.Instant

/** How a rated attempt moved the player's rating in its mode (ADR 0034). */
data class RatingChangeDto(
    val mode: String,
    val motif: String,
    /** Overall rating in this mode, before and after. */
    val before: Int,
    val after: Int,
    /** The motif's rating after. */
    val motifRating: Int,
    val provisional: Boolean,
    /** The puzzle's rating when it was attempted. */
    val puzzleRating: Int,
)

data class TacticsRatingRowDto(
    val mode: String,
    /** A mistake type or theme id, or `*` for the overall rating. */
    val motif: String,
    val rating: Int,
    val rd: Int,
    val attempts: Int,
    val provisional: Boolean,
)

data class TacticsHistoryPointDto(
    val mode: String,
    val motif: String,
    val rating: Int,
    val solved: Boolean,
    val at: Instant,
)

data class TacticsRatingDto(
    val systemVersion: String,
    /** Rated attempts before selection targets a rating. */
    val minAttempts: Int,
    val ratings: List<TacticsRatingRowDto>,
    /** Oldest first, at most [HISTORY_LIMIT] points. */
    val history: List<TacticsHistoryPointDto>,
)

/** The rating new puzzles are ordered toward (ADR 0034 §6); null before enough rated attempts. */
data class RatingTarget(
    val overall: Double,
    val offset: Double,
)

/** History points returned by GET /api/tactics/rating. */
const val HISTORY_LIMIT = 2000
