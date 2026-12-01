"""
Fill in each course practice position (ADR 0024) from its line: the FEN after `after` plies, the
expected move (UCI and SAN), and the side to move. The API cannot replay moves, so it reads these
fields; worker/tests/test_content.py checks that they match the lines.

Usage (scripts/compile_courses.sh): python compile_courses.py <content/courses dir>
"""

import json
import re
import sys
from pathlib import Path

import chess

MOVE_NUMBER = re.compile(r"^\d+\.(?:\.\.)?")


def line_sans(movetext: str) -> list[str]:
    """The moves of a line, without move numbers or annotations."""
    sans = []
    for token in movetext.split():
        san = MOVE_NUMBER.sub("", token).rstrip("?!")
        if san:
            sans.append(san)
    return sans


def compile_course(path: Path) -> None:
    course = json.loads(path.read_text())
    for step in course["steps"]:
        lines = {line["id"]: line_sans(line["moves"]) for line in step["lines"]}
        for practice in step["practice"]:
            board = chess.Board()
            sans = lines[practice["line"]]
            for san in sans[: practice["after"]]:
                board.push_san(san)
            move = board.parse_san(sans[practice["after"]])
            practice["fen"] = board.fen()
            practice["sideToMove"] = "white" if board.turn == chess.WHITE else "black"
            practice["solutionUci"] = [move.uci()]
            practice["solutionSan"] = board.san(move)
    path.write_text(json.dumps(course, indent=2, ensure_ascii=False) + "\n")
    print(f"Compiled {path.name}")


for course_file in sorted(Path(sys.argv[1]).glob("*.json")):
    compile_course(course_file)
