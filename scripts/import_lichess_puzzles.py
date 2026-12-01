"""
Select the supplementary puzzles (ADR 0024) from the Lichess puzzle database (CC0-1.0) and write
api/src/main/resources/content/lichess_puzzles.json.

Reads the decompressed CSV on stdin (columns PuzzleId,FEN,Moves,Rating,RatingDeviation,
Popularity,NbPlays,Themes,GameUrl,OpeningTags,DailyDate). "FEN is the position before the
opponent makes their move": the stored position is the FEN after the first move, and the
solution is the rest of the moves.

For each theme in themes.json, PER_THEME puzzles are taken from the theme's level (its rating
range), spread over BUCKETS equal rating slices (an equal share from each, the rest from the most
played), the most played first. A puzzle is used once,
by the first theme in catalogue order. The selection is deterministic for a given file.

Run with scripts/import_lichess_puzzles.sh.
"""

import csv
import hashlib
import json
import sys
from pathlib import Path

import chess

THEMES = Path(sys.argv[1])
OUT = Path(sys.argv[2])
FILE_DATE = sys.argv[3]
SHA256 = sys.argv[4]

PER_THEME = 40
BUCKETS = 4
MAX_RATING_DEVIATION = 80
MIN_POPULARITY = 90
MIN_PLAYS = 2000
MAX_MOVES = 8  # the opponent's first move plus at most four moves of the player's

catalogue = json.loads(THEMES.read_text())
levels = {lv["id"]: lv for lv in catalogue["levels"]}
themes = catalogue["themes"]
by_tag: dict[str, list[dict]] = {}
for t in themes:
    by_tag.setdefault(t["lichessTag"], []).append(t)

candidates: dict[str, list[tuple]] = {t["id"]: [] for t in themes}
for row in csv.DictReader(sys.stdin):
    tags = row["Themes"].split()
    moves = row["Moves"].split()
    if len(moves) < 2 or len(moves) > MAX_MOVES:
        continue
    if int(row["RatingDeviation"]) > MAX_RATING_DEVIATION or int(row["Popularity"]) < MIN_POPULARITY:
        continue
    if int(row["NbPlays"]) < MIN_PLAYS:
        continue
    rating = int(row["Rating"])
    for tag in tags:
        for t in by_tag.get(tag, []):
            lv = levels[t["level"]]
            if lv["minRating"] <= rating <= lv["maxRating"]:
                candidates[t["id"]].append((-int(row["NbPlays"]), row["PuzzleId"], rating, row["FEN"], moves))

used: set[str] = set()
puzzles = []
for t in themes:
    lv = levels[t["level"]]
    width = (lv["maxRating"] - lv["minRating"] + 1) / BUCKETS
    buckets: list[list[tuple]] = [[] for _ in range(BUCKETS)]
    for c in sorted(candidates[t["id"]]):
        buckets[min(BUCKETS - 1, int((c[2] - lv["minRating"]) // width))].append(c)
    chosen = []

    def take(candidate: tuple) -> None:
        _, pid, rating, fen, moves = candidate
        board = chess.Board(fen)
        board.push(chess.Move.from_uci(moves[0]))
        # Every solution move must be legal from the position shown.
        check = board.copy()
        for uci in moves[1:]:
            move = chess.Move.from_uci(uci)
            if move not in check.legal_moves:
                raise SystemExit(f"Puzzle {pid}: illegal solution move {uci}")
            check.push(move)
        used.add(pid)
        chosen.append({
            "id": pid,
            "theme": t["id"],
            "fen": board.fen(),
            "solution": moves[1:],
            "rating": rating,
            "url": f"https://lichess.org/training/{pid}",
        })

    # An equal share from each rating slice, then the most played of the rest.
    for bucket in buckets:
        for c in [c for c in bucket if c[1] not in used][: PER_THEME // BUCKETS]:
            take(c)
    for c in sorted(c for bucket in buckets for c in bucket if c[1] not in used)[: PER_THEME - len(chosen)]:
        take(c)
    if len(chosen) < PER_THEME:
        raise SystemExit(f"Theme {t['id']}: only {len(chosen)} puzzles")
    chosen.sort(key=lambda p: (p["rating"], p["id"]))
    puzzles.extend(chosen)

doc = {
    "source": "Lichess puzzle database, https://database.lichess.org/#puzzles",
    "license": "CC0-1.0",
    "fileDate": FILE_DATE,
    "sha256": SHA256,
    "generatedBy": "scripts/import_lichess_puzzles.sh",
    "selection": (
        f"{PER_THEME} per theme within the theme's level rating range, {BUCKETS} rating slices, most played first; "
        f"rating deviation <= {MAX_RATING_DEVIATION}, popularity >= {MIN_POPULARITY}, plays >= {MIN_PLAYS}, "
        f"at most {MAX_MOVES} moves"
    ),
    "puzzles": puzzles,
}
text = json.dumps(doc, indent=1, ensure_ascii=False) + "\n"
OUT.write_text(text)
print(f"Wrote {len(puzzles)} puzzles for {len(themes)} themes to {OUT} ({hashlib.sha256(text.encode()).hexdigest()[:12]})")
