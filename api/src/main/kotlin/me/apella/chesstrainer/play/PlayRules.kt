package me.apella.chesstrainer.play

/** Levels the opponent plays at (ADR 0039 §2); the engine service accepts the same range. */
const val MIN_LEVEL = 800
const val MAX_LEVEL = 2400
const val LEVEL_STEP = 100

/** Without a rating, the default level. */
const val DEFAULT_LEVEL = 1200

/** Rapid only (ADR 0039 §3): "base+increment" in seconds. */
val TIME_CONTROLS = listOf("600+0", "600+5", "900+10", "1800+0")
const val DEFAULT_TIME_CONTROL = "900+10"

/** The blunder check also asks after every this many engine moves without a threat (§4). */
const val QUIET_CHECK_EVERY = 4

/** ADR 0040 §2: how often the API ends games whose player clock ran out. */
const val PRACTICE_FLAG_SWEEP_SECONDS = 30L

const val GAME_PLAYING = "playing"
const val GAME_FINISHED = "finished"
const val GAME_ABANDONED = "abandoned"

const val BY_PLAYER = "player"
const val BY_ENGINE = "engine"
const val BY_BOOK = "book"

val START_KINDS = setOf("start", "repertoire", "course", "endgame", "game")

const val INITIAL_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"

/** The practice player's games (ADR 0039 §1). */
const val PRACTICE_SOURCE = "practice"
const val PRACTICE_KIND = "practice"
const val RELATION_PRACTICE = "practice"

data class TimeControl(
    val base: Int,
    val increment: Int,
) {
    val id get() = "$base+$increment"

    /** "15+10" as players say it. */
    val label get() = "${base / 60}+$increment"
}

data class Outcome(
    val result: String,
    val reason: String,
)

/** Pure rules of a practice game: levels, clocks, results, the blunder check, and the PGN. */
object PlayRules {
    fun timeControl(id: String): TimeControl {
        require(id in TIME_CONTROLS) { "Time control is one of ${TIME_CONTROLS.joinToString()}" }
        val (base, inc) = id.split("+").map { it.toInt() }
        return TimeControl(base, inc)
    }

    /** The default level for a rating: rounded to [LEVEL_STEP], within the range. */
    fun defaultLevel(rating: Int?): Int {
        if (rating == null) return DEFAULT_LEVEL
        val rounded = Math.round(rating / LEVEL_STEP.toDouble()).toInt() * LEVEL_STEP
        return rounded.coerceIn(MIN_LEVEL, MAX_LEVEL)
    }

    fun requireLevel(level: Int) =
        require(level in MIN_LEVEL..MAX_LEVEL && level % LEVEL_STEP == 0) { "Level is $MIN_LEVEL to $MAX_LEVEL in steps of $LEVEL_STEP" }

    /** The side to move in a FEN. */
    fun toMove(fen: String) = if (fen.split(" ").getOrNull(1) == "b") "black" else "white"

    /** The player's clock after a move that took [elapsedMs], or null when the time ran out first. */
    fun clockAfterMove(
        clockMs: Long,
        elapsedMs: Long,
        incrementSeconds: Int,
    ): Long? {
        val left = clockMs - elapsedMs
        return if (left <= 0) null else left + incrementSeconds * 1000L
    }

    /**
     * The result of a game-over reason from the engine service, for the player. A checkmate is a
     * win when the player gave it ([byPlayer]); every other ending is a draw.
     */
    fun outcome(
        reason: String,
        byPlayer: Boolean,
    ): Outcome =
        when (reason) {
            "checkmate" -> Outcome(if (byPlayer) "win" else "loss", "checkmate")
            else -> Outcome("draw", reason)
        }

    /** Whether to ask the blunder check after an engine move, and the quiet count after it. */
    fun ask(
        threat: Boolean,
        quietMoves: Int,
    ): Pair<Boolean, Int> =
        when {
            threat -> true to quietMoves
            quietMoves + 1 >= QUIET_CHECK_EVERY -> true to 0
            else -> false to quietMoves + 1
        }

    /** A blunder-check answer is right when it names the threat move, or "none" when there is none. */
    fun correct(
        expectedUci: String?,
        answerUci: String?,
    ) = expectedUci == answerUci

    /** "[%clk h:mm:ss.s]" for a clock in milliseconds. */
    fun clk(ms: Long): String {
        val tenths = (ms.coerceAtLeast(0) + 50) / 100
        val h = tenths / 36000
        val m = tenths / 600 % 60
        val s = tenths / 10 % 60
        return "[%clk $h:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}.${tenths % 10}]"
    }

    data class PgnMove(
        val san: String,
        val clockMs: Long?,
    )

    /** The PGN of a finished practice game, with clocks, from [startFen] (SetUp/FEN unless it is the initial position). */
    fun pgn(
        headers: List<Pair<String, String>>,
        startFen: String,
        moves: List<PgnMove>,
        result: String,
    ): String {
        val all = headers.toMutableList()
        if (startFen != INITIAL_FEN) {
            all += "SetUp" to "1"
            all += "FEN" to startFen
        }
        val head = all.joinToString("\n") { (k, v) -> "[$k \"${v.replace("\\", "\\\\").replace("\"", "\\\"")}\"]" }
        val whiteFirst = toMove(startFen) == "white"
        val number = startFen.split(" ").getOrNull(5)?.toIntOrNull() ?: 1
        val body =
            moves
                .mapIndexed { i, m ->
                    val half = i + if (whiteFirst) 0 else 1
                    val n = number + half / 2
                    val prefix =
                        when {
                            half % 2 == 0 -> "$n. "
                            i == 0 -> "$n... "
                            else -> ""
                        }
                    "$prefix${m.san}${m.clockMs?.let { " {${clk(it)}}" } ?: ""}"
                }.joinToString(" ")
        return "$head\n\n${if (body.isEmpty()) "" else "$body "}$result\n"
    }

    /** "1-0", "0-1" or "1/2-1/2" for the player's [result] as [color]. */
    fun pgnResult(
        result: String,
        color: String,
    ) = when (result) {
        "draw" -> "1/2-1/2"
        "win" -> if (color == "white") "1-0" else "0-1"
        else -> if (color == "white") "0-1" else "1-0"
    }
}
