"""
Select the supplementary puzzles (ADR 0024, ADR 0034 §8) from the Lichess puzzle database
(CC0-1.0) and write api/src/main/resources/content/lichess_puzzles.json.

Reads the decompressed CSV on stdin (columns PuzzleId,FEN,Moves,Rating,RatingDeviation,
Popularity,NbPlays,Themes,GameUrl,OpeningTags,DailyDate). "FEN is the position before the
opponent makes their move": the stored position is the FEN after the first move, and the
solution is the rest of the moves.

Every puzzle already in the output file is kept, with its theme, so attempts and ratings on it
keep their meaning (the startup import only inserts new ids). Then, for each theme in
themes.json, puzzles are added until each SLICE-point rating slice from MIN_RATING to MAX_RATING
holds PER_SLICE puzzles, the most played first. A puzzle is used once, by the first theme in
catalogue order. The selection is deterministic for a given file and previous selection.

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

MIN_RATING = 800
MAX_RATING = 2199
SLICE = 200
PER_SLICE = 15
SLICES = (MAX_RATING - MIN_RATING + 1) // SLICE
MIN_PER_THEME = PER_SLICE * SLICES
MAX_RATING_DEVIATION = 80
MIN_POPULARITY = 90
MIN_PLAYS = 2000
MAX_MOVES = 8  # the opponent's first move plus at most four moves of the player's

catalogue = json.loads(THEMES.read_text())
previous = json.loads(OUT.read_text())["puzzles"] if OUT.exists() else []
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
            if MIN_RATING <= rating <= MAX_RATING:
                candidates[t["id"]].append((-int(row["NbPlays"]), row["PuzzleId"], rating, row["FEN"], moves))

def legal(pid: str, fen: str, moves: list[str]) -> str:
    """The position after the opponent's first move; every solution move must be legal from it."""
    board = chess.Board(fen)
    board.push(chess.Move.from_uci(moves[0]))
    check = board.copy()
    for uci in moves[1:]:
        move = chess.Move.from_uci(uci)
        if move not in check.legal_moves:
            raise SystemExit(f"Puzzle {pid}: illegal solution move {uci}")
        check.push(move)
    return board.fen()


def slice_of(rating: int) -> int | None:
    return (rating - MIN_RATING) // SLICE if MIN_RATING <= rating <= MAX_RATING else None


used: set[str] = {p["id"] for p in previous}
puzzles = list(previous)
for t in themes:
    chosen = [p for p in previous if p["theme"] == t["id"]]
    filled = [0] * SLICES
    for p in chosen:
        if (k := slice_of(p["rating"])) is not None:
            filled[k] += 1

    def take(candidate: tuple) -> None:
        _, pid, rating, fen, moves = candidate
        used.add(pid)
        filled[slice_of(rating)] += 1
        chosen.append(p := {
            "id": pid,
            "theme": t["id"],
            "fen": legal(pid, fen, moves),
            "solution": moves[1:],
            "rating": rating,
            "url": f"https://lichess.org/training/{pid}",
        })
        puzzles.append(p)

    # Most played first within each slice, up to PER_SLICE.
    for c in sorted(candidates[t["id"]]):
        k = slice_of(c[2])
        if c[1] not in used and filled[k] < PER_SLICE:
            take(c)
    # A thin slice is made up from the most played of the rest, so the theme still has its minimum.
    in_range = sum(filled)
    for c in sorted(candidates[t["id"]]):
        if in_range >= MIN_PER_THEME:
            break
        if c[1] not in used:
            take(c)
            in_range += 1
    if in_range < MIN_PER_THEME:
        raise SystemExit(f"Theme {t['id']}: only {in_range} puzzles rated {MIN_RATING}-{MAX_RATING}")

puzzles.sort(key=lambda p: ([t["id"] for t in themes].index(p["theme"]), p["rating"], p["id"]))

doc = {
    "source": "Lichess puzzle database, https://database.lichess.org/#puzzles",
    "license": "CC0-1.0",
    "fileDate": FILE_DATE,
    "sha256": SHA256,
    "generatedBy": "scripts/import_lichess_puzzles.sh",
    "selection": (
        f"every earlier puzzle kept, then per theme at least {PER_SLICE} in each {SLICE}-point slice from "
        f"{MIN_RATING} to {MAX_RATING} (at least {MIN_PER_THEME}), most played first; "
        f"rating deviation <= {MAX_RATING_DEVIATION}, popularity >= {MIN_POPULARITY}, plays >= {MIN_PLAYS}, "
        f"at most {MAX_MOVES} moves"
    ),
    "puzzles": puzzles,
}
text = json.dumps(doc, indent=1, ensure_ascii=False) + "\n"
OUT.write_text(text)
print(f"Wrote {len(puzzles)} puzzles for {len(themes)} themes to {OUT} ({hashlib.sha256(text.encode()).hexdigest()[:12]})")
