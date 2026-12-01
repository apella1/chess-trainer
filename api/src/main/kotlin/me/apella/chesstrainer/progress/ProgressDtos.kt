package me.apella.chesstrainer.progress

import java.time.Instant
import java.util.UUID

/** One window of games: counts, rate per 100 of the player's moves, and whether it passes the gates. */
data class RateWindowDto(
    val games: Int,
    val moves: Int,
    val mistakes: Int,
    val ratePerHundred: Double,
    val enough: Boolean,
    val from: Instant?,
    val to: Instant?,
)

data class WeaknessProgressDto(
    val type: String,
    /** First attempt on one of the type's own-game puzzles by this account; null = not practised. */
    val practiceStartedAt: Instant?,
    val attempts: Int,
    /** The last [PRACTICE_RECENT] attempts and how many were solved. */
    val recentAttempts: Int,
    val recentSolved: Int,
    /** The last [RECENT_GAMES] games. */
    val recent: RateWindowDto,
    /** Up to [WINDOW_GAMES] games before practice started; null when not practised. */
    val baseline: RateWindowDto?,
    /** Up to [WINDOW_GAMES] games after practice started; null when not practised. */
    val since: RateWindowDto?,
    /** `fewer`, `more`, `no_clear_change`, `not_enough_data`, or `not_practised`. */
    val direction: String,
    val persistent: Boolean,
    val struggling: Boolean,
)

data class GatesDto(
    val minGames: Int = MIN_GAMES,
    val minMoves: Int = MIN_MOVES,
    val windowGames: Int = WINDOW_GAMES,
    val recentGames: Int = RECENT_GAMES,
    val minPractice: Int = MIN_PRACTICE,
    val strugglingAccuracy: Double = STRUGGLING_ACCURACY,
    val zThreshold: Double = Z_THRESHOLD,
)

data class ProgressReportDto(
    val username: String,
    /** The classifier version every rate uses (ADR 0026 §2); null when no game is analyzed. */
    val classifierVersion: String?,
    val includedGames: Int,
    /** Analyzed games left out because their analysis has another classifier version. */
    val excludedGames: Int,
    val gates: GatesDto = GatesDto(),
    /** In focus order. */
    val weaknesses: List<WeaknessProgressDto>,
    /** Persistent, then struggling types: they get extra new puzzles in the daily queue. */
    val priorityTypes: List<String>,
    /** Priority types, then the rest by recent rate: the order of "Focus on top weaknesses". */
    val focusOrder: List<String>,
)

/** A move that backs a recommendation: open it with `/games/{gameId}?ply={ply}`. */
data class EvidenceGameDto(
    val gameId: UUID,
    val ply: Int?,
    val playedAt: Instant?,
    /** The player who made the move (the account's own player, or a followed player). */
    val player: String,
    val opponent: String?,
)

/**
 * Why a recommendation is made. [reason]: `persistent` (rates of §4), `struggling` (puzzle results),
 * `recent_mistakes` ([count] of the type in the last [windowGames] games), or `opening_games`
 * ([count] of the last [windowGames] games reached the course's opening).
 */
data class EvidenceDto(
    val reason: String,
    val count: Int,
    val windowGames: Int,
    val attempts: Int? = null,
    val solved: Int? = null,
    val baselineRate: Double? = null,
    val sinceRate: Double? = null,
    val games: List<EvidenceGameDto>,
)

/**
 * One recommendation (ADR 0026 §6). [kind]: `session` (/sessions?focus=type), `theme`
 * (/training/themes/themeId), `course` (/training/courses/courseId), `master_game` (/games/gameId),
 * or `followed_position` (the evidence games).
 */
data class RecommendationDto(
    val kind: String,
    val type: String?,
    val themeId: String? = null,
    val themeTitle: String? = null,
    val courseId: String? = null,
    val courseTitle: String? = null,
    val gameId: UUID? = null,
    val gameTitle: String? = null,
    val followedUsername: String? = null,
    val evidence: EvidenceDto,
)

data class RecommendationsDto(
    val username: String,
    val recommendations: List<RecommendationDto>,
)
