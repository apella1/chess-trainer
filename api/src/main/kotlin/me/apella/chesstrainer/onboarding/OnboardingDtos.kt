package me.apella.chesstrainer.onboarding

import java.time.Instant
import java.util.UUID

/** Where a new player is on the way to their first review and puzzle (ADR 0021 §4). */
enum class OnboardingStage { SYNCING, ANALYZING, READY, NO_GAMES, NO_MISTAKES }

data class FirstPassDto(
    /** First-pass jobs finished (done or failed). */
    val done: Int,
    val total: Int,
    /** Seconds until the last one finishes; null when none is left. */
    val estimateSeconds: Int?,
)

/** The most instructive analyzed game: the one whose worst user mistake loses the most. */
data class InstructiveGameDto(
    val id: UUID,
    val opponent: String?,
    val playedAt: Instant?,
    /** Ply of the worst mistake, for /games/{id}?ply=. */
    val ply: Int,
    val hasPuzzle: Boolean,
)

data class OnboardingResponse(
    val onboarded: Boolean,
    val stage: OnboardingStage,
    /** The account's own chess.com username. */
    val username: String,
    val syncing: Boolean,
    val games: Int,
    val firstPass: FirstPassDto,
    val game: InstructiveGameDto?,
)
