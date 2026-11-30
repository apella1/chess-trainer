package me.apella.chesstrainer.reviews

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.GeneratedValue
import jakarta.persistence.GenerationType
import jakarta.persistence.Id
import jakarta.persistence.Table
import java.time.Instant
import java.util.UUID

/**
 * One account's request for one game's review (ADR 0020). Its status is not stored: it is derived
 * from the job and the review when read (ReviewRequestService).
 */
@Entity
@Table(name = "review_requests")
class ReviewRequestEntity(
    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    val id: UUID? = null,
    @Column(name = "account_id", nullable = false)
    val accountId: UUID,
    @Column(name = "game_id", nullable = false)
    val gameId: UUID,
    @Column(name = "job_id")
    val jobId: UUID? = null,
    @Column(nullable = false)
    val regenerate: Boolean = false,
    @Column(name = "created_at", nullable = false)
    val createdAt: Instant = Instant.now(),
    @Column(name = "seen_at")
    var seenAt: Instant? = null,
)
