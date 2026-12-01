package me.apella.chesstrainer.export

import me.apella.chesstrainer.accounts.PlayerAccess
import org.springframework.http.ContentDisposition
import org.springframework.http.HttpHeaders
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody
import java.time.LocalDate
import java.time.ZoneOffset

/** GET /api/export: the signed-in account's data as a zip (ADR 0027). */
@RestController
@RequestMapping("/api/export")
class ExportController(
    private val export: ExportService,
    private val access: PlayerAccess,
) {
    @GetMapping
    fun export(): ResponseEntity<StreamingResponseBody> {
        val trainer = access.trainer()
        val name = "chess-trainer-export-${export.username(trainer)}-${LocalDate.now(ZoneOffset.UTC)}.zip"
        return ResponseEntity
            .ok()
            .contentType(MediaType.parseMediaType("application/zip"))
            .header(
                HttpHeaders.CONTENT_DISPOSITION,
                ContentDisposition
                    .attachment()
                    .filename(name)
                    .build()
                    .toString(),
            ).body(StreamingResponseBody { out -> export.write(trainer, out) })
    }
}
