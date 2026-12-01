package me.apella.chesstrainer.progress

import me.apella.chesstrainer.accounts.Trainer
import me.apella.chesstrainer.puzzles.OWN_GAME_SOURCE
import me.apella.chesstrainer.training.LIBRARY_GAME_SOURCE
import me.apella.chesstrainer.training.TrainingContent
import me.apella.chesstrainer.training.TrainingService
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Service
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/**
 * The evidence-based improvement loop (Phase 11, ADR 0026): per mistake type, the player's rate
 * before and since practice started, gated and tested before any direction is shown; the priority
 * types that get extra practice; and recommendations, each with the games or results behind it.
 * Everything is derived from games, analysis runs, and attempts; nothing is stored.
 */
@Service
class ProgressService(
    private val jdbc: JdbcTemplate,
    private val content: TrainingContent,
    private val training: TrainingService,
) {
    private data class GameRow(
        val id: UUID,
        val playedAt: Instant,
        val moves: Int,
        val eco: String?,
        val opponent: String?,
    )

    private data class Practice(
        val started: Instant,
        val attempts: Int,
        val recentAttempts: Int,
        val recentSolved: Int,
    ) {
        val struggling: Boolean
            get() = recentAttempts >= MIN_PRACTICE && recentSolved < recentAttempts * STRUGGLING_ACCURACY
    }

    /** The player's analyzed games in one classifier version (newest first) and their own mistakes. */
    private class PlayerData(
        val username: String,
        val version: String?,
        val games: List<GameRow>,
        val excluded: Int,
        /** Per game: type → plies of the player's mistakes of that type, in move order. */
        val mistakes: Map<UUID, Map<String, List<Int>>>,
        val practice: Map<String, Practice>,
    ) {
        val types: List<String> =
            mistakes.values
                .flatMap { it.keys }
                .distinct()
                .filter { it != OTHER_TYPE }
                .sorted()

        fun counts(
            window: List<GameRow>,
            type: String,
        ) = Counts(
            games = window.size,
            moves = window.sumOf { it.moves },
            mistakes = window.sumOf { mistakes[it.id]?.get(type)?.size ?: 0 },
        )

        fun evidence(
            window: List<GameRow>,
            type: String,
        ): List<EvidenceGameDto> =
            window
                .mapNotNull { g ->
                    mistakes[g.id]?.get(type)?.firstOrNull()?.let { ply -> EvidenceGameDto(g.id, ply, g.playedAt, username, g.opponent) }
                }.take(EVIDENCE_GAMES)

        val recentGames: List<GameRow> get() = games.take(RECENT_GAMES)

        fun baselineGames(started: Instant) = games.filter { it.playedAt < started }.take(WINDOW_GAMES)

        fun sinceGames(started: Instant) = games.filter { it.playedAt >= started }.take(WINDOW_GAMES)
    }

    fun report(trainer: Trainer): ProgressReportDto {
        val data = load(trainer)
        val weaknesses = data.types.map { weakness(data, it) }
        val priority = priorityTypes(weaknesses, data)
        val order = focusOrder(weaknesses, priority)
        return ProgressReportDto(
            username = data.username,
            classifierVersion = data.version,
            includedGames = data.games.size,
            excludedGames = data.excluded,
            weaknesses = order.map { t -> weaknesses.first { it.type == t } },
            priorityTypes = priority,
            focusOrder = order,
        )
    }

    /** The types that get extra new puzzles in the daily queue (ADR 0026 §5). */
    fun priorityTypes(trainer: Trainer): List<String> {
        // Cheap exit for the daily queue: no type has been practised enough to be a priority.
        if (practice(trainer.accountId).values.none { it.attempts >= MIN_PRACTICE }) return emptyList()
        val data = load(trainer)
        return priorityTypes(data.types.map { weakness(data, it) }, data)
    }

    fun recommendations(trainer: Trainer): RecommendationsDto {
        val data = load(trainer)
        val weaknesses = data.types.map { weakness(data, it) }
        val byType = weaknesses.associateBy { it.type }
        val recs = mutableListOf<RecommendationDto>()

        // 1. Practise from your games: persistent, then struggling types.
        for (type in priorityTypes(weaknesses, data)) {
            val w = byType.getValue(type)
            val p = data.practice.getValue(type)
            val started = p.started
            val evidence =
                if (w.persistent) {
                    val since = data.sinceGames(started)
                    EvidenceDto(
                        reason = "persistent",
                        count = w.since!!.mistakes,
                        windowGames = w.since.games,
                        attempts = p.attempts,
                        baselineRate = w.baseline!!.ratePerHundred,
                        sinceRate = w.since.ratePerHundred,
                        games = data.evidence(since, type),
                    )
                } else {
                    EvidenceDto(
                        reason = "struggling",
                        count = w.recent.mistakes,
                        windowGames = w.recent.games,
                        attempts = p.recentAttempts,
                        solved = p.recentSolved,
                        games = data.evidence(data.recentGames, type),
                    )
                }
            recs += RecommendationDto(kind = "session", type = type, evidence = evidence)
        }

        // Types with enough recent mistakes, most frequent first.
        val frequent =
            weaknesses
                .filter { it.recent.mistakes >= MIN_RECENT_MISTAKES }
                .sortedByDescending { it.recent.mistakes }

        fun recentEvidence(w: WeaknessProgressDto) =
            EvidenceDto(
                reason = "recent_mistakes",
                count = w.recent.mistakes,
                windowGames = w.recent.games,
                games = data.evidence(data.recentGames, w.type),
            )

        // 2. Learn a theme: the first catalogue theme for the type that is not mastered.
        val themes = training.themeProgress(trainer)
        val themesGiven = mutableSetOf<String>()
        for (w in frequent) {
            val theme = themes.firstOrNull { w.type in it.mistakeTypes && it.mastery != "mastered" && it.id !in themesGiven } ?: continue
            themesGiven += theme.id
            recs +=
                RecommendationDto(kind = "theme", type = w.type, themeId = theme.id, themeTitle = theme.title, evidence = recentEvidence(w))
            if (themesGiven.size == 2) break
        }

        // 3. Opening course: the player reaches its opening and has not completed it.
        val lookback = data.games.take(COURSE_LOOKBACK_GAMES)
        val courses = training.courses(trainer.accountId).associateBy { it.id }
        for (course in content.courses) {
            if (course.eco.isEmpty() || courses[course.id]?.nextStepId == null) continue
            val matching = lookback.filter { ecoMatches(it.eco, course.eco) }
            if (matching.size < MIN_COURSE_GAMES) continue
            recs +=
                RecommendationDto(
                    kind = "course",
                    type = null,
                    courseId = course.id,
                    courseTitle = course.title,
                    evidence =
                        EvidenceDto(
                            reason = "opening_games",
                            count = matching.size,
                            windowGames = lookback.size,
                            games =
                                matching
                                    .take(
                                        EVIDENCE_GAMES,
                                    ).map { EvidenceGameDto(it.id, null, it.playedAt, data.username, it.opponent) },
                        ),
                )
        }

        // 4. Master game that illustrates a frequent type.
        val masterIds = masterGameIds()
        for (game in content.masterGames) {
            val types = game.headers["MistakeTypes"]?.split(",")?.map { it.trim() } ?: continue
            val w = frequent.firstOrNull { it.type in types } ?: continue
            val id = masterIds[game.externalId] ?: continue
            val year = game.headers["Date"]?.take(4)
            recs +=
                RecommendationDto(
                    kind = "master_game",
                    type = w.type,
                    gameId = id,
                    gameTitle = "${game.headers["White"]} – ${game.headers["Black"]}${year?.let { ", $it" } ?: ""}",
                    evidence = recentEvidence(w),
                )
        }

        // 5. The same mistake in followed players' games.
        frequent.firstOrNull()?.let { w ->
            val positions = followedPositions(trainer.accountId, w.type)
            if (positions.isNotEmpty()) {
                recs +=
                    RecommendationDto(
                        kind = "followed_position",
                        type = w.type,
                        followedUsername = positions.map { it.player }.distinct().singleOrNull(),
                        evidence = recentEvidence(w).copy(games = positions),
                    )
            }
        }

        return RecommendationsDto(data.username, recs.take(MAX_RECOMMENDATIONS))
    }

    private fun weakness(
        data: PlayerData,
        type: String,
    ): WeaknessProgressDto {
        val practice = data.practice[type]
        val recent = data.recentGames
        val baselineGames = practice?.let { data.baselineGames(it.started) }
        val sinceGames = practice?.let { data.sinceGames(it.started) }
        val baseline = baselineGames?.let { data.counts(it, type) }
        val since = sinceGames?.let { data.counts(it, type) }
        val direction = direction(baseline, since)
        val practised = practice != null && practice.attempts >= MIN_PRACTICE
        return WeaknessProgressDto(
            type = type,
            practiceStartedAt = practice?.started,
            attempts = practice?.attempts ?: 0,
            recentAttempts = practice?.recentAttempts ?: 0,
            recentSolved = practice?.recentSolved ?: 0,
            recent = window(data.counts(recent, type), recent),
            baseline = baseline?.let { window(it, baselineGames) },
            since = since?.let { window(it, sinceGames) },
            direction = direction.wire,
            persistent = practised && direction in setOf(Direction.MORE, Direction.NO_CLEAR_CHANGE),
            struggling = practice?.struggling == true,
        )
    }

    private fun window(
        counts: Counts,
        games: List<GameRow>,
    ) = RateWindowDto(
        games = counts.games,
        moves = counts.moves,
        mistakes = counts.mistakes,
        ratePerHundred = counts.ratePerHundred,
        enough = counts.enough,
        from = games.minOfOrNull { it.playedAt },
        to = games.maxOfOrNull { it.playedAt },
    )

    private fun priorityTypes(
        weaknesses: List<WeaknessProgressDto>,
        data: PlayerData,
    ): List<String> {
        val persistent = weaknesses.filter { it.persistent }.sortedByDescending { it.since?.ratePerHundred ?: 0.0 }
        val struggling =
            weaknesses
                .filter { it.struggling }
                .sortedBy { it.recentSolved.toDouble() / it.recentAttempts }
        return (persistent + struggling)
            .map { it.type }
            .distinct()
            .filter { it in data.practice }
            .take(MAX_PRIORITY_TYPES)
    }

    private fun focusOrder(
        weaknesses: List<WeaknessProgressDto>,
        priority: List<String>,
    ): List<String> {
        val rest =
            weaknesses
                .filter { it.type !in priority }
                .sortedWith(compareByDescending<WeaknessProgressDto> { it.recent.ratePerHundred }.thenBy { it.type })
                .map { it.type }
        return priority + rest
    }

    private fun load(trainer: Trainer): PlayerData {
        val userId = trainer.selfUserId
        val username =
            jdbc.queryForObject("SELECT chesscom_username FROM users WHERE id = ?", String::class.java, userId)!!
        // ADR 0026 §2: the newest classifier version among the player's current runs.
        val version =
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
        val analyzed =
            jdbc.queryForObject("SELECT count(*) FROM games WHERE user_id = ? AND current_run_id IS NOT NULL", Int::class.java, userId) ?: 0
        if (version == null) return PlayerData(username, null, emptyList(), analyzed, emptyMap(), practice(trainer.accountId))

        val games =
            jdbc.query(
                """
                SELECT g.id, g.played_at, g.eco, g.opp_username,
                       (SELECT count(*) FROM moves mo WHERE mo.game_id = g.id AND mo.color = g.user_color) AS moves
                FROM games g JOIN analysis_runs ar ON ar.id = g.current_run_id
                WHERE g.user_id = ? AND ar.classifier_version = ? AND g.played_at IS NOT NULL
                ORDER BY g.played_at DESC, g.id
                """,
                { rs, _ ->
                    GameRow(
                        id = rs.getObject("id", UUID::class.java),
                        playedAt = rs.getTimestamp("played_at").toInstant(),
                        moves = rs.getInt("moves"),
                        eco = rs.getString("eco"),
                        opponent = rs.getString("opp_username"),
                    )
                },
                userId,
                version,
            )
        // The player's own mistakes in each game's current run (data_model.md "Reading mistakes").
        val mistakes = mutableMapOf<UUID, MutableMap<String, MutableList<Int>>>()
        jdbc.query(
            """
            SELECT m.game_id, m.type, mo.ply
            FROM mistakes m
            JOIN move_evals me ON me.id = m.move_eval_id
            JOIN moves mo ON mo.id = me.move_id
            JOIN games g ON g.id = m.game_id
            JOIN analysis_runs ar ON ar.id = g.current_run_id
            WHERE m.user_id = ? AND me.run_id = g.current_run_id AND mo.color = g.user_color
              AND ar.classifier_version = ? AND m.type IS NOT NULL AND g.played_at IS NOT NULL
            ORDER BY mo.ply
            """,
            { rs ->
                mistakes
                    .getOrPut(rs.getObject("game_id", UUID::class.java)) { mutableMapOf() }
                    .getOrPut(rs.getString("type")) { mutableListOf() }
                    .add(rs.getInt("ply"))
            },
            userId,
            version,
        )
        return PlayerData(username, version, games, analyzed - games.size, mistakes, practice(trainer.accountId))
    }

    /** Per type: the account's first attempt on its own-game puzzles, all attempts, and the recent results. */
    private fun practice(accountId: UUID): Map<String, Practice> =
        jdbc
            .query(
                """
                WITH a AS (
                    SELECT t.theme AS type, pa.solved, pa.attempted_at,
                           row_number() OVER (PARTITION BY t.theme ORDER BY pa.attempted_at DESC) AS rn
                    FROM puzzle_attempts pa
                    JOIN puzzles p ON p.id = pa.puzzle_id
                    CROSS JOIN LATERAL jsonb_array_elements_text(p.themes) AS t(theme)
                    WHERE pa.account_id = ? AND p.source = ?
                )
                SELECT type, min(attempted_at) AS started, count(*) AS attempts,
                       count(*) FILTER (WHERE rn <= ?) AS recent,
                       count(*) FILTER (WHERE rn <= ? AND solved) AS recent_solved
                FROM a GROUP BY type
                """,
                { rs, _ ->
                    rs.getString("type") to
                        Practice(
                            started = rs.getObject("started", Timestamp::class.java).toInstant(),
                            attempts = rs.getInt("attempts"),
                            recentAttempts = rs.getInt("recent"),
                            recentSolved = rs.getInt("recent_solved"),
                        )
                },
                accountId,
                OWN_GAME_SOURCE,
                PRACTICE_RECENT,
                PRACTICE_RECENT,
            ).toMap()

    private fun masterGameIds(): Map<String, UUID> =
        jdbc
            .query(
                "SELECT g.external_id, g.id FROM games g JOIN users u ON u.id = g.user_id WHERE u.kind = 'library' AND g.source = ?",
                { rs, _ -> rs.getString("external_id") to rs.getObject("id", UUID::class.java) },
                LIBRARY_GAME_SOURCE,
            ).toMap()

    /**
     * The newest moves where a followed player made a mistake of [type] (their own moves, current
     * run), one per game, among their [FOLLOWED_LOOKBACK_GAMES] most recent analyzed games.
     */
    private fun followedPositions(
        accountId: UUID,
        type: String,
    ): List<EvidenceGameDto> =
        jdbc.query(
            """
            SELECT * FROM (
                SELECT DISTINCT ON (g.id) g.id, mo.ply, g.played_at, u.chesscom_username, g.opp_username
                FROM (
                    SELECT g.id, g.user_id, g.user_color, g.current_run_id, g.played_at, g.opp_username
                    FROM games g JOIN account_players ap ON ap.user_id = g.user_id
                    WHERE ap.account_id = ? AND ap.relation = 'following' AND g.current_run_id IS NOT NULL
                    ORDER BY g.played_at DESC NULLS LAST
                    LIMIT ?
                ) g
                JOIN users u ON u.id = g.user_id
                JOIN mistakes m ON m.game_id = g.id AND m.type = ?
                JOIN move_evals me ON me.id = m.move_eval_id AND me.run_id = g.current_run_id
                JOIN moves mo ON mo.id = me.move_id AND mo.color = g.user_color
                ORDER BY g.id, mo.ply
            ) first_per_game
            ORDER BY played_at DESC NULLS LAST
            LIMIT ?
            """,
            { rs, _ ->
                EvidenceGameDto(
                    gameId = rs.getObject("id", UUID::class.java),
                    ply = rs.getInt("ply"),
                    playedAt = rs.getTimestamp("played_at")?.toInstant(),
                    player = rs.getString("chesscom_username"),
                    opponent = rs.getString("opp_username"),
                )
            },
            accountId,
            FOLLOWED_LOOKBACK_GAMES,
            type,
            EVIDENCE_GAMES,
        )
}
