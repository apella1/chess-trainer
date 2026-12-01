"""
Ollama LLM client for game reviews and coach answers (ADR 0022).

Design principles:
- Low temperature (0.3) for consistent, factual output
- Structured JSON output enforced via Ollama's format field
- Validation (llm_reviews.md "Validation Rules"): each key moment's ply, SAN, and better move
  must match the facts for that ply, there are 1-5 key moments, text fits the length limits, and
  no evaluation numbers appear that are not in the facts
- At most MAX_REVIEW_ATTEMPTS Ollama calls per review (network errors and invalid output count
  alike), then the last output is stored as 'flagged'
- The LLM never computes chess facts — it only phrases them
"""

import json
import logging
import re
from typing import Any

import httpx

from worker.config import settings

log = logging.getLogger(__name__)

# Version of the prompt and facts formatting below, stored on every game_reviews row (F8).
# Bump it whenever SYSTEM_PROMPT, build_prompt, REVIEW_SCHEMA, or the facts sent change, and note
# it in the commit body. History: v1/v2 = earlier prompts (rows labelled v1 were produced by the
# v2 prompt, F8); v3 = best move as SAN, every top mistake sent (F7).
REVIEW_PROMPT_VERSION = "v3"

MAX_REVIEW_ATTEMPTS = 3  # total Ollama calls per review (llm_reviews.md)
MAX_KEY_MOMENTS = 5
MAX_SUMMARY_CHARS = 600
MAX_KEY_MOMENT_TEXT_CHARS = 400  # what_happened and lesson, each
# A stated percentage may differ from a facts win_pct_loss by this much (rounding in prose).
PERCENT_TOLERANCE = 0.5

# Evaluation-like numbers (rule 4): signed scores (+1.5, -2), centipawns, and percentages.
_SIGNED_SCORE = re.compile(r"(?<![\w.])[+-]\d+(?:\.\d+)?")
_CENTIPAWNS = re.compile(r"\d+(?:\.\d+)?\s*(?:centipawns?|cp)\b", re.IGNORECASE)
_PERCENT = re.compile(r"(\d+(?:\.\d+)?)\s*(?:%|percent\b)", re.IGNORECASE)

# Output schema the LLM must follow
REVIEW_SCHEMA = {
    "type": "object",
    "required": ["summary", "result_explanation", "key_moments", "strengths", "habit_to_fix", "practice_suggestion"],
    "properties": {
        "summary": {"type": "string"},
        "result_explanation": {"type": "string"},
        "key_moments": {
            "type": "array",
            "maxItems": MAX_KEY_MOMENTS,
            "items": {
                "type": "object",
                "required": ["ply", "san", "what_happened", "better_move", "lesson"],
                "properties": {
                    "ply": {"type": "integer"},
                    "san": {"type": "string"},
                    "what_happened": {"type": "string"},
                    "better_move": {"type": "string"},
                    "lesson": {"type": "string"},
                },
            },
        },
        "strengths": {"type": "array", "items": {"type": "string"}},
        "habit_to_fix": {"type": "string"},
        "practice_suggestion": {"type": "string"},
    },
}

SYSTEM_PROMPT = """You are a chess coach writing a post-game review for a ~1100 rated player.
You will receive structured facts about the game. Write honest, encouraging feedback.
Focus on the 1-3 move tactical patterns that cost the most winning chances.
Do NOT invent evaluations or moves not in the facts. Use plain English, no chess jargon."""


def build_prompt(facts: dict[str, Any]) -> str:
    result = facts.get("result", "unknown")
    color = facts.get("user_color", "?")
    opp = facts.get("opp_username", "opponent")
    opening = facts.get("opening", {}).get("name") or "unknown opening"
    mistakes = facts.get("top_mistakes", [])
    phase_counts = facts.get("phase_mistake_counts", {})

    prompt = f"""Game facts:
- Result: {result} as {color} vs {opp}
- Ratings: {facts.get('user_rating')} vs {facts.get('opp_rating')}
- Opening: {opening} [{facts.get('opening', {}).get('eco', '')}]
- Time control: {facts.get('time_class')} ({facts.get('time_control')}s)
- Total moves: {facts.get('total_moves')}
- Mistakes by phase: opening={phase_counts.get('opening', 0)}, middlegame={phase_counts.get('middlegame', 0)}, endgame={phase_counts.get('endgame', 0)}

Key moments (worst mistakes):
"""
    for i, m in enumerate(mistakes, 1):
        m_type = m.get("type", "mistake").replace("_", " ")
        tags_list = m.get("tags") or []
        tags_str = f", tags: {', '.join(t.replace('_', ' ') for t in tags_list)}" if tags_list else ""
        best = m.get("best_san") or m.get("best_uci")
        prompt += f"{i}. Ply {m['ply']}: played {m['san']}, best was {best} (pattern: {m_type}{tags_str}, {m['win_pct_loss']}% win chance lost, {m['phase']})\n"

    if mistakes:
        prompt += "\nUse only these plies for key_moments, with the san and best move exactly as given."

    prompt += "\nWrite a concise coaching review following the required JSON schema."
    return prompt


def call_ollama(prompt: str) -> dict[str, Any]:
    """Call Ollama once and return parsed JSON. Retrying is generate_review's job (F7)."""
    return _chat(
        [{"role": "system", "content": SYSTEM_PROMPT}, {"role": "user", "content": prompt}],
        REVIEW_SCHEMA,
    )


def _chat(messages: list[dict[str, str]], schema: dict[str, Any]) -> dict[str, Any]:
    """One non-streaming Ollama chat call with a JSON schema; returns the parsed JSON."""
    payload: dict[str, Any] = {
        "model": settings.ollama_model,
        "messages": messages,
        "stream": False,
        "format": schema,
        "options": {"temperature": 0.3},
        "keep_alive": "10m",
    }

    # Disable thinking for qwen3 models
    if "qwen3" in settings.ollama_model.lower():
        payload["think"] = False

    response = httpx.post(
        f"{settings.ollama_url}/api/chat",
        json=payload,
        timeout=120.0,
    )
    response.raise_for_status()
    data = response.json()
    content = data["message"]["content"]
    return json.loads(content)


def _normalize_san(san: Any) -> str:
    """SAN without check, mate, or annotation marks, so "Nf4+!" matches "Nf4"."""
    return str(san or "").strip().rstrip("+#!?")


def _review_texts(review: dict[str, Any]) -> list[tuple[str, str]]:
    """Every prose field as (label, text)."""
    texts = [(f, review.get(f)) for f in ("summary", "result_explanation", "habit_to_fix", "practice_suggestion")]
    texts += [(f"strengths[{i}]", s) for i, s in enumerate(review.get("strengths") or [])]
    for km in review.get("key_moments") or []:
        for f in ("what_happened", "lesson"):
            texts.append((f"key_moment {km.get('ply')} {f}", km.get(f)))
    return [(label, t) for label, t in texts if isinstance(t, str)]


def _invented_evaluations(text: str, allowed_pcts: list[float]) -> list[str]:
    """Evaluation-like numbers in text that the facts package does not contain (rule 4)."""
    found = [m.group(0) for m in _SIGNED_SCORE.finditer(text)]
    found += [m.group(0) for m in _CENTIPAWNS.finditer(text)]
    for m in _PERCENT.finditer(text):
        value = float(m.group(1))
        if not any(abs(value - a) <= PERCENT_TOLERANCE for a in allowed_pcts):
            found.append(m.group(0))
    return found


def validate_review(review: dict[str, Any], facts: dict[str, Any]) -> list[str]:
    """
    Validate the LLM output against the facts package (llm_reviews.md "Validation Rules").
    Returns a list of validation error messages (empty = valid).
    """
    errors: list[str] = []
    by_ply = {m["ply"]: m for m in facts.get("top_mistakes", [])}
    allowed_pcts = [float(m.get("win_pct_loss") or 0) for m in by_ply.values()]

    key_moments = review.get("key_moments") or []
    min_moments = 1 if by_ply else 0
    if len(key_moments) < min_moments:
        errors.append("key_moments is empty (need at least 1)")
    if len(key_moments) > MAX_KEY_MOMENTS:
        errors.append(f"key_moments has {len(key_moments)} entries (max {MAX_KEY_MOMENTS})")

    for km in key_moments:
        ply = km.get("ply")
        fact = by_ply.get(ply)
        if fact is None:
            errors.append(f"key_moment ply {ply} not in facts package")
        else:
            if _normalize_san(km.get("san")) != _normalize_san(fact.get("san")):
                errors.append(f"key_moment san '{km.get('san')}' does not match the move played at ply {ply}")
            best = fact.get("best_san")
            if best and _normalize_san(km.get("better_move")) != _normalize_san(best):
                errors.append(f"key_moment better_move '{km.get('better_move')}' at ply {ply} is not the engine's best move")
        for f in ("what_happened", "lesson"):
            if len(km.get(f) or "") > MAX_KEY_MOMENT_TEXT_CHARS:
                errors.append(f"key_moment {f} at ply {ply} exceeds {MAX_KEY_MOMENT_TEXT_CHARS} chars")

    if len(review.get("summary") or "") > MAX_SUMMARY_CHARS:
        errors.append(f"summary exceeds {MAX_SUMMARY_CHARS} chars")

    for label, text in _review_texts(review):
        invented = _invented_evaluations(text, allowed_pcts)
        if invented:
            errors.append(f"{label} has evaluation numbers not in the facts: {', '.join(invented)}")

    return errors


class ReviewUnavailableError(RuntimeError):
    """No Ollama output in any attempt (an outage, not a review). The job is retried (F26)."""


def generate_review(facts: dict[str, Any]) -> tuple[dict[str, Any], str]:
    """
    Generate and validate a review for a game.

    Returns (review_json, validation_status): 'ok', or 'flagged' after MAX_REVIEW_ATTEMPTS
    failed calls (invalid output or network errors), with the last output that was received.
    Raises ReviewUnavailableError if no call returned any output, so nothing is stored and the
    claim loop retries the job with backoff (F26).
    """
    prompt = build_prompt(facts)
    last_review: dict[str, Any] | None = None
    last_errors: list[str] = []

    for attempt in range(1, MAX_REVIEW_ATTEMPTS + 1):
        try:
            review = call_ollama(prompt)
        except Exception as exc:
            log.error("Ollama call failed (attempt %d/%d): %s", attempt, MAX_REVIEW_ATTEMPTS, exc)
            last_errors = [str(exc)]
            continue
        errors = validate_review(review, facts)
        if not errors:
            return review, "ok"
        last_review, last_errors = review, errors
        log.warning("Review validation failed (attempt %d/%d): %s", attempt, MAX_REVIEW_ATTEMPTS, "; ".join(errors))

    if last_review is None:
        raise ReviewUnavailableError(
            f"no Ollama output after {MAX_REVIEW_ATTEMPTS} attempts: {'; '.join(last_errors)}"
        )
    log.error("Review stored as flagged after %d attempts: %s", MAX_REVIEW_ATTEMPTS, "; ".join(last_errors))
    return last_review, "flagged"


# ---------------------------------------------------------------------------
# Coach answers (ADR 0022)
# ---------------------------------------------------------------------------

# Version of COACH_SYSTEM_PROMPT, build_coach_messages, and COACH_SCHEMA; stored on every answer.
COACH_PROMPT_VERSION = "c1"
MAX_COACH_ATTEMPTS = 3
MAX_COACH_ANSWER_CHARS = 1200

COACH_SCHEMA = {
    "type": "object",
    "required": ["answer"],
    "properties": {"answer": {"type": "string"}},
}

COACH_SYSTEM_PROMPT = """You are a friendly chess coach for a ~1100 rated player.
Answer the player's question using ONLY the facts below. They come from the Stockfish engine.
Rules:
- Mention a move only if it appears in the facts, written exactly as given there (for example Nxe2).
- Name pieces by piece and square ("the knight on f3"). Never write a piece and square together
  as notation ("Nf3") unless it is a move from the facts.
- Never invent evaluations. Winning chances may only be quoted as the percentages in the facts.
  Never use centipawns or +/- scores.
- Explain the idea in plain English: what the move does, what it allows, what it misses, and what
  to look for next time. Use the threat, hanging pieces, and material facts when they help.
- If the facts do not answer the question, say so briefly and say what they do show.
- At most 150 words. Reply as JSON: {"answer": "..."}."""

# Move notation the validator checks (ADR 0022 §4): piece moves and captures, pawn captures,
# promotions, and castling. A bare square ("e4") is a square, unless it follows a move number.
_COACH_MOVE = re.compile(
    r"(?<![\w-])(O-O(?:-O)?|[KQRBN][a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?|[a-h]x[a-h][1-8](?:=[QRBN])?|[a-h][18]=[QRBN])[+#]?(?![\w-])"
)
_NUMBERED_MOVE = re.compile(r"\b\d+\s*\.(?:\.\.|…)?\s*([a-h][1-8](?:=[QRBN])?)\b")
# Keys of the facts that hold one move, and keys that hold a list of moves.
_FACT_MOVE_KEYS = {"move_played", "best_move", "best_reply_to_move_played", "move", "move_played_in_the_game"}
_FACT_LINE_KEYS = {"best_line", "reply_line", "line", "solution"}


def _walk(value: Any, key: str | None = None):
    """Yield (key, value) for every leaf of a facts package."""
    if isinstance(value, dict):
        for k, v in value.items():
            yield from _walk(v, k)
    elif isinstance(value, list) and key not in _FACT_LINE_KEYS:
        for v in value:
            yield from _walk(v, key)
    else:
        yield key, value


def coach_fact_moves(facts: dict[str, Any]) -> set[str]:
    """Every move the facts contain, normalised (no check marks or annotations)."""
    moves: set[str] = set()
    for key, value in _walk(facts):
        if key in _FACT_MOVE_KEYS and isinstance(value, str):
            moves.add(_normalize_san(value))
        elif key in _FACT_LINE_KEYS and isinstance(value, list):
            moves.update(_normalize_san(v) for v in value if isinstance(v, str))
    return moves


def coach_fact_percents(facts: dict[str, Any]) -> list[float]:
    """Every winning-chance percentage in the facts."""
    return [
        float(v) for k, v in _walk(facts)
        if isinstance(k, str) and k.startswith("win_pct") and isinstance(v, (int, float))
    ]


def validate_coach_answer(answer: Any, facts: dict[str, Any]) -> list[str]:
    """ADR 0022 §4: moves and evaluation numbers must come from the facts. Empty = valid."""
    if not isinstance(answer, str) or not answer.strip():
        return ["answer is empty"]
    errors: list[str] = []
    if len(answer) > MAX_COACH_ANSWER_CHARS:
        errors.append(f"answer exceeds {MAX_COACH_ANSWER_CHARS} chars")
    allowed = coach_fact_moves(facts)
    named = [m.group(1) for m in _COACH_MOVE.finditer(answer)]
    named += [m.group(1) for m in _NUMBERED_MOVE.finditer(answer)]
    unknown = sorted({m for m in named if _normalize_san(m) not in allowed})
    if unknown:
        errors.append(f"answer names moves not in the facts: {', '.join(unknown)}")
    invented = _invented_evaluations(answer, coach_fact_percents(facts))
    if invented:
        errors.append(f"answer has evaluation numbers not in the facts: {', '.join(invented)}")
    return errors


def build_coach_messages(
    facts: dict[str, Any], history: list[dict[str, Any]], question: str
) -> list[dict[str, str]]:
    """System prompt with the facts, the recent conversation, then the question."""
    system = f"{COACH_SYSTEM_PROMPT}\n\nFacts (JSON):\n{json.dumps(facts, indent=1)}"
    messages = [{"role": "system", "content": system}]
    for h in history:
        messages.append({"role": "assistant" if h.get("role") == "coach" else "user", "content": str(h.get("body") or "")})
    messages.append({"role": "user", "content": question})
    return messages


class CoachUnavailableError(RuntimeError):
    """No Ollama output in any attempt: nothing is stored and the job is retried (F26)."""


def generate_coach_answer(
    facts: dict[str, Any], history: list[dict[str, Any]], question: str
) -> tuple[str, str]:
    """
    Ask the model and validate the answer. Returns (answer, 'ok'), or the last answer received
    and 'flagged' after MAX_COACH_ATTEMPTS invalid outputs. Raises CoachUnavailableError if no
    call returned anything.
    """
    messages = build_coach_messages(facts, history, question)
    last: str | None = None
    last_errors: list[str] = []
    for attempt in range(1, MAX_COACH_ATTEMPTS + 1):
        try:
            answer = _chat(messages, COACH_SCHEMA).get("answer")
        except Exception as exc:
            log.error("Ollama call failed (coach, attempt %d/%d): %s", attempt, MAX_COACH_ATTEMPTS, exc)
            last_errors = [str(exc)]
            continue
        errors = validate_coach_answer(answer, facts)
        if not errors:
            return str(answer).strip(), "ok"
        if isinstance(answer, str) and answer.strip():
            last = answer.strip()[:MAX_COACH_ANSWER_CHARS]
        last_errors = errors
        log.warning("Coach answer failed validation (attempt %d/%d): %s", attempt, MAX_COACH_ATTEMPTS, "; ".join(errors))
    if last is None:
        raise CoachUnavailableError(f"no usable Ollama output after {MAX_COACH_ATTEMPTS} attempts: {'; '.join(last_errors)}")
    log.error("Coach answer stored as flagged: %s", "; ".join(last_errors))
    return last, "flagged"
