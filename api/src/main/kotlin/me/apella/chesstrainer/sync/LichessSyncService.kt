package me.apella.chesstrainer.sync

import me.apella.chesstrainer.games.GameEntity
import me.apella.chesstrainer.games.GameRepository
import me.apella.chesstrainer.jobs.JobService
import me.apella.chesstrainer.users.UserEntity
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Service
import java.sql.Timestamp
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock

const val LICHESS_SOURCE = "lichess"

/**
 * Imports a player's Lichess games (ADR 0028): incrementally from the newest stored one, oldest
 * first, one Lichess request at a time across the API, a minute's wait and one retry on 429.
 */
@Service
class LichessSyncService(
    private val client: LichessClient,
    private val gameRepository: GameRepository,
    private val jobService: JobService,
    private val jdbc: JdbcTemplate,
    @param:Value("\${onboarding.first-pass-games:10}") private val firstPassGames: Int,
    @param:Value("\${lichess.rate-limit-wait-ms:60000}") private val rateLimitWaitMs: Long,
) {
    private val log = LoggerFactory.getLogger(LichessSyncService::class.java)

    /** Imports new games into [progress]; a failure is recorded there and never thrown. */
    fun sync(
        user: UserEntity,
        progress: SyncProgress,
    ) {
        val username = user.lichessUsername ?: return
        LOCK.withLock {
            try {
                val newest =
                    jdbc.queryForObject(
                        "SELECT max(played_at) FROM games WHERE user_id = ? AND source = ?",
                        Timestamp::class.java,
                        user.id,
                        LICHESS_SOURCE,
                    )
                val since = newest?.toInstant()?.toEpochMilli()?.plus(1)
                val imported = mutableListOf<GameEntity>()
                try {
                    run(username, since, user, progress, imported)
                } catch (e: LichessRateLimitedException) {
                    log.info("Lichess rate limit for {}; waiting {} ms, then retrying once", username, rateLimitWaitMs)
                    Thread.sleep(rateLimitWaitMs)
                    val resumeFrom =
                        imported
                            .mapNotNull { it.playedAt }
                            .maxOrNull()
                            ?.toEpochMilli()
                            ?.plus(1) ?: since
                    run(username, resumeFrom, user, progress, imported)
                }
                // A first Lichess sync gives its newest games the fast first pass (ADR 0021).
                if (since == null) {
                    imported.sortedByDescending { it.playedAt }.take(firstPassGames).forEach {
                        jobService.enqueueFirstPass(user.id!!, it.id!!)
                    }
                }
                log.info("Lichess sync for {}: {} new games", username, progress.lichessNewGames)
            } catch (e: Exception) {
                log.warn("Lichess sync failed for {}: {}", username, e.message)
                progress.lichessError =
                    when (e) {
                        is LichessRateLimitedException -> "Lichess is limiting requests; try again in a few minutes."
                        is LichessUserNotFoundException -> "Lichess has no user named $username."
                        else -> "Lichess could not be reached: ${e.message}"
                    }
            }
        }
    }

    private fun run(
        username: String,
        since: Long?,
        user: UserEntity,
        progress: SyncProgress,
        imported: MutableList<GameEntity>,
    ) {
        client.streamGames(username, since) { pgn ->
            progress.gamesFound++
            val saved = importGame(user, username, pgn) ?: return@streamGames
            imported += saved
            progress.newGames++
            progress.lichessNewGames++
            jobService.enqueueAnalysis(user.id!!, saved.id!!)
        }
    }

    /** Idempotent on (user, 'lichess', GameId). */
    fun importGame(
        user: UserEntity,
        username: String,
        pgn: String,
    ): GameEntity? {
        val game = LichessPgn.map(pgn, username) ?: return null
        if (gameRepository.existsByUserIdAndSourceAndExternalId(user.id!!, LICHESS_SOURCE, game.externalId)) return null
        return gameRepository.save(
            GameEntity(
                userId = user.id!!,
                source = LICHESS_SOURCE,
                externalId = game.externalId,
                url = game.url,
                pgn = game.pgn,
                playedAt = game.playedAt,
                timeClass = game.timeClass,
                timeControl = game.timeControl,
                userColor = game.userColor,
                result = game.result,
                termination = game.termination,
                userRating = game.userRating,
                oppRating = game.oppRating,
                oppUsername = game.oppUsername,
                eco = game.eco,
                openingName = game.openingName,
            ),
        )
    }

    companion object {
        /** "Only make one request at a time" (Lichess API), across every sync in this API. */
        private val LOCK = ReentrantLock(true)
    }
}
