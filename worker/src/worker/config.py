"""
Worker configuration loaded from environment variables.

All runtime configuration lives here. No other module hardcodes values.
The pydantic BaseSettings class reads from environment variables and .env files.
"""

from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    # Database
    db_url: str = ""

    # Stockfish
    stockfish_path: str = "/usr/games/stockfish"

    # Engine analysis
    analysis_depth: int = 14
    analysis_multipv: int = 3
    # Depth of a new player's first-pass analysis of their most recent games (ADR 0021).
    first_pass_depth: int = 10

    # Ollama
    ollama_url: str = "http://host.docker.internal:11434"
    ollama_model: str = "qwen3:8b"

    # Worker behaviour
    worker_poll_seconds: int = 5
    worker_instance_id: str = ""  # defaults to hostname if empty
    # Delete done jobs older than this many days (ADR 0016). 0 turns retention off.
    job_retention_days: int = 30

    # Maia / lc0 (optional human move prediction)
    lc0_path: str = "lc0"
    maia_weights_path: str | None = None

    model_config = {"env_file": ".env", "case_sensitive": False, "extra": "ignore"}


settings = Settings()  # type: ignore[call-arg]
