package me.apella.chesstrainer.diagnosis

import me.apella.chesstrainer.accounts.PlayerAccess
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** Rating-cost diagnosis and weekly reports of the signed-in account's own player (ADR 0033). */
@RestController
class DiagnosisController(
    private val diagnosis: DiagnosisService,
    private val reports: WeeklyReportService,
    private val access: PlayerAccess,
) {
    @GetMapping("/api/diagnosis")
    fun diagnosis(): DiagnosisDto = diagnosis.diagnose(access.trainer())

    @GetMapping("/api/diagnosis/trends")
    fun trends(): TrendsDto = diagnosis.trends(access.trainer())

    @GetMapping("/api/reports/weekly")
    fun reports(): List<WeeklyReportSummaryDto> = reports.list(access.trainer())

    @GetMapping("/api/reports/weekly/{id}")
    fun report(
        @PathVariable id: UUID,
    ): WeeklyReportDto = reports.get(access.trainer(), id)

    @PostMapping("/api/reports/weekly")
    @ResponseStatus(HttpStatus.CREATED)
    fun createReport(): WeeklyReportDto = reports.createOnDemand(access.trainer())

    @PostMapping("/api/reports/weekly/{id}/seen")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun seen(
        @PathVariable id: UUID,
    ) = reports.markSeen(access.trainer(), id)
}
