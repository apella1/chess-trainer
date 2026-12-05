package me.apella.chesstrainer.accounts

import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Query
import org.springframework.data.repository.query.Param
import org.springframework.stereotype.Repository
import java.util.UUID

@Repository
interface AccountRepository : JpaRepository<AccountEntity, UUID> {
    @Query("SELECT a FROM AccountEntity a WHERE lower(a.email) = lower(:email)")
    fun findByEmailIgnoreCase(
        @Param("email") email: String,
    ): AccountEntity?
}

/** A linked player as the API shows it. */
interface LinkedPlayerRow {
    val userId: UUID
    val username: String
    val displayName: String
    val relation: String
    val gameCount: Long
    val lichessUsername: String?
}

@Repository
interface AccountPlayerRepository : JpaRepository<AccountPlayerEntity, AccountPlayerId> {
    fun findByAccountIdAndUserId(
        accountId: UUID,
        userId: UUID,
    ): AccountPlayerEntity?

    fun findByAccountIdAndRelation(
        accountId: UUID,
        relation: String,
    ): AccountPlayerEntity?

    fun existsByUserIdAndRelation(
        userId: UUID,
        relation: String,
    ): Boolean

    /** The account's players, its own first, then followed players by name. */
    @Query(
        value = """
            SELECT u.id AS userId, u.chesscom_username AS username, u.display_name AS displayName,
                   ap.relation AS relation, u.lichess_username AS lichessUsername,
                   (SELECT count(*) FROM games g WHERE g.user_id = u.id) AS gameCount
            FROM account_players ap JOIN users u ON u.id = ap.user_id
            WHERE ap.account_id = :accountId AND ap.relation <> 'practice'  -- practice games have their own page (ADR 0039)
            ORDER BY ap.relation = 'self' DESC, u.chesscom_username
        """,
        nativeQuery = true,
    )
    fun findLinked(
        @Param("accountId") accountId: UUID,
    ): List<LinkedPlayerRow>
}
