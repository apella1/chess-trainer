package me.apella.chesstrainer.sync

import me.apella.chesstrainer.common.PgnHeaders
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter

/** A Lichess game mapped to the columns of `games` (ADR 0028 §4). */
data class LichessGame(
    val externalId: String,
    val url: String?,
    val pgn: String,
    val playedAt: Instant?,
    val timeClass: String?,
    val timeControl: String?,
    val userColor: String,
    val result: String?,
    val termination: String?,
    val userRating: Int?,
    val oppRating: Int?,
    val oppUsername: String?,
    val eco: String?,
    val openingName: String?,
)

object LichessPgn {
    private val DATE = DateTimeFormatter.ofPattern("yyyy.MM.dd")

    /** Splits a PGN stream into games: a header line after movetext starts the next game. */
    fun split(
        lines: Sequence<String>,
        onGame: (String) -> Unit,
    ) {
        val current = StringBuilder()
        var inMoves = false
        for (line in lines) {
            val t = line.trim()
            if (t.startsWith("[") && inMoves) {
                onGame(current.toString().trim())
                current.clear()
                inMoves = false
            }
            if (t.isNotEmpty() && !t.startsWith("[")) inMoves = true
            current.append(line).append('\n')
        }
        if (current.isNotBlank()) onGame(current.toString().trim())
    }

    /** Maps one game for [username], or null when it is not a standard game the player took part in. */
    fun map(
        pgn: String,
        username: String,
    ): LichessGame? {
        val h = PgnHeaders.parse(pgn)
        val variant = h["Variant"]
        if (variant != null && !variant.equals("Standard", ignoreCase = true)) return null
        val externalId = h["GameId"] ?: h["Site"]?.substringAfterLast('/')?.takeIf { it.isNotBlank() } ?: return null
        val color =
            when {
                h["White"].equals(username, ignoreCase = true) -> "white"
                h["Black"].equals(username, ignoreCase = true) -> "black"
                else -> return null
            }
        val opp = if (color == "white") "Black" else "White"
        val mine = if (color == "white") "White" else "Black"
        val result =
            when (h["Result"]) {
                "1/2-1/2" -> "draw"
                "1-0" -> if (color == "white") "win" else "loss"
                "0-1" -> if (color == "black") "win" else "loss"
                else -> null
            }
        return LichessGame(
            externalId = externalId,
            url = h["Site"],
            pgn = pgn,
            playedAt = playedAt(h["UTCDate"], h["UTCTime"]),
            timeClass = timeClass(h["TimeControl"]),
            timeControl = timeControl(h["TimeControl"]),
            userColor = color,
            result = result,
            termination = h["Termination"],
            userRating = h["${mine}Elo"]?.toIntOrNull(),
            oppRating = h["${opp}Elo"]?.toIntOrNull(),
            oppUsername = h[opp],
            eco = h["ECO"]?.takeIf { it != "?" },
            openingName = PgnHeaders.openingName(h)?.takeIf { it != "?" },
        )
    }

    fun playedAt(
        date: String?,
        time: String?,
    ): Instant? =
        runCatching {
            LocalDate.parse(date, DATE).atTime(LocalTime.parse(time ?: "00:00:00")).toInstant(ZoneOffset.UTC)
        }.getOrNull()

    /** "300+0" → "300" (the chess.com form); "180+2" and "-" stay. */
    fun timeControl(tc: String?): String? = tc?.removeSuffix("+0")

    /** Lichess's estimate (base + 40 × increment), folded into the app's four classes. */
    fun timeClass(tc: String?): String? {
        if (tc == null) return null
        if (tc == "-") return "daily"
        val parts = tc.split("+")
        val base = parts[0].toLongOrNull() ?: return null
        val inc = parts.getOrNull(1)?.toLongOrNull() ?: 0
        val estimate = base + 40 * inc
        return when {
            estimate < 180 -> "bullet"
            estimate < 480 -> "blitz"
            else -> "rapid"
        }
    }
}
