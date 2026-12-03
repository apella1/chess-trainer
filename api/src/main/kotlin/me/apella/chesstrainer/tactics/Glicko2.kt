package me.apella.chesstrainer.tactics

import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.ln
import kotlin.math.sqrt

/** A Glicko-2 rating on the Glicko scale (rating, deviation) with its volatility. */
data class Glicko(
    val rating: Double,
    val rd: Double,
    val volatility: Double,
)

/** One game of a rating period: the opponent's rating and the score (1 win, 0 loss). */
data class GlickoResult(
    val opponent: Glicko,
    val score: Double,
)

/**
 * Glicko-2 (Glickman, "Example of the Glicko-2 system", 2013, http://www.glicko.net/glicko/glicko2.pdf).
 * Steps 2–8 of the paper; the volatility uses the Illinois algorithm of step 5.
 */
object Glicko2 {
    private const val SCALE = 173.7178
    private const val CENTER = 1500.0
    private const val EPSILON = 0.000001

    /**
     * The rating after one rating period. With no games, only the deviation grows (step 6).
     * [tau] constrains how fast volatility changes.
     */
    fun update(
        player: Glicko,
        results: List<GlickoResult>,
        tau: Double,
    ): Glicko {
        val mu = (player.rating - CENTER) / SCALE
        val phi = player.rd / SCALE
        val sigma = player.volatility
        if (results.isEmpty()) {
            return player.copy(rd = sqrt(phi * phi + sigma * sigma) * SCALE)
        }
        val games =
            results.map { r ->
                val muJ = (r.opponent.rating - CENTER) / SCALE
                val phiJ = r.opponent.rd / SCALE
                val g = g(phiJ)
                Triple(g, e(mu, muJ, g), r.score)
            }
        val v = 1.0 / games.sumOf { (g, e, _) -> g * g * e * (1 - e) }
        val deltaSum = games.sumOf { (g, e, s) -> g * (s - e) }
        val delta = v * deltaSum
        val newSigma = volatility(delta, phi, v, sigma, tau)
        val phiStar = sqrt(phi * phi + newSigma * newSigma)
        val newPhi = 1.0 / sqrt(1.0 / (phiStar * phiStar) + 1.0 / v)
        val newMu = mu + newPhi * newPhi * deltaSum
        return Glicko(newMu * SCALE + CENTER, newPhi * SCALE, newSigma)
    }

    /** Expected score of [player] against [opponent] (used for display and tests). */
    fun expected(
        player: Glicko,
        opponent: Glicko,
    ): Double {
        val gj = g(opponent.rd / SCALE)
        return e((player.rating - CENTER) / SCALE, (opponent.rating - CENTER) / SCALE, gj)
    }

    private fun g(phi: Double) = 1.0 / sqrt(1.0 + 3.0 * phi * phi / (Math.PI * Math.PI))

    private fun e(
        mu: Double,
        muJ: Double,
        g: Double,
    ) = 1.0 / (1.0 + exp(-g * (mu - muJ)))

    private fun volatility(
        delta: Double,
        phi: Double,
        v: Double,
        sigma: Double,
        tau: Double,
    ): Double {
        val a = ln(sigma * sigma)

        fun f(x: Double): Double {
            val ex = exp(x)
            val d = phi * phi + v + ex
            return ex * (delta * delta - d) / (2 * d * d) - (x - a) / (tau * tau)
        }
        var bigA = a
        var bigB: Double
        if (delta * delta > phi * phi + v) {
            bigB = ln(delta * delta - phi * phi - v)
        } else {
            var k = 1
            while (f(a - k * tau) < 0) k++
            bigB = a - k * tau
        }
        var fA = f(bigA)
        var fB = f(bigB)
        while (abs(bigB - bigA) > EPSILON) {
            val c = bigA + (bigA - bigB) * fA / (fB - fA)
            val fC = f(c)
            if (fC * fB <= 0) {
                bigA = bigB
                fA = fB
            } else {
                fA /= 2
            }
            bigB = c
            fB = fC
        }
        return exp(bigA / 2)
    }
}
