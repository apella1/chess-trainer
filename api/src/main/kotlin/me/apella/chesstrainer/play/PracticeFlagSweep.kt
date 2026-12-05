package me.apella.chesstrainer.play

import org.slf4j.LoggerFactory
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Configuration
import org.springframework.scheduling.annotation.EnableScheduling
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component
import java.util.concurrent.TimeUnit

/** Scheduling for the flag sweep; tests switch it off and call the sweep themselves. */
@Configuration
@EnableScheduling
@ConditionalOnProperty("chess-trainer.practice.flag-sweep", havingValue = "true", matchIfMissing = true)
class PracticeSchedulingConfig

/** Ends practice games whose player clock ran out while nobody was looking (ADR 0040 §2). */
@Component
@ConditionalOnProperty("chess-trainer.practice.flag-sweep", havingValue = "true", matchIfMissing = true)
class PracticeFlagSweep(
    private val play: PlayService,
) {
    private val log = LoggerFactory.getLogger(javaClass)

    @Scheduled(fixedDelay = PRACTICE_FLAG_SWEEP_SECONDS, initialDelay = PRACTICE_FLAG_SWEEP_SECONDS, timeUnit = TimeUnit.SECONDS)
    fun sweep() {
        try {
            val ended = play.sweepFlags()
            if (ended > 0) log.info("Ended {} practice game(s) on time", ended)
        } catch (e: Exception) {
            // The next sweep tries again; a failure must not stop the scheduler.
            log.warn("Practice flag sweep failed: {}", e.message)
        }
    }
}
