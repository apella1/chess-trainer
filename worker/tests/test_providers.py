"""
AI model providers (ADR 0043): configuration, remote blocking, both protocols, health. httpx is
replaced by fakes: no network (AGENTS rule 6).
"""

import json

import pytest

from worker import providers
from worker.config import Settings


def cfg(**kw) -> providers.LlmConfig:
    return providers.resolve(Settings(**kw))


class FakeResponse:
    def __init__(self, status=200, body=None, text=""):
        self.status_code = status
        self._body = body or {}
        self.text = text or json.dumps(self._body)

    def json(self):
        return self._body

    def raise_for_status(self):
        if self.status_code >= 400:
            raise RuntimeError(f"HTTP {self.status_code}")


# --- configuration ---------------------------------------------------------------------------

def test_an_old_env_with_only_ollama_settings_behaves_as_before():
    c = cfg(ollama_url="http://host.docker.internal:11434/", ollama_model="llama3.1:8b")
    assert (c.provider, c.base_url, c.model, c.coach_model) == ("ollama", "http://host.docker.internal:11434", "llama3.1:8b", "llama3.1:8b")
    assert not c.remote and not c.blocked


def test_llm_settings_override_and_the_coach_can_use_another_model():
    c = cfg(llm_provider="OpenAI", llm_base_url="http://host.docker.internal:1234/v1", llm_model="qwen3-14b", llm_coach_model="gemma-3-12b")
    assert (c.provider, c.model, c.coach_model) == ("openai", "qwen3-14b", "gemma-3-12b")


def test_bad_settings_are_reported():
    with pytest.raises(providers.ProviderConfigError, match="LLM_PROVIDER"):
        cfg(llm_provider="claude")
    with pytest.raises(providers.ProviderConfigError, match="LLM_BASE_URL"):
        cfg(llm_provider="openai")


def test_defaults_match_compose_and_env_example():
    s = Settings()
    assert (s.llm_provider, s.llm_base_url, s.llm_model, s.llm_coach_model, s.llm_api_key, s.llm_allow_remote) == ("ollama", "", "", "", "", False)


@pytest.mark.parametrize("url,remote", [
    ("http://localhost:11434", False),
    ("http://127.0.0.1:1234/v1", False),
    ("http://host.docker.internal:1234/v1", False),
    ("http://192.168.1.20:8000/v1", False),
    ("http://10.0.0.5:11434", False),
    ("http://[::1]:8080/v1", False),
    ("http://ollama:11434", False),  # a Compose service
    ("http://gpu-box.local:8000/v1", False),
    ("https://openrouter.ai/api/v1", True),
    ("https://api.openai.com/v1", True),
    ("http://8.8.8.8/v1", True),
])
def test_remote_detection(url, remote):
    assert providers.is_remote(url) is remote


# --- remote blocking -------------------------------------------------------------------------

def test_a_remote_server_gets_nothing_unless_allowed(monkeypatch):
    sent = []
    monkeypatch.setattr(providers.httpx, "post", lambda *a, **k: sent.append(a) or FakeResponse())
    c = cfg(llm_provider="openai", llm_base_url="https://openrouter.ai/api/v1", llm_model="x/y")
    assert c.blocked
    with pytest.raises(providers.RemoteBlockedError, match="LLM_ALLOW_REMOTE"):
        providers.chat(c, c.model, [], {})
    assert sent == []
    assert providers.HealthCache().get(c) is None


# --- protocols -------------------------------------------------------------------------------

def test_ollama_request(monkeypatch):
    seen = {}

    def post(url, json=None, headers=None, timeout=None):
        seen.update(url=url, payload=json, headers=headers)
        return FakeResponse(body={"message": {"content": '{"answer": "ok"}'}})

    monkeypatch.setattr(providers.httpx, "post", post)
    c = cfg(ollama_url="http://localhost:11434", ollama_model="qwen3:8b")
    assert providers.chat(c, c.model, [{"role": "user", "content": "q"}], {"type": "object"}) == {"answer": "ok"}
    assert seen["url"] == "http://localhost:11434/api/chat"
    assert seen["payload"]["format"] == {"type": "object"}
    assert seen["payload"]["think"] is False  # qwen3
    assert seen["payload"]["options"]["temperature"] == providers.TEMPERATURE
    assert seen["headers"] == {}


def test_openai_request_with_key_and_schema(monkeypatch):
    seen = {}

    def post(url, json=None, headers=None, timeout=None):
        seen.update(url=url, payload=json, headers=headers)
        return FakeResponse(body={"choices": [{"message": {"content": '{"answer": "ok"}'}}]})

    monkeypatch.setattr(providers.httpx, "post", post)
    c = cfg(llm_provider="openai", llm_base_url="https://api.openai.com/v1", llm_model="gpt-x", llm_api_key="sk-test", llm_allow_remote=True)
    assert providers.chat(c, "gpt-x", [{"role": "user", "content": "q"}], {"type": "object"}) == {"answer": "ok"}
    assert seen["url"] == "https://api.openai.com/v1/chat/completions"
    assert seen["headers"] == {"Authorization": "Bearer sk-test"}
    rf = seen["payload"]["response_format"]
    assert rf["type"] == "json_schema" and rf["json_schema"]["schema"] == {"type": "object"}
    assert "think" not in seen["payload"]


def test_openai_retries_once_without_a_schema_the_server_rejects(monkeypatch):
    payloads = []

    def post(url, json=None, headers=None, timeout=None):
        payloads.append(dict(json))
        if "response_format" in json:
            return FakeResponse(400, text="response_format not supported")
        return FakeResponse(body={"choices": [{"message": {"content": 'Sure:\n```json\n{"answer": "ok"}\n```'}}]})

    monkeypatch.setattr(providers.httpx, "post", post)
    c = cfg(llm_provider="openai", llm_base_url="http://localhost:8080/v1", llm_model="m")
    assert providers.chat(c, "m", [], {"type": "object"}) == {"answer": "ok"}
    assert len(payloads) == 2 and "response_format" not in payloads[1]


@pytest.mark.parametrize("content", ['{"a": 1}', '```json\n{"a": 1}\n```', 'Here it is: {"a": 1} hope that helps'])
def test_parse_json_tolerates_fences_and_chatter(content):
    assert providers.parse_json(content) == {"a": 1}


def test_parse_json_rejects_non_objects():
    with pytest.raises(ValueError):
        providers.parse_json("[1, 2]")


# --- health ----------------------------------------------------------------------------------

def test_ollama_health_checks_both_models(monkeypatch):
    def get(url, timeout=None, headers=None):
        if url.endswith("/api/version"):
            return FakeResponse(body={"version": "0.9"})
        return FakeResponse(body={"models": [{"name": "qwen3:8b"}, {"name": "gemma3:latest"}]})

    monkeypatch.setattr(providers.httpx, "get", get)
    h = providers.check_health(cfg(ollama_url="http://localhost:11434", ollama_model="qwen3:8b", llm_coach_model="gemma3"))
    assert h == providers.Health(True, True, True)
    h = providers.check_health(cfg(ollama_url="http://localhost:11434", ollama_model="llama3.1:8b"))
    assert h == providers.Health(True, False, False)


def test_openai_health_lists_models(monkeypatch):
    monkeypatch.setattr(providers.httpx, "get", lambda url, headers=None, timeout=None: FakeResponse(body={"data": [{"id": "a"}, {"id": "b"}]}))
    c = cfg(llm_provider="openai", llm_base_url="http://localhost:1234/v1", llm_model="a", llm_coach_model="c")
    assert providers.check_health(c) == providers.Health(True, True, False)


def test_health_never_raises(monkeypatch):
    def boom(*a, **k):
        raise ConnectionError("refused")

    monkeypatch.setattr(providers.httpx, "get", boom)
    assert providers.check_health(cfg()) == providers.Health(False, False, False)


def test_a_remote_server_is_checked_every_few_minutes_not_every_heartbeat(monkeypatch):
    calls = []
    monkeypatch.setattr(providers, "check_health", lambda c: calls.append(1) or providers.Health(True, True, True))
    now = [0.0]
    cache = providers.HealthCache(clock=lambda: now[0])
    remote = cfg(llm_provider="openai", llm_base_url="https://openrouter.ai/api/v1", llm_model="m", llm_allow_remote=True)
    local = cfg()
    cache.get(remote)
    now[0] = providers.REMOTE_HEALTH_SECONDS - 1
    cache.get(remote)
    assert len(calls) == 1
    now[0] = providers.REMOTE_HEALTH_SECONDS + 1
    cache.get(remote)
    cache.get(local)
    cache.get(local)
    assert len(calls) == 4


def test_heartbeat_details():
    c = cfg(llm_provider="openai", llm_base_url="https://openrouter.ai/api/v1", llm_model="m")
    d = providers.heartbeat_details(c, None)
    assert d == {
        "llmProvider": "openai", "llmModel": "m", "llmCoachModel": "m", "llmHost": "openrouter.ai",
        "llmRemote": True, "llmBlocked": True, "llmReachable": False, "llmModelReady": False,
    }
