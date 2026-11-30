"""
Unit tests for eco.py — ECO opening theory dataset and book move classification.
"""

import json

import chess

from worker import eco
from worker.eco import identify_opening_from_uci, is_book_move
from worker.winprob import MISTAKE_THRESHOLD, centipawns_to_win_pct, classify_move


class TestEcoBook:
    def test_starting_moves_are_book(self):
        """Standard starting moves like e4, d4, Nf3, c4 are in book."""
        board = chess.Board()
        assert is_book_move(board, chess.Move.from_uci("e2e4"))
        assert is_book_move(board, chess.Move.from_uci("d2d4"))
        assert is_book_move(board, chess.Move.from_uci("c2c4"))
        assert is_book_move(board, chess.Move.from_uci("g1f3"))

    def test_non_book_move_is_not_book(self):
        """1. e4 e5 2. Nf3 Qh4 and the Blackburne-Kostić 4. Nxe5?? are not book."""
        board = chess.Board()
        for uci in ["e2e4", "e7e5", "g1f3"]:
            board.push_uci(uci)
        assert not is_book_move(board, chess.Move.from_uci("d8h4"))
        board = chess.Board()
        for uci in ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "c6d4"]:
            board.push_uci(uci)
        assert not is_book_move(board, chess.Move.from_uci("f3e5"))

    def test_deep_book_line_italian_giuoco_piano(self):
        """Test Giuoco Piano moves beyond ply 10 are recognized as book moves."""
        board = chess.Board()
        # 1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d4 exd4 6. cxd4
        moves = ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "f8c5", "c2c3", "g8f6", "d2d4", "e5d4"]
        for uci in moves:
            move = chess.Move.from_uci(uci)
            assert is_book_move(board, move)
            board.push(move)

        # Ply 11: 6. cxd4 is in book!
        cxd4 = chess.Move.from_uci("c3d4")
        assert is_book_move(board, cxd4)

    def test_book_move_with_a_small_loss_is_book_after_the_window(self):
        """Phase 5 acceptance: theory moves are not flagged. Ply 11 is past the opening window."""
        board = chess.Board()
        for uci in ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "f8c5", "c2c3", "g8f6", "d2d4", "e5d4"]:
            board.push(chess.Move.from_uci(uci))
        res = classify_move(30, -10, None, None, False, 11, board, chess.Move.from_uci("c3d4"))
        assert res.classification == "book"

    def test_book_move_that_really_loses_is_classified(self):
        """ADR 0019: the Lichess book names dubious lines (2. Ke2, the Bongcloud). A book move that
        loses at least the mistake threshold is an error like any other."""
        board = chess.Board()
        # Advance 10 plies
        for uci in ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "f8c5", "c2c3", "g8f6", "d2d4", "e5d4"]:
            board.push(chess.Move.from_uci(uci))

        move = chess.Move.from_uci("c3d4")
        res = classify_move(100, -200, None, None, False, 11, board, move)
        assert res.classification in ("mistake", "blunder")

        board = chess.Board()
        board.push_uci("e2e4")
        board.push_uci("e7e5")
        bongcloud = chess.Move.from_uci("e1e2")
        assert is_book_move(board, bongcloud)
        drop = next(c for c in range(0, 5000) if 50.0 - centipawns_to_win_pct(-c) >= MISTAKE_THRESHOLD)
        assert classify_move(0, -(drop - 1), None, None, False, 3, board, bongcloud).classification == "book"
        assert classify_move(0, -drop, None, None, False, 3, board, bongcloud).classification == "mistake"

    def test_identify_opening_from_uci(self):
        """Recognize Italian Game Giuoco Piano from UCI sequence."""
        uci_str = "e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 c2c3"
        identified = identify_opening_from_uci(uci_str)
        assert identified is not None
        eco, name = identified
        assert eco in ("C50", "C53", "C54")
        assert "Italian" in name or "Giuoco" in name


class TestBundledDataset:
    """ADR 0019: the book is the CC0 Lichess dataset at a pinned commit, and it replays legally."""

    def _data(self):
        return json.loads(eco.DATA_PATH.read_text(encoding="utf-8"))

    def test_provenance_is_recorded(self):
        data = self._data()
        assert data["source"] == "https://github.com/lichess-org/chess-openings"
        assert data["license"] == "CC0-1.0"
        assert len(data["commit"]) == 40
        assert len(data["openings"]) > 3000

    def test_every_line_replays_legally(self):
        for op in self._data()["openings"]:
            board = chess.Board()
            for uci in op["moves"]:
                move = chess.Move.from_uci(uci)
                assert move in board.legal_moves, (op["name"], uci)
                board.push(move)

    def test_a_line_end_keeps_its_own_name(self):
        """Longer lines pass through 'Italian Game'; they must not rename it."""
        assert identify_opening_from_uci("e2e4 e7e5 g1f3 b8c6 f1c4") == ("C50", "Italian Game")
        assert identify_opening_from_uci("e2e4 e7e5 g1f3 b8c6 f1c4 c6d4") == (
            "C50", "Italian Game: Blackburne-Kostić Gambit")


def test_concurrent_first_use_loads_the_book_once(monkeypatch):
    """Live 2026-11-30: the claim loop and the classifier-upgrade thread both loaded the book."""
    import threading
    import time

    monkeypatch.setattr(eco, "_INITIALIZED", False)
    monkeypatch.setattr(eco, "_BOOK_MOVES", {})
    monkeypatch.setattr(eco, "_BOOK_OPENINGS", {})
    loads = []
    real_load = json.load

    def slow_load(f):
        loads.append(1)
        time.sleep(0.05)
        return real_load(f)

    monkeypatch.setattr(eco.json, "load", slow_load)
    threads = [threading.Thread(target=eco._load_openings) for _ in range(4)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()

    assert len(loads) == 1
    assert eco._BOOK_MOVES
