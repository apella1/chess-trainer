"""
make llm-eval (ADR 0043 §6): how well the configured model answers, on fixed positions.

For each case in fixtures/llm_eval/cases.json the engine computes the facts of the mistake (as
the coach does), then every question is asked and the answer validated. It also writes one review
per case. It reports, per call, whether the first answer passed validation, the attempts, the
time and the errors, then a summary to compare models by.

It needs a running model (it is never part of make test, AGENTS rule 6) and writes nothing to
the database.
"""

import argparse
import json
import logging
import os
import time
from pathlib import Path
from typing import Any

import chess

from worker import coach, llm, providers, winprob
from worker.boardtext import position_in_words
from worker.engine import EngineWrapper

EVAL_DEPTH = 14
DEFAULT_CASES = Path(os.environ.get("FIXTURES_DIR", "/fixtures")) / "llm_eval" / "cases.json"


def case_context(case: dict[str, Any], engine: EngineWrapper) -> dict[str, Any]:
    """A move context like db.get_move_context, from the engine instead of stored analysis."""
    board = chess.Board()
    sans = case["moves"].split()
    for san in sans[: case["ply"] - 1]:
        board.push_san(san)
    before = board.copy()
    move = board.push_san(sans[case["ply"] - 1])
    after = board.copy()
    mover = before.turn
    info_before = engine.analyse(before, depth=EVAL_DEPTH, multipv=1, game=object())[0]
    info_after = engine.analyse(after, depth=EVAL_DEPTH, multipv=1, game=object())[0]
    win_before = winprob.centipawns_to_win_pct(info_before["score"].pov(mover).score(mate_score=10_000))
    win_after = winprob.centipawns_to_win_pct(info_after["score"].pov(mover).score(mate_score=10_000))
    color = "white" if mover == chess.WHITE else "black"
    return {
        "move": {
            "ply": case["ply"], "san": before.san(move), "uci": move.uci(), "color": color,
            "user_color": case["user_color"], "fen_before": before.fen(), "fen_after": after.fen(),
            "classification": None, "win_pct_before": win_before, "win_pct_after": win_after,
            "win_pct_loss": max(0.0, win_before - win_after),
            "best_uci": info_before["pv"][0].uci() if info_before.get("pv") else None,
            "pv_json": [{"moves": [m.uci() for m in info_before.get("pv", [])]}],
            "mistake_type": None, "mistake_tags": [],
        },
        "next": {"ply": case["ply"] + 1, "pv_json": [{"moves": [m.uci() for m in info_after.get("pv", [])]}]},
    }


def review_facts(case: dict[str, Any], f: dict[str, Any]) -> dict[str, Any]:
    """A one-mistake review facts package for the case (facts.build_facts' shape)."""
    return {
        "result": "loss", "user_color": case["user_color"], "user_rating": 1100, "opp_rating": 1100,
        "opp_username": "opponent", "opening": {"eco": None, "name": None}, "time_class": "rapid",
        "time_control": "600", "total_moves": case["ply"], "phase_mistake_counts": {"opening": 1},
        "top_mistakes": [{
            "ply": f["ply"], "san": f["move_played"], "best_san": f["best_move"], "best_uci": None,
            "fen_before": f["fen_before"], "position_before": position_in_words(chess.Board(f["fen_before"])),
            "type": "other", "tags": [], "phase": "opening", "win_pct_loss": f["win_pct_lost"] or 0.0, "clock_ms": None,
        }],
    }


class Counter:
    """Counts model calls and keeps the first output's validation errors."""

    def __init__(self):
        self.calls = 0


def run(cases_path: Path, out: Path | None) -> list[dict[str, Any]]:
    config = providers.resolve()
    data = json.loads(cases_path.read_text())
    results: list[dict[str, Any]] = []
    engine = EngineWrapper()
    engine.start()
    counter = Counter()
    real_chat, real_call = llm._chat, llm.call_model

    def counted_chat(messages, schema):
        counter.calls += 1
        return real_chat(messages, schema)

    def counted_call(prompt):
        counter.calls += 1
        return real_call(prompt)

    llm._chat, llm.call_model = counted_chat, counted_call
    try:
        for case in data["cases"]:
            f = coach.game_move_facts(case_context(case, engine), engine)
            f["facts_version"] = coach.COACH_FACTS_VERSION
            tasks = [("coach", q) for q in data["questions"]] + [("review", None)]
            for kind, question in tasks:
                counter.calls = 0
                started = time.monotonic()
                row: dict[str, Any] = {"case": case["id"], "kind": kind, "question": question}
                try:
                    if kind == "coach":
                        text, status = llm.generate_coach_answer(f, [], question)
                        row["errors"] = llm.validate_coach_answer(text, f)
                    else:
                        rf = review_facts(case, f)
                        review, status = llm.generate_review(rf)
                        text = review.get("summary", "")
                        row["errors"] = llm.validate_review(review, rf)
                    row.update(status=status, text=text)
                except Exception as exc:  # an outage or bad settings: report and go on
                    row.update(status="unavailable", text="", errors=[str(exc)])
                row.update(attempts=counter.calls, seconds=round(time.monotonic() - started, 1),
                           first_try=row["status"] == "ok" and counter.calls == 1)
                results.append(row)
                print(f"{row['case']:22} {kind:6} {row['status']:11} attempts={row['attempts']} {row['seconds']:5.1f}s"
                      + (f"  {'; '.join(row['errors'])[:160]}" if row["errors"] else ""), flush=True)
    finally:
        llm._chat, llm.call_model = real_chat, real_call
        engine.stop()

    n = len(results)
    ok = sum(r["status"] == "ok" for r in results)
    first = sum(r["first_try"] for r in results)
    secs = sum(r["seconds"] for r in results) / n if n else 0
    print(f"\nModel {config.provider} · {config.model} (coach {config.coach_model}) at {config.host}")
    print(f"{n} answers: {first} valid on the first try ({100 * first // max(n, 1)}%), {ok} valid in the end, "
          f"{n - ok} flagged or unavailable; {secs:.1f}s per answer on average")
    if out:
        out.write_text(json.dumps({"model": config.model, "coach_model": config.coach_model,
                                   "provider": config.provider, "results": results}, indent=1))
        print(f"Details written to {out}")
    return results


def main() -> None:
    logging.basicConfig(level=logging.WARNING)
    parser = argparse.ArgumentParser(description="Compare AI models on fixed positions (ADR 0043).")
    parser.add_argument("--cases", type=Path, default=DEFAULT_CASES)
    parser.add_argument("--out", type=Path, default=None, help="write every answer to this JSON file")
    args = parser.parse_args()
    run(args.cases, args.out)


if __name__ == "__main__":
    main()
