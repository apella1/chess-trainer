"""
Phase 0 smoke tests for the worker.

Tests that do not require a real database or Stockfish.
"""



def test_settings_load_from_env(monkeypatch):
    """Settings load correctly from environment variables."""
    monkeypatch.setenv("DB_URL", "postgresql://user:pw@localhost:5432/test")
    monkeypatch.setenv("OLLAMA_MODEL", "llama3.1:8b")

    # Re-import to pick up the monkeypatched env
    import importlib

    import worker.config as config_module

    importlib.reload(config_module)
    s = config_module.Settings()

    assert s.db_url == "postgresql://user:pw@localhost:5432/test"
    assert s.ollama_model == "llama3.1:8b"
    assert s.analysis_depth == 14
    assert s.worker_poll_seconds == 5


def test_engine_service_defaults_match_compose():
    """ADR 0037: the engine service's defaults (also in docker-compose.yml and .env.example)."""
    import worker.config as config_module

    s = config_module.Settings()
    assert (s.engine_port, s.engine_pool_size, s.playout_depth, s.playout_movetime_ms) == (8090, 2, 20, 700)
    # ADR 0038: repertoire line checks.
    assert (s.check_depth, s.check_movetime_ms) == (16, 1000)
    assert (s.practice_movetime_ms, s.practice_depth, s.threat_depth, s.threat_movetime_ms) == (600, 12, 10, 300)
