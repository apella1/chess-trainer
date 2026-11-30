package me.apella.chesstrainer.practice

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import java.time.LocalDate

class PracticeStreakTest {
    private val today = LocalDate.of(2026, 11, 30)

    @Test
    fun `no practice is a zero streak`() {
        assertEquals(0, practiceStreak(emptyList(), today))
    }

    @Test
    fun `consecutive days ending today are counted`() {
        val days = listOf(today, today.minusDays(1), today.minusDays(2), today.minusDays(4))
        assertEquals(3, practiceStreak(days, today))
    }

    @Test
    fun `a streak ending yesterday still counts before today's session`() {
        val days = listOf(today.minusDays(1), today.minusDays(2))
        assertEquals(2, practiceStreak(days, today))
    }

    @Test
    fun `a gap of a full day breaks the streak`() {
        assertEquals(0, practiceStreak(listOf(today.minusDays(2)), today))
    }
}
