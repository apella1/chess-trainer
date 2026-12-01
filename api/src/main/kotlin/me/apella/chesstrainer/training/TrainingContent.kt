package me.apella.chesstrainer.training

import com.fasterxml.jackson.annotation.JsonIgnoreProperties
import me.apella.chesstrainer.common.PgnHeaders
import org.springframework.core.io.support.PathMatchingResourcePatternResolver
import org.springframework.stereotype.Component
import tools.jackson.module.kotlin.jacksonObjectMapper
import tools.jackson.module.kotlin.readValue

@JsonIgnoreProperties(ignoreUnknown = true)
data class CourseContent(
    val id: String,
    val title: String,
    val level: String,
    val summary: String,
    val license: String,
    val linesSource: String,
    val steps: List<StepContent>,
    /** ECO codes or ranges (`C60-C99`) of the opening, for recommending the course (ADR 0026). */
    val eco: List<String> = emptyList(),
)

@JsonIgnoreProperties(ignoreUnknown = true)
data class StepContent(
    val id: String,
    val kind: String,
    val title: String,
    val paragraphs: List<String>,
    val lines: List<LineContent>,
    val practice: List<PracticeContent>,
)

@JsonIgnoreProperties(ignoreUnknown = true)
data class LineContent(
    val id: String,
    val name: String,
    val moves: String,
)

/** A practice position: play the next move of a line. FEN and answer are compiled by scripts/compile_courses.sh. */
@JsonIgnoreProperties(ignoreUnknown = true)
data class PracticeContent(
    val id: String,
    val line: String,
    val after: Int,
    val prompt: String,
    val fen: String,
    val sideToMove: String,
    val solutionUci: List<String>,
    val solutionSan: String,
)

@JsonIgnoreProperties(ignoreUnknown = true)
data class ThemeCatalogue(
    val license: String,
    val levels: List<LevelContent>,
    val themes: List<ThemeContent>,
)

@JsonIgnoreProperties(ignoreUnknown = true)
data class LevelContent(
    val id: String,
    val title: String,
    val minRating: Int,
    val maxRating: Int,
)

@JsonIgnoreProperties(ignoreUnknown = true)
data class ThemeContent(
    val id: String,
    val title: String,
    val level: String,
    val lichessTag: String,
    val mistakeTypes: List<String>,
    val description: String,
)

@JsonIgnoreProperties(ignoreUnknown = true)
data class LichessSubset(
    val source: String,
    val license: String,
    val fileDate: String,
    val sha256: String,
    val puzzles: List<LichessPuzzleContent>,
)

@JsonIgnoreProperties(ignoreUnknown = true)
data class LichessPuzzleContent(
    val id: String,
    val theme: String,
    val fen: String,
    val solution: List<String>,
    val rating: Int,
    val url: String,
)

/** One master game from master_games.pgn, with its headers. */
data class MasterGameContent(
    val pgn: String,
    val headers: Map<String, String>,
) {
    /** Stable key of the game: its source article. */
    val externalId: String get() = headers.getValue("Source")
}

/**
 * The training content bundled in `resources/content` (ADR 0024), read once at startup. Course
 * and theme text is served from here; the playable parts are imported into the database by
 * [TrainingContentImporter].
 */
@Component
class TrainingContent {
    private val mapper = jacksonObjectMapper()
    private val resolver = PathMatchingResourcePatternResolver()

    val courses: List<CourseContent> =
        resolver
            .getResources("classpath:content/courses/*.json")
            .sortedBy { it.filename }
            .map { r -> r.inputStream.use { mapper.readValue<CourseContent>(it) } }

    val themes: ThemeCatalogue = read("content/themes.json")

    val lichess: LichessSubset = read("content/lichess_puzzles.json")

    val masterGames: List<MasterGameContent> =
        PgnHeaders
            .splitGames(text("content/master_games.pgn"))
            .map { MasterGameContent(it, PgnHeaders.parse(it)) }

    fun course(id: String): CourseContent? = courses.firstOrNull { it.id == id }

    fun theme(id: String): ThemeContent? = themes.themes.firstOrNull { it.id == id }

    private inline fun <reified T> read(path: String): T =
        resolver.getResource("classpath:$path").inputStream.use {
            mapper.readValue<T>(it)
        }

    private fun text(path: String): String = resolver.getResource("classpath:$path").inputStream.use { it.readBytes().decodeToString() }

    companion object {
        /** External id of a course practice position (puzzles.external_id). */
        fun practiceId(
            course: CourseContent,
            step: StepContent,
            practice: PracticeContent,
        ) = "course:${course.id}:${step.id}:${practice.id}"

        fun lichessId(puzzle: LichessPuzzleContent) = "lichess:${puzzle.id}"
    }
}
