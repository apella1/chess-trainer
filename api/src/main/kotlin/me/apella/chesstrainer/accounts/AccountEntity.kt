package me.apella.chesstrainer.accounts

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.GeneratedValue
import jakarta.persistence.GenerationType
import jakarta.persistence.Id
import jakarta.persistence.IdClass
import jakarta.persistence.Table
import java.io.Serializable
import java.time.Instant
import java.util.UUID

/** A person who signs in (ADR 0017). Chess.com players are `users`, linked by [AccountPlayerEntity]. */
@Entity
@Table(name = "accounts")
class AccountEntity(
    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    val id: UUID? = null,
    @Column(nullable = false)
    val email: String,
    @Column(name = "password_hash", nullable = false)
    var passwordHash: String,
    @Column(name = "display_name", nullable = false)
    var displayName: String,
    @Column(name = "created_at", nullable = false)
    val createdAt: Instant = Instant.now(),
    @Column(name = "password_changed_at", nullable = false)
    var passwordChangedAt: Instant = Instant.now(),
    /** Set when the first-login wizard is finished or skipped (ADR 0021). */
    @Column(name = "onboarded_at")
    var onboardedAt: Instant? = null,
) {
    // Never print the hash.
    override fun toString() = "AccountEntity(id=$id)"
}

data class AccountPlayerId(
    val accountId: UUID = UUID(0, 0),
    val userId: UUID = UUID(0, 0),
) : Serializable

/**
 * relation is [RELATION_SELF] (the account's own chess.com player), [RELATION_FOLLOWING], or
 * `practice` (the account's practice player, ADR 0039).
 */
@Entity
@Table(name = "account_players")
@IdClass(AccountPlayerId::class)
class AccountPlayerEntity(
    @Id
    @Column(name = "account_id")
    val accountId: UUID,
    @Id
    @Column(name = "user_id")
    val userId: UUID,
    @Column(nullable = false)
    val relation: String,
    @Column(name = "created_at", nullable = false)
    val createdAt: Instant = Instant.now(),
)

const val RELATION_SELF = "self"
const val RELATION_FOLLOWING = "following"
