import { useEffect, useId, useRef, useState } from "react";
import { Chessboard, type ChessboardOptions } from "react-chessboard";
import { symbolPieces } from "@/components/chess-pieces";
import MoveInput from "@/components/MoveInput";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useTheme } from "@/hooks/useTheme";
import { describePosition, moveInWords, movesBetween, pieceAt, pieceName } from "@/lib/boardText";
import { usePreferences } from "@/lib/preferences";
import { getBoardTheme } from "@/lib/theme";

type PassedOptions = Omit<ChessboardOptions, "position">;

interface BoardProps {
  fen: string;
  /** What the board is, for screen readers: "Game position", "Puzzle", "Practice game". */
  label: string;
  /** Options for react-chessboard; the theme, pieces, coordinates and animation are filled in. */
  options?: PassedOptions;
  /** When set, the board takes typed moves (UCI) through the same handler as clicks and drags. */
  onTypedMove?: (uci: string) => void;
  typingDisabled?: boolean;
  /** The position typed moves are checked against, when it is not the one shown (calculation). */
  typingFen?: string;
  /** A small illustration whose meaning is given next to it: no text alternative, no announcements. */
  decorative?: boolean;
}

/**
 * Every chessboard in the app (ADR 0042 §3): the board with its theme, a name, labelled pieces,
 * the position in words, moves announced as they happen, reduced motion, and, for boards you can
 * move on, "Type your move". AGENTS.md rule 17: do not render react-chessboard directly.
 */
export default function Board({ fen, label, options = {}, onTypedMove, typingDisabled = false, typingFen, decorative = false }: BoardProps) {
  const { settings } = useTheme();
  const theme = getBoardTheme(settings.boardThemeId);
  const { coordinates } = usePreferences();
  const reduced = useReducedMotion();
  const generatedId = `board${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const id = options.id ?? generatedId;
  const ref = useRef<HTMLDivElement>(null);

  // Name each piece ("White knight, g1"): the library's keyboard-draggable pieces have no name.
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const label = () => {
      for (const el of root.querySelectorAll<HTMLElement>('[aria-roledescription="draggable"]')) {
        const square = el.closest("[id*='-square-']")?.id.split("-square-")[1];
        const piece = square ? pieceAt(fen, square) : null;
        const name = piece && square ? `${pieceName(piece)}, ${square}` : null;
        if (name && el.getAttribute("aria-label") !== name) el.setAttribute("aria-label", name);
      }
    };
    label();
    const observer = new MutationObserver(label);
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [fen]);

  // Announce what changed: one move, or a move and the reply.
  const [announcement, setAnnouncement] = useState("");
  const previous = useRef(fen);
  useEffect(() => {
    if (decorative || previous.current === fen) return;
    const moves = movesBetween(previous.current, fen);
    previous.current = fen;
    if (moves && moves.length > 0) setAnnouncement(moves.map(moveInWords).join(", then "));
  }, [fen, decorative]);

  const board = (
    <Chessboard options={{
      darkSquareStyle: { backgroundColor: theme.darkSquare },
      lightSquareStyle: { backgroundColor: theme.lightSquare },
      ...(settings.pieceStyleId === "symbol" ? { pieces: symbolPieces } : {}),
      showNotation: coordinates,
      showAnimations: !reduced,
      ...options,
      id,
      position: fen,
    }} />
  );

  if (decorative) return <div ref={ref} aria-hidden>{board}</div>;

  const words = describePosition(fen);
  return (
    <div>
      <div ref={ref} role="group" aria-label={label}>{board}</div>
      <p aria-live="polite" className="sr-only">{announcement}</p>
      {onTypedMove && <MoveInput fen={typingFen ?? fen} onMove={onTypedMove} disabled={typingDisabled} />}
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer text-muted-foreground hover:text-foreground">Position in words</summary>
        <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
          <dt className="font-medium">White</dt>
          <dd>{words.white}</dd>
          <dt className="font-medium">Black</dt>
          <dd>{words.black}</dd>
        </dl>
        <p className="mt-1">{words.toMove}</p>
      </details>
    </div>
  );
}
