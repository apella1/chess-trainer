package me.apella.chesstrainer.play

import me.apella.chesstrainer.accounts.PlayerAccess
import me.apella.chesstrainer.accounts.Trainer
import me.apella.chesstrainer.common.ConflictException
import me.apella.chesstrainer.common.NotFoundException
import me.apella.chesstrainer.diagnosis.DiagnosisService
import me.apella.chesstrainer.endgames.EndgameContent
import me.apella.chesstrainer.endgames.EngineClient
import me.apella.chesstrainer.endgames.PracticeFacts
import me.apella.chesstrainer.jobs.JobService
import me.apella.chesstrainer.training.TrainingContent
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import org.springframework.transaction.support.TransactionTemplate
import tools.jackson.module.kotlin.jacksonObjectMapper
import tools.jackson.module.kotlin.readValue
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.util.UUID

/** The time class whose rating sets the default level without a goal (as in the plan). */
private const val DEFAULT_LEVEL_TIME_CLASS = "rapid"

/** Recent practice games on the Play page. */
private const val RECENT_GAMES = 10

private val UCI = Regex("^[a-h][1-8][a-h][1-8][qrbn]?$")

/**
 * Practice play (ADR 0039): games against the engine service's human-like opponent, from a chosen
 * start, with server-kept clocks and an optional blunder check. A finished game is stored in
 * `games` under the account's practice player and analyzed like any other.
 */
@Service
class PlayService(
    private val jdbc: JdbcTemplate,
    private val engine: EngineClient,
    private val content: TrainingContent,
    private val endgames: EndgameContent,
    private val access: PlayerAccess,
    private val jobs: JobService,
    private val diagnosis: DiagnosisService,
    private val tx: TransactionTemplate,
) {
    private val mapper = jacksonObjectMapper()

    /** Tests move "now" to check the clocks. */
    var clock: Clock = Clock.systemUTC()

    data class StoredMove(
        val uci: String,
        val san: String,
        val by: String,
        val clockMs: Long? = null,
        val thinkMs: Long? = null,
        val engine: String? = null,
    )

    data class PendingCheck(
        val ply: Int,
        val uci: String? = null,
        val san: String? = null,
        val gainPct: Double? = null,
    )

    private data class Row(
        val id: UUID,
        val status: String,
        val startKind: String,
        val startRef: String?,
        val startFen: String,
        val fen: String,
        val playerColor: String,
        val level: Int,
        val engineName: String?,
        val base: Int,
        val increment: Int,
        val playerClockMs: Long,
        val engineClockMs: Long,
        val turnStartedAt: Instant,
        val moves: List<StoredMove>,
        val blunderCheck: Boolean,
        val pending: PendingCheck?,
        val checks: List<ThreatCheckDto>,
        val quietMoves: Int,
        val result: String?,
        val endReason: String?,
        val gameId: UUID?,
        val analysisStatus: String?,
        val createdAt: Instant,
        val finishedAt: Instant?,
    )

    private val columns =
        """
        p.id, p.status, p.start_kind, p.start_ref, p.start_fen, p.fen, p.player_color, p.level, p.engine_name, p.base_seconds,
        p.increment_seconds, p.player_clock_ms, p.engine_clock_ms, p.turn_started_at, p.moves::text AS moves, p.blunder_check,
        p.pending_check::text AS pending_check, p.threat_checks::text AS threat_checks, p.quiet_moves, p.result, p.end_reason,
        p.game_id, g.analysis_status, p.created_at, p.finished_at
        """

    private fun ResultSet.toRow() =
        Row(
            id = getObject("id", UUID::class.java),
            status = getString("status"),
            startKind = getString("start_kind"),
            startRef = getString("start_ref"),
            startFen = getString("start_fen"),
            fen = getString("fen"),
            playerColor = getString("player_color"),
            level = getInt("level"),
            engineName = getString("engine_name"),
            base = getInt("base_seconds"),
            increment = getInt("increment_seconds"),
            playerClockMs = getLong("player_clock_ms"),
            engineClockMs = getLong("engine_clock_ms"),
            turnStartedAt = getTimestamp("turn_started_at").toInstant(),
            moves = mapper.readValue<List<StoredMove>>(getString("moves")),
            blunderCheck = getBoolean("blunder_check"),
            pending = getString("pending_check")?.let { mapper.readValue<PendingCheck>(it) },
            checks = mapper.readValue<List<ThreatCheckDto>>(getString("threat_checks")),
            quietMoves = getInt("quiet_moves"),
            result = getString("result"),
            endReason = getString("end_reason"),
            gameId = getObject("game_id", UUID::class.java),
            analysisStatus = getString("analysis_status"),
            createdAt = getTimestamp("created_at").toInstant(),
            finishedAt = getTimestamp("finished_at")?.toInstant(),
        )

    private fun row(
        trainer: Trainer,
        id: UUID,
        forUpdate: Boolean = false,
    ): Row = rowOrNull(trainer, id, if (forUpdate) "FOR UPDATE OF p" else "") ?: throw NotFoundException("Practice game $id not found")

    private fun rowOrNull(
        trainer: Trainer,
        id: UUID,
        lock: String,
    ): Row? =
        jdbc
            .query(
                """
                SELECT $columns FROM practice_games p LEFT JOIN games g ON g.id = p.game_id
                WHERE p.id = ? AND p.account_id = ? $lock
                """,
                { rs, _ -> rs.toRow() },
                id,
                trainer.accountId,
            ).firstOrNull()

    /** When the player's flag falls (or fell) on the running turn. */
    private fun Row.flagAt(): Instant = turnStartedAt.plusMillis(playerClockMs)

    private fun Row.flagged(): Boolean = turn() == BY_PLAYER && !clock.instant().isBefore(flagAt())

    private fun Row.turn(): String? =
        when {
            status != GAME_PLAYING -> null
            PlayRules.toMove(fen) == playerColor -> BY_PLAYER
            else -> BY_ENGINE
        }

    private fun Row.toDto(): PracticeGameDto {
        val tc = TimeControl(base, increment)
        return PracticeGameDto(
            id = id,
            status = status,
            startKind = startKind,
            startRef = startRef,
            startFen = startFen,
            fen = fen,
            playerColor = playerColor,
            level = level,
            opponent = engineName,
            timeControl = TimeControlDto(tc.id, tc.label, tc.base, tc.increment),
            playerClockMs = playerClockMs,
            engineClockMs = engineClockMs,
            turn = turn(),
            turnStartedAt = turnStartedAt,
            serverNow = clock.instant(),
            moves = moves.map { PlayMoveDto(it.uci, it.san, it.by, it.clockMs, it.thinkMs, it.engine) },
            blunderCheck = blunderCheck,
            question = pending != null,
            checks = checks,
            score = CheckScoreDto(checks.size, checks.count { it.correct }),
            result = result,
            endReason = endReason,
            gameId = gameId,
            analysisStatus = analysisStatus,
            createdAt = createdAt,
            finishedAt = finishedAt,
        )
    }

    // --- The practice player (ADR 0039 §1) ---

    /** The account's practice player, created with its link on first use. */
    private fun practicePlayer(accountId: UUID): UUID {
        existingPracticePlayer(accountId)?.let { return it }
        val username = "practice:$accountId"
        jdbc.update(
            "INSERT INTO users (chesscom_username, display_name, kind) VALUES (?, 'Practice', ?) ON CONFLICT (chesscom_username) DO NOTHING",
            username,
            PRACTICE_KIND,
        )
        val userId = jdbc.queryForObject("SELECT id FROM users WHERE chesscom_username = ?", UUID::class.java, username)!!
        jdbc.update(
            "INSERT INTO account_players (account_id, user_id, relation) VALUES (?, ?, ?) ON CONFLICT DO NOTHING",
            accountId,
            userId,
            RELATION_PRACTICE,
        )
        return userId
    }

    private fun existingPracticePlayer(accountId: UUID): UUID? =
        jdbc
            .query(
                "SELECT user_id FROM account_players WHERE account_id = ? AND relation = ?",
                { rs, _ -> rs.getObject(1, UUID::class.java) },
                accountId,
                RELATION_PRACTICE,
            ).firstOrNull()

    /** The player's latest rating in the goal's time class (rapid without a goal). */
    private fun rating(trainer: Trainer): Int? {
        val timeClass =
            jdbc
                .query(
                    "SELECT time_class FROM training_goals WHERE account_id = ? AND replaced_at IS NULL",
                    { rs, _ -> rs.getString(1) },
                    trainer.accountId,
                ).firstOrNull() ?: DEFAULT_LEVEL_TIME_CLASS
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

    // --- Overview ---

    @Transactional
    fun overview(trainer: Trainer): PracticeOverviewDto {
        val rating = rating(trainer)
        val current =
            jdbc
                .query(
                    "SELECT id FROM practice_games WHERE account_id = ? AND status = ?",
                    { rs, _ -> rs.getObject(1, UUID::class.java) },
                    trainer.accountId,
                    GAME_PLAYING,
                ).firstOrNull()
                ?.let { game(trainer, it) }
                ?.takeIf { it.status == GAME_PLAYING }
        val recent =
            jdbc
                .query(
                    """
                    SELECT $columns FROM practice_games p LEFT JOIN games g ON g.id = p.game_id
                    WHERE p.account_id = ? AND p.status = ? ORDER BY p.finished_at DESC LIMIT ?
                    """,
                    { rs, _ -> rs.toRow() },
                    trainer.accountId,
                    GAME_FINISHED,
                    RECENT_GAMES,
                ).map {
                    RecentPracticeDto(
                        it.id,
                        it.gameId,
                        it.result,
                        it.endReason,
                        it.level,
                        it.engineName,
                        it.startKind,
                        TimeControl(it.base, it.increment).label,
                        CheckScoreDto(it.checks.size, it.checks.count { c -> c.correct }),
                        it.analysisStatus,
                        it.finishedAt,
                    )
                }
        val clockProfile =
            existingPracticePlayer(trainer.accountId)
                ?.let { diagnosis.diagnose(Trainer(trainer.accountId, it)).clock }
                ?.takeIf { it.games > 0 }
        return PracticeOverviewDto(
            levels = (MIN_LEVEL..MAX_LEVEL step LEVEL_STEP).toList(),
            defaultLevel = PlayRules.defaultLevel(rating),
            rating = rating,
            timeControls =
                TIME_CONTROLS.map {
                    PlayRules.timeControl(it).let { tc ->
                        TimeControlDto(tc.id, tc.label, tc.base, tc.increment)
                    }
                },
            defaultTimeControl = DEFAULT_TIME_CONTROL,
            current = current,
            recent = recent,
            clock = clockProfile,
        )
    }

    // --- Starting ---

    private data class Start(
        val ref: String?,
        val fen: String,
        val color: String,
        val book: List<StoredMove>,
    )

    private fun requireColor(color: String?) = color?.also { require(it == "white" || it == "black") { "color is white or black" } }

    private fun bookOf(moves: List<String>): Pair<List<StoredMove>, String> {
        val facts = engine.line(moves, null)
        require(facts.legal) { facts.error ?: "The start line has an illegal move" }
        require(facts.moves.isNotEmpty()) { "The start line has no moves" }
        return facts.moves.map { StoredMove(it.uci, it.san, BY_BOOK) } to facts.moves.last().fenAfter
    }

    private fun resolve(
        trainer: Trainer,
        r: StartPracticeRequest,
    ): Start {
        require(r.kind in START_KINDS) { "Unknown start ${r.kind}" }
        val color = requireColor(r.color)
        return when (r.kind) {
            "repertoire" -> {
                val id = r.repertoireMoveId ?: throw IllegalArgumentException("A repertoire start needs a move")
                val (moveColor, path) =
                    jdbc
                        .query(
                            "SELECT color, path_uci::text AS path, uci FROM repertoire_moves WHERE id = ? AND account_id = ? AND removed_at IS NULL",
                            {
                                rs,
                                _,
                                ->
                                rs.getString("color") to (mapper.readValue<List<String>>(rs.getString("path")) + rs.getString("uci"))
                            },
                            id,
                            trainer.accountId,
                        ).firstOrNull() ?: throw NotFoundException("Repertoire move $id not found")
                val (book, fen) = bookOf(path)
                Start("repertoire:$id", fen, moveColor, book)
            }
            "course" -> {
                val course = r.courseId?.let { content.course(it) } ?: throw IllegalArgumentException("Unknown course ${r.courseId}")
                val step = course.steps.firstOrNull { it.id == r.stepId } ?: throw IllegalArgumentException("Unknown step ${r.stepId}")
                val line = step.lines.firstOrNull { it.id == r.lineId } ?: throw IllegalArgumentException("Unknown line ${r.lineId}")
                val (book, fen) = bookOf(listOf(line.moves))
                Start("course:${course.id}:${step.id}:${line.id}", fen, color ?: "white", book)
            }
            "endgame" -> {
                val key = r.endgameKey ?: throw IllegalArgumentException("An endgame start needs a position")
                val (_, position) = endgames.position(key) ?: throw IllegalArgumentException("Unknown endgame position $key")
                Start(key, position.fen, PlayRules.toMove(position.fen), emptyList())
            }
            "game" -> {
                val gameId = r.gameId ?: throw IllegalArgumentException("A game start needs a game")
                val ply = r.ply ?: throw IllegalArgumentException("A game start needs a ply")
                access.requireGame(gameId)
                val owner = jdbc.queryForObject("SELECT user_id FROM games WHERE id = ?", UUID::class.java, gameId)
                require(owner == trainer.selfUserId || owner == existingPracticePlayer(trainer.accountId)) {
                    "Only your own games give starting positions"
                }
                val (fen, userColor) =
                    jdbc
                        .query(
                            "SELECT m.fen_before, g.user_color FROM moves m JOIN games g ON g.id = m.game_id WHERE m.game_id = ? AND m.ply = ?",
                            { rs, _ -> rs.getString(1) to rs.getString(2) },
                            gameId,
                            ply,
                        ).firstOrNull() ?: throw IllegalArgumentException("Ply $ply is not in this game")
                Start("game:$gameId:$ply", fen, userColor ?: "white", emptyList())
            }
            else -> Start(null, INITIAL_FEN, color ?: "white", emptyList())
        }
    }

    @Transactional
    fun start(
        trainer: Trainer,
        r: StartPracticeRequest,
    ): PracticeGameDto {
        val tc = PlayRules.timeControl(r.timeControl)
        val level = r.level ?: PlayRules.defaultLevel(rating(trainer))
        PlayRules.requireLevel(level)
        val start = resolve(trainer, r)
        // The start position before the book moves is where the PGN begins.
        val pgnStart = if (start.book.isEmpty()) start.fen else INITIAL_FEN
        jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(? || ':practice', 0))", trainer.accountId.toString())
        jdbc.update(
            "UPDATE practice_games SET status = ?, finished_at = ? WHERE account_id = ? AND status = ?",
            GAME_ABANDONED,
            Timestamp.from(clock.instant()),
            trainer.accountId,
            GAME_PLAYING,
        )
        val id = UUID.randomUUID()
        val now = Timestamp.from(clock.instant())
        jdbc.update(
            """
            INSERT INTO practice_games (id, account_id, start_kind, start_ref, start_fen, fen, player_color, level, base_seconds,
                increment_seconds, player_clock_ms, engine_clock_ms, turn_started_at, moves, blunder_check, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CAST(? AS jsonb), ?, ?)
            """,
            id,
            trainer.accountId,
            r.kind,
            start.ref,
            pgnStart,
            start.fen,
            start.color,
            level,
            tc.base,
            tc.increment,
            tc.base * 1000L,
            tc.base * 1000L,
            now,
            mapper.writeValueAsString(start.book),
            r.blunderCheck,
            now,
        )
        val row = row(trainer, id, forUpdate = true)
        if (row.turn() == BY_ENGINE) {
            val facts = engine.practiceMove(row.startFen, row.moves.map { it.uci }, null, row.level, row.blunderCheck)
            applyEngine(trainer, row, row.moves, row.playerClockMs, facts)
        }
        return game(trainer, id)
    }

    // --- Playing ---

    /** The game; a read after the player's time ran out ends it on time. */
    @Transactional
    fun game(
        trainer: Trainer,
        id: UUID,
    ): PracticeGameDto {
        val row = row(trainer, id, forUpdate = true)
        if (row.flagged()) {
            finish(trainer, row, row.moves, 0, row.engineClockMs, Outcome("loss", "time"), at = row.flagAt())
            return row(trainer, id).toDto()
        }
        return row.toDto()
    }

    private fun elapsedMs(row: Row) = Duration.between(row.turnStartedAt, clock.instant()).toMillis().coerceAtLeast(0)

    @Transactional
    fun move(
        trainer: Trainer,
        id: UUID,
        uci: String,
    ): PracticeGameDto {
        require(UCI.matches(uci)) { "$uci is not a UCI move" }
        val row = row(trainer, id, forUpdate = true)
        if (row.status != GAME_PLAYING) throw ConflictException("This game has ended")
        if (row.turn() != BY_PLAYER) throw ConflictException("It is not your move")
        if (row.pending != null) throw ConflictException("Answer the blunder check first: what does your opponent threaten?")
        val playerClock = PlayRules.clockAfterMove(row.playerClockMs, elapsedMs(row), row.increment)
        if (playerClock == null) {
            finish(trainer, row, row.moves, 0, row.engineClockMs, Outcome("loss", "time"), at = row.flagAt())
            return row(trainer, id).toDto()
        }
        val facts = engine.practiceMove(row.startFen, row.moves.map { it.uci }, uci, row.level, row.blunderCheck)
        require(facts.legal) { facts.error ?: "Illegal move $uci" }
        val moves = row.moves + StoredMove(uci, facts.playerMove!!.san, BY_PLAYER, playerClock)
        facts.gameOverAfterPlayer?.let {
            finish(trainer, row, moves, playerClock, row.engineClockMs, PlayRules.outcome(it, byPlayer = true), facts.fen)
            return row(trainer, id).toDto()
        }
        applyEngine(trainer, row, moves, playerClock, facts)
        return row(trainer, id).toDto()
    }

    /** Records the engine's reply in [facts]: its clock, the blunder-check question, a game end. */
    private fun applyEngine(
        trainer: Trainer,
        row: Row,
        movesBefore: List<StoredMove>,
        playerClock: Long,
        facts: PracticeFacts,
    ) {
        val reply = facts.engineMove ?: throw IllegalStateException("The engine service gave no reply")
        val think = facts.thinkMs ?: 0
        val engineClock = (row.engineClockMs - think).coerceAtLeast(1) + row.increment * 1000L
        val moves = movesBefore + StoredMove(reply.uci, reply.san, BY_ENGINE, engineClock, think, facts.engineName)
        facts.gameOverAfterEngine?.let {
            finish(trainer, row, moves, playerClock, engineClock, PlayRules.outcome(it, byPlayer = false), facts.fen, facts.engineName)
            return
        }
        var pending: PendingCheck? = null
        var quiet = row.quietMoves
        if (row.blunderCheck && facts.threatChecked) {
            val (ask, nextQuiet) = PlayRules.ask(facts.threat != null, row.quietMoves)
            quiet = nextQuiet
            if (ask) pending = PendingCheck(moves.size, facts.threat?.uci, facts.threat?.san, facts.threat?.gainPct)
        }
        jdbc.update(
            """
            UPDATE practice_games SET moves = CAST(? AS jsonb), fen = ?, player_clock_ms = ?, engine_clock_ms = ?, turn_started_at = ?,
                pending_check = CAST(? AS jsonb), quiet_moves = ?, engine_name = COALESCE(?, engine_name)
            WHERE id = ?
            """,
            mapper.writeValueAsString(moves),
            facts.fen,
            playerClock,
            engineClock,
            Timestamp.from(clock.instant()),
            pending?.let { mapper.writeValueAsString(it) },
            quiet,
            facts.engineName,
            row.id,
        )
    }

    @Transactional
    fun answer(
        trainer: Trainer,
        id: UUID,
        request: ThreatAnswerRequest,
    ): ThreatAnswerDto {
        request.uci?.let { require(UCI.matches(it)) { "$it is not a UCI move" } }
        val row = row(trainer, id, forUpdate = true)
        if (row.status != GAME_PLAYING) throw ConflictException("This game has ended")
        val pending = row.pending ?: throw ConflictException("There is no question to answer")
        val correct = PlayRules.correct(pending.uci, request.uci)
        val checks = row.checks + ThreatCheckDto(pending.ply, pending.uci, pending.san, request.uci, correct)
        jdbc.update(
            "UPDATE practice_games SET pending_check = NULL, threat_checks = CAST(? AS jsonb) WHERE id = ?",
            mapper.writeValueAsString(checks),
            id,
        )
        return ThreatAnswerDto(correct, pending.uci, pending.san, game(trainer, id))
    }

    @Transactional
    fun resign(
        trainer: Trainer,
        id: UUID,
    ): PracticeGameDto {
        val row = row(trainer, id, forUpdate = true)
        if (row.status != GAME_PLAYING) throw ConflictException("This game has ended")
        if (row.flagged()) {
            // The flag fell before the resignation: the game was already lost on time.
            finish(trainer, row, row.moves, 0, row.engineClockMs, Outcome("loss", "time"), at = row.flagAt())
            return row(trainer, id).toDto()
        }
        val playerClock = if (row.turn() == BY_PLAYER) (row.playerClockMs - elapsedMs(row)).coerceAtLeast(0) else row.playerClockMs
        finish(trainer, row, row.moves, playerClock, row.engineClockMs, Outcome("loss", "resignation"))
        return row(trainer, id).toDto()
    }

    // --- Finishing ---

    private fun termination(
        outcome: Outcome,
        opponent: String,
    ) = when (outcome.reason) {
        "checkmate" -> if (outcome.result == "win") "Won by checkmate" else "$opponent won by checkmate"
        "time" -> "Lost on time"
        "resignation" -> "Resigned"
        else -> "Drawn by ${outcome.reason.replace('_', ' ')}"
    }

    /** Ends the game, stores it under the practice player, and queues its analysis (ADR 0039 §1). */
    private fun finish(
        trainer: Trainer,
        row: Row,
        moves: List<StoredMove>,
        playerClock: Long,
        engineClock: Long,
        outcome: Outcome,
        fen: String? = null,
        engineName: String? = null,
        at: Instant = clock.instant(),
    ) {
        // A time loss is dated when the flag fell, however late it is noticed (ADR 0040 §2).
        val now = at
        val opponent = engineName ?: row.engineName ?: "Stockfish ${row.level}"
        val practiceId = practicePlayer(trainer.accountId)
        val self = jdbc.queryForObject("SELECT chesscom_username FROM users WHERE id = ?", String::class.java, trainer.selfUserId)!!
        val tc = TimeControl(row.base, row.increment)
        val white = row.playerColor == "white"
        val result = PlayRules.pgnResult(outcome.result, row.playerColor)
        val headers =
            listOf(
                "Event" to "Practice game",
                "Site" to "Chess Trainer",
                "Date" to DateTimeFormatter.ofPattern("yyyy.MM.dd").withZone(ZoneOffset.UTC).format(now),
                "White" to if (white) self else opponent,
                "Black" to if (white) opponent else self,
                "Result" to result,
                "TimeControl" to tc.id,
                "Termination" to termination(outcome, opponent),
            )
        val pgn =
            PlayRules.pgn(
                headers,
                row.startFen,
                moves.map { PlayRules.PgnMove(it.san, it.clockMs ?: if (it.by == BY_BOOK) tc.base * 1000L else null) },
                result,
            )
        val gameId = UUID.randomUUID()
        jdbc.update(
            """
            INSERT INTO games (id, user_id, source, external_id, pgn, played_at, time_class, time_control, user_color, result, termination,
                               user_rating, opp_rating, opp_username)
            VALUES (?, ?, ?, ?, ?, ?, 'rapid', ?, ?, ?, ?, ?, ?, ?)
            """,
            gameId,
            practiceId,
            PRACTICE_SOURCE,
            row.id.toString(),
            pgn,
            Timestamp.from(now),
            tc.id,
            row.playerColor,
            outcome.result,
            termination(outcome, opponent),
            rating(trainer),
            row.level,
            opponent,
        )
        jdbc.update(
            """
            UPDATE practice_games SET status = ?, result = ?, end_reason = ?, moves = CAST(? AS jsonb), fen = COALESCE(?, fen),
                player_clock_ms = ?, engine_clock_ms = ?, pending_check = NULL, engine_name = ?, game_id = ?, finished_at = ?
            WHERE id = ?
            """,
            GAME_FINISHED,
            outcome.result,
            outcome.reason,
            mapper.writeValueAsString(moves),
            fen,
            playerClock,
            engineClock,
            opponent,
            gameId,
            Timestamp.from(now),
            row.id,
        )
        // The full run first: enqueueAnalysis skips a game that already has an analyze_game job (as in sync).
        jobs.enqueueAnalysis(practiceId, gameId)
        jobs.enqueueFirstPass(practiceId, gameId)
    }

    // --- For the daily plan (ADR 0040 §3) ---

    /** Practice games finished (won, lost or drawn; not abandoned) in [start, end). */
    fun finishedBetween(
        accountId: UUID,
        start: Instant,
        end: Instant,
    ): Int =
        jdbc.queryForObject(
            "SELECT count(*) FROM practice_games WHERE account_id = ? AND status = ? AND finished_at >= ? AND finished_at < ?",
            Int::class.java,
            accountId,
            GAME_FINISHED,
            Timestamp.from(start),
            Timestamp.from(end),
        ) ?: 0

    fun finishedSince(
        accountId: UUID,
        since: Instant,
    ): Boolean =
        jdbc.queryForObject(
            "SELECT EXISTS (SELECT 1 FROM practice_games WHERE account_id = ? AND status = ? AND finished_at >= ?)",
            Boolean::class.java,
            accountId,
            GAME_FINISHED,
            Timestamp.from(since),
        ) ?: false

    // --- Flag sweep (ADR 0040 §2) ---

    /** Ends every game whose player clock has run out, each in its own transaction; returns how many. */
    fun sweepFlags(): Int {
        val due =
            jdbc.query(
                """
                SELECT p.id, p.account_id, ap.user_id
                FROM practice_games p JOIN account_players ap ON ap.account_id = p.account_id AND ap.relation = 'self'
                WHERE p.status = ? AND p.turn_started_at + p.player_clock_ms * INTERVAL '1 millisecond' <= ?
                """,
                { rs, _ ->
                    Trainer(rs.getObject("account_id", UUID::class.java), rs.getObject("user_id", UUID::class.java)) to
                        rs.getObject("id", UUID::class.java)
                },
                GAME_PLAYING,
                Timestamp.from(clock.instant()),
            )
        return due.count { (trainer, id) ->
            tx.execute {
                // A request holding the game finishes it itself; the sweep skips it.
                val row = rowOrNull(trainer, id, "FOR UPDATE OF p SKIP LOCKED")
                if (row != null && row.flagged()) {
                    finish(trainer, row, row.moves, 0, row.engineClockMs, Outcome("loss", "time"), at = row.flagAt())
                    true
                } else {
                    false
                }
            } == true
        }
    }
}
