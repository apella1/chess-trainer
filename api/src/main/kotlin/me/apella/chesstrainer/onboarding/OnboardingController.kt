package me.apella.chesstrainer.onboarding

import me.apella.chesstrainer.accounts.PlayerAccess
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

/** The first-login wizard's progress and completion (ADR 0021). */
@RestController
@RequestMapping("/api/onboarding")
class OnboardingController(
    private val onboarding: OnboardingService,
    private val access: PlayerAccess,
) {
    /** GET /api/onboarding — stage, first-pass progress, and the most instructive game. */
    @GetMapping
    fun progress(): OnboardingResponse {
        val trainer = access.trainer()
        return onboarding.progress(trainer.accountId, trainer.selfUserId)
    }

    /** POST /api/onboarding/complete — the wizard was finished or skipped. 204, idempotent. */
    @PostMapping("/complete")
    fun complete(): ResponseEntity<Void> {
        onboarding.complete(access.accountId())
        return ResponseEntity.noContent().build()
    }
}
