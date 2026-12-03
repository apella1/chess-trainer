package me.apella.chesstrainer.plan

import me.apella.chesstrainer.accounts.PlayerAccess
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** The signed-in account's daily plan and goal (ADR 0035). */
@RestController
class PlanController(
    private val plans: PlanService,
    private val goals: GoalService,
    private val access: PlayerAccess,
) {
    @GetMapping("/api/plan")
    fun plan(): PlanDto = plans.plan(access.trainer())

    @PutMapping("/api/plan/settings")
    fun settings(
        @RequestBody request: PlanSettingsRequest,
    ): PlanDto = plans.setMinutes(access.trainer(), request.dailyMinutes)

    @PostMapping("/api/plan/closures/{id}/seen")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun closureSeen(
        @PathVariable id: UUID,
    ) = plans.markClosureSeen(access.trainer(), id)

    @GetMapping("/api/goal")
    fun goal(): GoalDto = goals.goal(access.trainer())

    @PutMapping("/api/goal")
    fun setGoal(
        @RequestBody request: GoalRequest,
    ): GoalDto = goals.setGoal(access.trainer(), request)

    @DeleteMapping("/api/goal")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun clearGoal() = goals.clear(access.trainer())
}
