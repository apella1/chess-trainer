package me.apella.chesstrainer.reviews

import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.stereotype.Repository
import java.util.UUID

@Repository
interface ReviewRequestRepository : JpaRepository<ReviewRequestEntity, UUID> {
    /** The account's open (unseen) request for a game; at most one exists (V17 unique index). */
    fun findByAccountIdAndGameIdAndSeenAtIsNull(
        accountId: UUID,
        gameId: UUID,
    ): ReviewRequestEntity?

    fun findByIdAndAccountId(
        id: UUID,
        accountId: UUID,
    ): ReviewRequestEntity?
}
