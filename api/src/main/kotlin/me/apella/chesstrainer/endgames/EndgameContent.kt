package me.apella.chesstrainer.endgames

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import org.springframework.core.io.support.PathMatchingResourcePatternResolver
import org.springframework.stereotype.Component
import tools.jackson.module.kotlin.jacksonObjectMapper
import tools.jackson.module.kotlin.readValue

@JsonIgnoreProperties(ignoreUnknown = true)
data class EndgameLibrary(
    val version: Int,
    val license: String,
    val lessons: List<EndgameLessonContent>,
)

@JsonIgnoreProperties(ignoreUnknown = true)
data class EndgameLessonContent(
    val id: String,
    val title: String,
    val summary: String,
    val paragraphs: List<String>,
    val positions: List<EndgamePositionContent>,
)

@JsonIgnoreProperties(ignoreUnknown = true)
data class EndgamePositionContent(
    val id: String,
    val title: String,
    val prompt: String,
    val fen: String,
    val goal: String,
    val moveLimit: Int,
    val keyMove: String,
    val keyMoveSan: String,
)

/**
 * The endgame library (ADR 0037 §2): `content/endgames.json`, checked by the worker's engine
 * tests. Loaded once at startup; positions are named `lib:<lesson>:<position>`.
 */
@Component
class EndgameContent {
    val library: EndgameLibrary =
        PathMatchingResourcePatternResolver()
            .getResource("classpath:content/endgames.json")
            .inputStream
            .use { jacksonObjectMapper().readValue<EndgameLibrary>(it) }

    fun lesson(id: String): EndgameLessonContent? = library.lessons.firstOrNull { it.id == id }

    /** The lesson and position behind a `lib:` key, or null. */
    fun position(key: String): Pair<EndgameLessonContent, EndgamePositionContent>? {
        val parts = key.split(":")
        if (parts.size != 3 || parts[0] != LIBRARY_PREFIX) return null
        val lesson = lesson(parts[1]) ?: return null
        val position = lesson.positions.firstOrNull { it.id == parts[2] } ?: return null
        return lesson to position
    }

    companion object {
        const val LIBRARY_PREFIX = "lib"
        const val GAME_PREFIX = "game"

        fun key(
            lesson: EndgameLessonContent,
            position: EndgamePositionContent,
        ) = "$LIBRARY_PREFIX:${lesson.id}:${position.id}"
    }
}
