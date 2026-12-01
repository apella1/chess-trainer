package me.apella.chesstrainer.common

import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test

/**
 * ADR 0029: the GPL-3.0 app must not bundle AspectJ weaver (EPL-2.0 without a Secondary License,
 * with Apache-1.1 parts). It is excluded in build.gradle.kts; this fails if it comes back.
 */
class LicenseCompatibilityTest {
    @Test
    fun `aspectj weaver is not on the classpath`() {
        assertThrows(ClassNotFoundException::class.java) { Class.forName("org.aspectj.weaver.Advice") }
        assertThrows(ClassNotFoundException::class.java) { Class.forName("org.aspectj.lang.annotation.Aspect") }
    }
}
