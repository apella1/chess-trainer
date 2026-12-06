"""
AI model providers (ADR 0043): Ollama's own API, or any OpenAI-compatible server.

The configuration comes from `config.py` (`LLM_*`, falling back to `OLLAMA_URL` and
`OLLAMA_MODEL`). A server that is not on this machine or its private network is "remote", and
nothing is sent to it unless `LLM_ALLOW_REMOTE=true`. Validation of what comes back stays in
`llm.py` (AGENTS rule 5); this module only moves messages and JSON.
"""

import ipaddress
import json
import logging
import re
import time
from dataclasses import dataclass
from typing import Any
from urllib.parse import urlparse

import httpx

from worker.config import Settings, settings

log = logging.getLogger(__name__)

PROVIDERS = ("ollama", "openai")
TEMPERATURE = 0.3
CHAT_TIMEOUT_SECONDS = 120.0
HEALTH_TIMEOUT_SECONDS = 5.0
# A hosted server is checked this often, not on every heartbeat (ADR 0043 §3).
REMOTE_HEALTH_SECONDS = 300
# Hosts that are this machine, its containers, or its private network.
_LOCAL_NAMES = {"localhost", "host.docker.internal", "gateway.docker.internal"}
_LOCAL_SUFFIXES = (".local", ".internal", ".localhost", ".lan", ".home.arpa")


class ProviderConfigError(RuntimeError):
    """The LLM settings cannot work (an unknown provider, or no URL for an OpenAI server)."""


class RemoteBlockedError(RuntimeError):
    """The server is remote and LLM_ALLOW_REMOTE is not true: nothing was sent (ADR 0043 §3)."""


@dataclass(frozen=True)
class LlmConfig:
    provider: str
    base_url: str
    model: str
    coach_model: str
    api_key: str
    allow_remote: bool

    @property
    def host(self) -> str:
        return urlparse(self.base_url).hostname or ""

    @property
    def remote(self) -> bool:
        return is_remote(self.base_url)

    @property
    def blocked(self) -> bool:
        return self.remote and not self.allow_remote


def resolve(s: Settings = settings) -> LlmConfig:
    """The effective settings: LLM_* where set, else the Ollama ones (an old .env still works)."""
    provider = (s.llm_provider or "ollama").strip().lower()
    if provider not in PROVIDERS:
        raise ProviderConfigError(f"LLM_PROVIDER must be one of {', '.join(PROVIDERS)}, not '{provider}'")
    base_url = (s.llm_base_url or (s.ollama_url if provider == "ollama" else "")).strip().rstrip("/")
    if not base_url:
        raise ProviderConfigError("LLM_BASE_URL is required for an OpenAI-compatible server")
    model = (s.llm_model or s.ollama_model).strip()
    return LlmConfig(
        provider=provider,
        base_url=base_url,
        model=model,
        coach_model=(s.llm_coach_model or model).strip(),
        api_key=s.llm_api_key.strip(),
        allow_remote=s.llm_allow_remote,
    )


def is_remote(base_url: str) -> bool:
    """True unless the host is this machine, a container, or a private or link-local address."""
    host = (urlparse(base_url).hostname or "").lower()
    if not host or host in _LOCAL_NAMES or host.endswith(_LOCAL_SUFFIXES) or "." not in host and ":" not in host:
        return False
    try:
        ip = ipaddress.ip_address(host)
    except ValueError:
        return True  # a public DNS name
    return not (ip.is_loopback or ip.is_private or ip.is_link_local)


def _headers(config: LlmConfig) -> dict[str, str]:
    return {"Authorization": f"Bearer {config.api_key}"} if config.api_key else {}


def parse_json(content: str) -> dict[str, Any]:
    """The JSON object in a reply, also when the model wrapped it in a ``` fence or text."""
    text = content.strip()
    fenced = re.search(r"```(?:json)?\s*(.*?)```", text, re.DOTALL)
    if fenced:
        text = fenced.group(1).strip()
    try:
        value = json.loads(text)
    except json.JSONDecodeError:
        start, end = text.find("{"), text.rfind("}")
        if start < 0 or end <= start:
            raise
        value = json.loads(text[start : end + 1])
    if not isinstance(value, dict):
        raise ValueError("the model did not return a JSON object")
    return value


def chat(config: LlmConfig, model: str, messages: list[dict[str, str]], schema: dict[str, Any]) -> dict[str, Any]:
    """One non-streaming chat call constrained to `schema`; returns the parsed JSON object."""
    if config.blocked:
        raise RemoteBlockedError(
            f"{config.host} is not on this machine; set LLM_ALLOW_REMOTE=true to send facts there"
        )
    if config.provider == "ollama":
        return _ollama_chat(config, model, messages, schema)
    return _openai_chat(config, model, messages, schema)


def _ollama_chat(config: LlmConfig, model: str, messages: list[dict[str, str]], schema: dict[str, Any]) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "model": model,
        "messages": messages,
        "stream": False,
        "format": schema,
        "options": {"temperature": TEMPERATURE},
        "keep_alive": "10m",
    }
    if "qwen3" in model.lower():
        payload["think"] = False  # qwen3's thinking adds minutes and no accuracy here
    response = httpx.post(f"{config.base_url}/api/chat", json=payload, headers=_headers(config), timeout=CHAT_TIMEOUT_SECONDS)
    response.raise_for_status()
    return parse_json(response.json()["message"]["content"])


def _openai_chat(config: LlmConfig, model: str, messages: list[dict[str, str]], schema: dict[str, Any]) -> dict[str, Any]:
    url = f"{config.base_url}/chat/completions"
    payload: dict[str, Any] = {
        "model": model,
        "messages": messages,
        "temperature": TEMPERATURE,
        "stream": False,
        "response_format": {"type": "json_schema", "json_schema": {"name": "reply", "schema": schema, "strict": False}},
    }
    response = httpx.post(url, json=payload, headers=_headers(config), timeout=CHAT_TIMEOUT_SECONDS)
    if response.status_code == 400:
        # Some servers or models take no JSON schema: ask once more without it (ADR 0043 §1).
        log.info("%s rejected response_format (%s); retrying without it", config.host, response.text[:200])
        del payload["response_format"]
        response = httpx.post(url, json=payload, headers=_headers(config), timeout=CHAT_TIMEOUT_SECONDS)
    response.raise_for_status()
    choice = response.json()["choices"][0]["message"]
    return parse_json(choice.get("content") or "")


@dataclass(frozen=True)
class Health:
    reachable: bool
    model_ready: bool
    coach_model_ready: bool


def _model_listed(name: str, available: list[str]) -> bool:
    """Ollama names may carry a tag or not: "qwen3" matches "qwen3:latest"."""
    base = name.split(":")[0]
    return any(a == name or a == f"{name}:latest" or (":" not in name and a.split(":")[0] == base) for a in available)


def check_health(config: LlmConfig) -> Health:
    """Whether the server answers and has both models. Never raises; never called when blocked."""
    try:
        if config.provider == "ollama":
            if httpx.get(f"{config.base_url}/api/version", timeout=3.0).status_code != 200:
                return Health(False, False, False)
            tags = httpx.get(f"{config.base_url}/api/tags", timeout=HEALTH_TIMEOUT_SECONDS)
            available = [m.get("name", "") for m in tags.json().get("models", [])] if tags.status_code == 200 else []
            return Health(True, _model_listed(config.model, available), _model_listed(config.coach_model, available))
        response = httpx.get(f"{config.base_url}/models", headers=_headers(config), timeout=HEALTH_TIMEOUT_SECONDS)
        if response.status_code != 200:
            return Health(False, False, False)
        ids = [m.get("id", "") for m in response.json().get("data", [])]
        # A single-model server (llama.cpp) answers whatever model is asked for.
        lenient = len(ids) <= 1
        return Health(True, lenient or config.model in ids, lenient or config.coach_model in ids)
    except Exception as exc:  # the heartbeat must not die on a bad reply
        log.debug("LLM health check failed: %s", exc)
        return Health(False, False, False)


class HealthCache:
    """Checks a local server on every call and a remote one at most every REMOTE_HEALTH_SECONDS."""

    def __init__(self, clock=time.monotonic):
        self._clock = clock
        self._last: tuple[float, LlmConfig, Health] | None = None

    def get(self, config: LlmConfig) -> Health | None:
        """None when the server is remote and not allowed: it is not contacted at all."""
        if config.blocked:
            return None
        now = self._clock()
        if self._last and config.remote and self._last[1] == config and now - self._last[0] < REMOTE_HEALTH_SECONDS:
            return self._last[2]
        health = check_health(config)
        self._last = (now, config, health)
        return health


def heartbeat_details(config: LlmConfig, health: Health | None) -> dict[str, Any]:
    """The heartbeat's `llm*` fields, which the API turns into the Status page's AI row."""
    return {
        "llmProvider": config.provider,
        "llmModel": config.model,
        "llmCoachModel": config.coach_model,
        "llmHost": config.host,
        "llmRemote": config.remote,
        "llmBlocked": config.blocked,
        "llmReachable": bool(health and health.reachable),
        "llmModelReady": bool(health and health.model_ready and health.coach_model_ready),
    }
