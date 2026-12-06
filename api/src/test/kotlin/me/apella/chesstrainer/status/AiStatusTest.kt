package me.apella.chesstrainer.status

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

/** The Status page's AI row from the worker heartbeat (ADR 0043). Pure: no Spring, no database. */
class AiStatusTest {
    private fun worker(
        details: Map<String, Any>,
        status: String = "ok",
    ) = WorkerStatus(status = status, lastSeenSeconds = 2, details = details)

    private val local =
        mapOf(
            "llmProvider" to "ollama",
            "llmModel" to "qwen3:8b",
            "llmCoachModel" to "qwen3:8b",
            "llmHost" to "host.docker.internal",
            "llmRemote" to false,
            "llmBlocked" to false,
            "llmReachable" to true,
            "llmModelReady" to true,
        )

    @Test
    fun `a ready local model is ok and sends nothing out`() {
        val ai = deriveAiStatus(worker(local))
        assertThat(ai.status).isEqualTo("ok")
        assertThat(ai.provider).isEqualTo("ollama")
        assertThat(ai.model).isEqualTo("qwen3:8b")
        assertThat(ai.remote).isFalse()
        assertThat(ai.detail).isNull()
    }

    @Test
    fun `an allowed hosted model is ok and names where the facts go`() {
        val ai =
            deriveAiStatus(
                worker(local + mapOf("llmProvider" to "openai", "llmHost" to "openrouter.ai", "llmRemote" to true)),
            )
        assertThat(ai.status).isEqualTo("ok")
        assertThat(ai.detail).contains("openrouter.ai")
    }

    @Test
    fun `a remote server that is not allowed is blocked, whatever else is reported`() {
        val ai =
            deriveAiStatus(
                worker(local + mapOf("llmHost" to "api.openai.com", "llmRemote" to true, "llmBlocked" to true, "llmReachable" to false)),
            )
        assertThat(ai.status).isEqualTo("blocked")
        assertThat(ai.detail).contains("LLM_ALLOW_REMOTE=true")
    }

    @Test
    fun `down, not ready, misconfigured and unknown`() {
        assertThat(deriveAiStatus(worker(local + ("llmReachable" to false))).status).isEqualTo("down")
        assertThat(deriveAiStatus(worker(local + ("llmModelReady" to false))).status).isEqualTo("model_not_ready")
        val wrong = deriveAiStatus(worker(mapOf("llmError" to "LLM_BASE_URL is required")))
        assertThat(wrong.status).isEqualTo("down")
        assertThat(wrong.detail).contains("LLM_BASE_URL")
        assertThat(deriveAiStatus(worker(emptyMap())).status).isEqualTo("unknown")
        assertThat(deriveAiStatus(worker(local, status = "down")).status).isEqualTo("unknown")
    }
}
