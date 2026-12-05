package me.apella.chesstrainer.plan

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class PlanRulesTest {
    @Test
    fun `the costliest area gets the most time, in blocks that fill the day exactly`() {
        val plan =
            PlanRules.allocate(
                30,
                0,
                listOf(AreaWeight(AREA_TACTICS, 0.3), AreaWeight(AREA_OPENINGS, 0.1), AreaWeight(AREA_ENDGAME, 0.05)),
            )
        assertEquals(listOf(Allocation(AREA_TACTICS, 20), Allocation(AREA_OPENINGS, 5), Allocation(AREA_ENDGAME, 5)), plan)
        for (minutes in DAILY_MINUTES_CHOICES) {
            for (due in listOf(0, 1, 7, 50)) {
                val split = PlanRules.allocate(minutes, due, listOf(AreaWeight(AREA_TACTICS, 0.2), AreaWeight(AREA_CLOCK, 0.07)))
                assertEquals(minutes, split.sumOf { it.minutes }, "$minutes $due")
                assertTrue(split.all { it.minutes % BLOCK_MINUTES == 0 && it.minutes > 0 })
            }
        }
    }

    @Test
    fun `due reviews come first, at least a block and at most 40 percent`() {
        assertEquals(0, PlanRules.reviewMinutes(0, 30))
        assertEquals(5, PlanRules.reviewMinutes(2, 30))
        assertEquals(10, PlanRules.reviewMinutes(12, 30))
        assertEquals(5, PlanRules.reviewMinutes(12, 15))
        assertEquals(20, PlanRules.reviewMinutes(80, 60))
        assertEquals(AREA_REVIEWS, PlanRules.allocate(30, 12, listOf(AreaWeight(AREA_TACTICS, 1.0))).first().area)
    }

    @Test
    fun `an area too small for a block is dropped, and tactics take a day with no costs`() {
        val plan = PlanRules.allocate(15, 0, listOf(AreaWeight(AREA_TACTICS, 1.0), AreaWeight(AREA_CLOCK, 0.01)))
        assertEquals(listOf(Allocation(AREA_TACTICS, 15)), plan)
        assertEquals(listOf(Allocation(AREA_TACTICS, 30)), PlanRules.allocate(30, 0, listOf(AreaWeight(AREA_OPENINGS, 0.0))))
    }

    @Test
    fun `openings weigh half below 1600`() {
        assertEquals(OPENING_WEIGHT_EARLY, PlanRules.openingWeight(null))
        assertEquals(OPENING_WEIGHT_EARLY, PlanRules.openingWeight(1599))
        assertEquals(1.0, PlanRules.openingWeight(1600))
    }

    @Test
    fun `a type closes low, reopens high, and holds in between`() {
        assertEquals("close", PlanRules.closureChange(false, CLOSE_RATE_PER_100, true))
        assertNull(PlanRules.closureChange(false, 0.0, false))
        assertNull(PlanRules.closureChange(false, 0.45, true))
        assertNull(PlanRules.closureChange(true, 0.45, true))
        assertEquals("reopen", PlanRules.closureChange(true, REOPEN_RATE_PER_100, true))
    }

    @Test
    fun `the forecast needs its minimum sample and states an interval`() {
        val few = (0 until 10).map { -it * 3.0 to 1200 }.reversed()
        assertEquals("not_enough_games", PlanRules.forecast(few, 1400, 90).status)

        // +1 point a day over 60 days, with alternating noise.
        val rising = (0..60).map { d -> (d - 60).toDouble() to 1340 + d + if (d % 2 == 0) 15 else -15 }
        val onPace = PlanRules.forecast(rising, 1400, 90)
        assertEquals("on_pace", onPace.status)
        assertEquals(30.0, onPace.trendPer30Days!!, 1.0)
        assertTrue(onPace.trendLow!! < onPace.trendPer30Days!! && onPace.trendPer30Days!! < onPace.trendHigh!!)
        assertTrue(onPace.projectedLow!! < onPace.projected!! && onPace.projected!! < onPace.projectedHigh!!)
        assertEquals(1490.0, onPace.projected!!.toDouble(), 5.0)
        assertEquals("behind", PlanRules.forecast(rising, 2000, 90).status)
        assertEquals("uncertain", PlanRules.forecast(rising, 1490, 90).status)
        // The latest rating is 1415: (1600 - 1415) * 30 / 90.
        assertEquals(61.7, PlanRules.forecast(rising, 1600, 90).neededPer30Days!!)
    }

    @Test
    fun `milestones read their constants and the stage is the next one up`() {
        assertEquals(1200, PlanRules.stage(null).rating)
        assertEquals(1400, PlanRules.stage(1250).rating)
        assertEquals(1600, PlanRules.stage(1400).rating)
        assertEquals(2000, PlanRules.stage(2300).rating)
        assertEquals(listOf(1200, 1400, 1600, 1800, 2000), MILESTONES.map { it.rating })
        assertTrue(MILESTONES.zipWithNext().all { (a, b) -> b.tacticsRating > a.tacticsRating && b.blundersPer100 < a.blundersPer100 })
    }

    @Test
    fun `bars fill towards the target either way`() {
        assertEquals(0.5, PlanRules.progress(700.0, 1400.0, true))
        assertEquals(1.0, PlanRules.progress(1.0, 2.0, false))
        assertEquals(0.5, PlanRules.progress(4.0, 2.0, false))
    }

    @Test
    fun `a practice game takes its minutes on long days only, and the rest still fits`() {
        val weights = listOf(AreaWeight(AREA_TACTICS, 0.2), AreaWeight(AREA_ENDGAME, 0.1))
        val long = PlanRules.allocate(60, 0, weights, gamesToReview = 1, practiceGame = true)
        assertTrue(Allocation(AREA_PRACTICE, PRACTICE_GAME_MINUTES) in long, "$long")
        assertEquals(60, long.sumOf { it.minutes })
        assertTrue(PlanRules.allocate(30, 0, weights, practiceGame = true).none { it.area == AREA_PRACTICE })
        assertTrue(PlanRules.allocate(60, 0, weights, practiceGame = false).none { it.area == AREA_PRACTICE })
        assertEquals(PRACTICE_GAME_MIN_DAY, DAILY_MINUTES_CHOICES.max())
    }
}
