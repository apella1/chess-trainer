import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams, useSearchParams } from "react-router-dom";
import Board from "@/components/Board";
import { useSubjectTitle } from "@/lib/pageTitles";
import { Chess } from "chess.js";
import { fetchGame } from "@/api/games";
import ThemeSelector from "@/components/ThemeSelector";
import EvalChart from "@/components/EvalChart";
import ReviewPanel from "@/components/ReviewPanel";
import CoachPanel from "@/components/CoachPanel";
import MoveInsight from "@/components/MoveInsight";
import AnalysisGuide from "@/components/AnalysisGuide";
import { useStored, writeStored } from "@/lib/clientStore";
import { COACH, STORAGE_KEYS } from "@/lib/brand";
import { moveLabel } from "@/lib/moves";
import { useMoveNavigation } from "@/hooks/useMoveNavigation";
import { useRequestReview } from "@/hooks/useReviewRequests";
import Breadcrumbs from "@/components/Breadcrumbs";
import DrillButton from "@/components/DrillButton";
import { CONVERSION_WIN_PCT, gamePositionKey, playLink } from "@/lib/endgames";
import { addFromGameLink, OPENING_PLIES } from "@/lib/repertoire";
import { playFromGame } from "@/lib/play";
import TurningPointsList from "@/components/TurningPointsList";
import SelfReviewPanel from "@/components/SelfReviewPanel";
import SelfReviewReveal from "@/components/SelfReviewReveal";
import { useSelfReview, useSubmitSelfReview } from "@/hooks/useSelfReview";
import type { SelfReviewMark } from "@/types/selfReview";
import { usePreferences } from "@/lib/preferences";
import type { MoveWithEval } from "@/types/games";
import { buttonVariants } from "@/components/ui/buttonVariants";
import { cn } from "@/lib/utils";

const CLASSIFICATION_STYLES: Record<string, { bg: string; label: string }> = {
  blunder:     { bg: "bg-red-500",    label: "??" },
  mistake:     { bg: "bg-orange-500", label: "?" },
  inaccuracy:  { bg: "bg-yellow-500", label: "?!" },
  good:        { bg: "bg-green-700",  label: "" },
  best:        { bg: "bg-green-500",  label: "★" },
  book:        { bg: "bg-slate-400",  label: "" },
};

function MoveBadge({ classification }: { classification: string | null }) {
  if (!classification) return null;
  const style = CLASSIFICATION_STYLES[classification];
  if (!style || !style.label) return null;
  return (
    <span className={`ml-1 inline-flex h-5 min-w-5 items-center justify-center rounded px-0.5 text-xs font-bold text-white ${style.bg}`}>
      {style.label}
    </span>
  );
}

/** A ?ply= value as a move index (0 = the start position). */
function plyParam(value: string | null): number {
  return Math.max(0, Math.floor(Number(value)) || 0);
}

export default function GameDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  // The move being viewed lives in the URL (?ply=N), so links (a puzzle's "View original game",
  // the breadcrumb) and the board always agree. Stepping through moves replaces the history entry.
  const requestedMove = plyParam(searchParams.get("ply"));
  // Review it yourself (ADR 0036) is ?self=1, so the review queue can link straight into it.
  const selfMode = searchParams.get("self") === "1";
  // setSearchParams hands its updater the URL of the last render, so key presses that arrive
  // before a re-render would each step from the same move. The ref holds the latest request.
  const latestMove = useRef(requestedMove);
  useEffect(() => {
    latestMove.current = requestedMove;
  }, [requestedMove]);
  const setCurrentMove = useCallback((next: number | ((move: number) => number)) => {
    const move = typeof next === "function" ? next(latestMove.current) : next;
    latestMove.current = move;
    setSearchParams(new URLSearchParams({ ...(move > 0 ? { ply: String(move) } : {}), ...(selfMode ? { self: "1" } : {}) }), { replace: true });
  }, [setSearchParams, selfMode]);
  const setSelfMode = useCallback((on: boolean) => {
    setSearchParams(new URLSearchParams({ ...(latestMove.current > 0 ? { ply: String(latestMove.current) } : {}), ...(on ? { self: "1" } : {}) }), { replace: true });
  }, [setSearchParams]);
  const boardRef = useRef<HTMLDivElement>(null);
  /** From an AI review's key moment: that move on the board, scrolled into view. */
  const showMoveOnBoard = useCallback((ply: number) => {
    setCurrentMove(ply);
    boardRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  }, [setCurrentMove]);
  const { coordinates } = usePreferences();
  const { mutate: requestGameReview } = useRequestReview(id ?? "");

  const gameQuery = useQuery({
    queryKey: ["game", id],
    queryFn: () => fetchGame(id!),
    enabled: !!id,
  });


  const game = gameQuery.data;
  useSubjectTitle(`/games/${id}`, game?.master ? `${game.master.white} vs ${game.master.black}` : game?.oppUsername ? `vs ${game.oppUsername}` : null);
  const loading = gameQuery.isLoading;
  const error = gameQuery.isError;

  // Parse PGN for board positions (used when no engine analysis is available)
  const positionsFromPgn = useMemo(() => {
    if (!game?.pgn) return [];
    try {
      const chess = new Chess();
      chess.loadPgn(game.pgn);
      const history = chess.history({ verbose: true });
      const fens: string[] = [new Chess().fen()];
      const replay = new Chess();
      for (const move of history) {
        replay.move(move);
        fens.push(replay.fen());
      }
      return fens;
    } catch {
      return [];
    }
  }, [game?.pgn]);

  // Use engine analysis FENs if available, otherwise fall back to PGN parsing
  const hasAnalysis = game?.analysisStatus === "done" && (game.moves?.length ?? 0) > 0;
  const positions = hasAnalysis
    ? [new Chess().fen(), ...game!.moves.map((m) => m.fenAfter)]
    : positionsFromPgn;

  // Move pairs for the move list
  const movePairs: { num: number; white?: MoveWithEval; black?: MoveWithEval }[] = useMemo(() => {
    if (hasAnalysis) {
      const moves = game!.moves;
      const pairs: { num: number; white?: MoveWithEval; black?: MoveWithEval }[] = [];
      for (let i = 0; i < moves.length; i += 2) {
        pairs.push({
          num: Math.floor(i / 2) + 1,
          white: moves[i],
          black: moves[i + 1],
        });
      }
      return pairs;
    }
    // Fallback: parse from PGN and wrap as minimal MoveWithEval
    if (!game?.pgn) return [];
    try {
      const chess = new Chess();
      chess.loadPgn(game.pgn);
      const history = chess.history();
      const pairs: { num: number; white?: MoveWithEval; black?: MoveWithEval }[] = [];
      for (let i = 0; i < history.length; i += 2) {
        pairs.push({
          num: Math.floor(i / 2) + 1,
          white: history[i] ? { ply: i + 1, color: "white", san: history[i], fenAfter: "", classification: null, winPctBefore: null, winPctAfter: null, winPctLoss: null, bestUci: null, isMistake: false, pvUci: [] } : undefined,
          black: history[i + 1] ? { ply: i + 2, color: "black", san: history[i + 1], fenAfter: "", classification: null, winPctBefore: null, winPctAfter: null, winPctLoss: null, bestUci: null, isMistake: false, pvUci: [] } : undefined,
        });
      }
      return pairs;
    } catch {
      return [];
    }
  }, [game, hasAnalysis]);

  // ←/→ previous/next move, ↑/↓ first/last (S7, item 1.2). Hooks run before the early returns;
  // with no moves loaded yet, the keys do nothing, so a ?ply= link is never reset while loading.
  const totalMoves = Math.max(0, positions.length - 1);
  const goFirst = useCallback(() => { if (totalMoves > 0) setCurrentMove(0); }, [setCurrentMove, totalMoves]);
  const goPrev = useCallback(() => {
    if (totalMoves > 0) setCurrentMove((m) => Math.max(0, Math.min(totalMoves, m) - 1));
  }, [setCurrentMove, totalMoves]);
  const goNext = useCallback(() => {
    if (totalMoves > 0) setCurrentMove((m) => Math.min(totalMoves, m + 1));
  }, [setCurrentMove, totalMoves]);
  const goLast = useCallback(() => { if (totalMoves > 0) setCurrentMove(totalMoves); }, [setCurrentMove, totalMoves]);
  useMoveNavigation({ prev: goPrev, next: goNext, first: goFirst, last: goLast });

  // The analysis guide shows on the first visit to an analyzed game; ? brings it back.
  const guideSeen = useStored(STORAGE_KEYS.analysisGuideSeen, STORAGE_KEYS.analysisGuideEvent) === "1";
  const [guideOpen, setGuideOpen] = useState(false);
  const dismissGuide = () => {
    writeStored(STORAGE_KEYS.analysisGuideSeen, STORAGE_KEYS.analysisGuideEvent, "1");
    setGuideOpen(false);
  };

  // "Show best move" and "Find a better move" belong to one move; stepping away ends them.
  const [bestShownFor, setBestShownFor] = useState<number | null>(null);
  const [tryFor, setTryFor] = useState<number | null>(null);
  const [tryResult, setTryResult] = useState<{ fen: string; found: boolean } | null>(null);

  // Self-review: only for your own analyzed games (the server says why not otherwise).
  const analyzedOwnCandidate = game?.analysisStatus === "done" && !game?.master;
  const selfQuery = useSelfReview(id ?? "", analyzedOwnCandidate);
  const submitReview = useSubmitSelfReview(id ?? "");
  const [marks, setMarks] = useState<SelfReviewMark[]>([]);
  const [proposingFor, setProposingFor] = useState<number | null>(null);

  if (loading) return <div className="p-8 text-sm text-muted-foreground">Loading game…</div>;
  if (error) return <div className="p-8 text-sm text-red-700 dark:text-red-400">Error loading game.</div>;
  if (!game) return null;

  const currentMove = Math.min(requestedMove, totalMoves);
  const currentFen = positions[currentMove] ?? positions[0];
  const currentMoveData = hasAnalysis ? game.moves[currentMove - 1] : null;

  const mistakePlies = hasAnalysis ? game.moves.filter((m) => m.isMistake && m.color === game.userColor).map((m) => m.ply) : [];
  const userMistakes = mistakePlies.length;
  const nextMistake = mistakePlies.find((p) => p > currentMove);
  const prevMistake = [...mistakePlies].reverse().find((p) => p < currentMove);

  const fenBefore = currentMove > 0 ? positions[currentMove - 1] : null;
  const showBest = bestShownFor === currentMove && !!currentMoveData?.bestUci;
  const trying = tryFor === currentMove && !!currentMoveData?.bestUci && !!fenBefore;
  const isPlayersMove = currentMoveData?.color === game.userColor;
  const isError = !!currentMoveData?.classification && ["inaccuracy", "mistake", "blunder"].includes(currentMoveData.classification);
  const selfState = selfQuery.data;
  const ownGame = !!selfState && selfState.reason == null;
  const attempt = selfState?.attempt && !selfState.attempt.stale ? selfState.attempt : null;
  // While reviewing yourself, everything the engine says stays hidden until you submit.
  const hideEngine = selfMode && ownGame && !attempt;
  /** The own move that lost or drew the game, when there is one: a Convert it / Save it position. */
  const decisive = game.result !== "win"
    ? game.turningPoints?.points.find((p) => p.ownMove && p.kinds.includes("decisive"))
    : undefined;
  const showGuide = hasAnalysis && !hideEngine && (!guideSeen || guideOpen);
  const proposing = hideEngine && proposingFor === currentMove && currentMove > 0;
  const proposedArrow = hideEngine && currentMove > 0 && fenBefore
    ? marks.filter((m) => m.ply === currentMove && m.proposedUci).map((m) => ({
      startSquare: m.proposedUci!.slice(0, 2), endSquare: m.proposedUci!.slice(2, 4), color: "rgba(59,130,246,0.85)",
    }))
    : [];

  const toggleMark = (ply: number) => {
    setMarks((ms) => ms.some((m) => m.ply === ply) ? ms.filter((m) => m.ply !== ply) : [...ms, { ply }].sort((a, b) => a.ply - b.ply));
    if (proposingFor === ply) setProposingFor(null);
  };
  const onProposeDrop = ({ sourceSquare, targetSquare }: { sourceSquare: string; targetSquare: string | null }) => {
    if (!proposing || !targetSquare || !fenBefore) return false;
    try {
      const move = new Chess(fenBefore).move({ from: sourceSquare, to: targetSquare, promotion: "q" });
      const uci = `${move.from}${move.to}${move.promotion ?? ""}`;
      setMarks((ms) => [...ms.filter((m) => m.ply !== currentMove), { ply: currentMove, proposedUci: uci }].sort((a, b) => a.ply - b.ply));
      setProposingFor(null);
      return false;
    } catch {
      return false;
    }
  };

  // The board: the game position, or the position before the move when comparing with the engine.
  const boardFen = trying ? (tryResult?.fen ?? fenBefore!)
    : (showBest || proposing || proposedArrow.length > 0) && fenBefore ? fenBefore : currentFen;
  const bestArrow = currentMoveData?.bestUci && (showBest || (trying && tryResult?.found))
    ? [{ startSquare: currentMoveData.bestUci.slice(0, 2), endSquare: currentMoveData.bestUci.slice(2, 4), color: "rgba(34,197,94,0.85)" }]
    : [];

  const startTry = () => {
    setTryFor(currentMove);
    setBestShownFor(null);
    setTryResult(null);
  };
  const onTryDrop = ({ sourceSquare, targetSquare }: { sourceSquare: string; targetSquare: string | null }) => {
    if (!trying || !targetSquare || !fenBefore || !currentMoveData?.bestUci) return false;
    const chess = new Chess(fenBefore);
    try {
      const move = chess.move({ from: sourceSquare, to: targetSquare, promotion: "q" });
      const uci = `${move.from}${move.to}${move.promotion ?? ""}`;
      const found = uci === currentMoveData.bestUci;
      setTryResult({ fen: found ? chess.fen() : fenBefore, found });
      return found;
    } catch {
      return false;
    }
  };

  const master = game.master ?? null;
  const moverName = master && currentMoveData ? (currentMoveData.color === "white" ? master.white : master.black) : undefined;
  const resultIcon = game.result === "win" ? "🏆" : game.result === "loss" ? "💀" : "🤝";
  const resultLabel = game.result === "win" ? "Won" : game.result === "loss" ? "Lost" : "Draw";

  return (
    <div className="mx-auto max-w-5xl px-4 py-6">
      <Breadcrumbs items={[
        ...(master
          ? [{ label: "Training", to: "/training" }, { label: "Master games", to: "/training?tab=master" },
            { label: `${master.white} – ${master.black}`, to: `/games/${game.id}` }]
          : [{ label: "Games", to: "/games" }, { label: `vs ${game.oppUsername ?? "Unknown"}`, to: `/games/${game.id}` }]),
        ...(currentMove > 0 ? [{ label: `Move ${Math.ceil(currentMove / 2)}${currentMove % 2 === 0 ? "…" : ""}` }] : []),
      ]} />

      {/* Game info header */}
      <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-2">
        {master ? (
          <div>
            <p className="text-lg font-semibold">{master.white} – {master.black} <span className="text-muted-foreground">{master.result}</span></p>
            <p className="text-sm text-muted-foreground">
              {[master.event, master.year].filter(Boolean).join(", ")}
              {master.sourceUrl && <> · <a href={master.sourceUrl} target="_blank" rel="noreferrer" className="underline underline-offset-2">Source</a></>}
              {master.license && <> · {master.license}</>}
            </p>
            {master.theme && <p className="mt-1 text-sm">{master.theme}</p>}
          </div>
        ) : (<>
        <div className="flex items-center gap-2">
          <span className="text-lg">{resultIcon}</span>
          <span className="font-semibold">{resultLabel}</span>
          <span className="text-muted-foreground">{game.userColor === "white" ? "as White" : "as Black"}</span>
        </div>
        <span className="text-muted-foreground">vs</span>
        <span className="font-medium">{game.oppUsername ?? "Unknown"}</span>
        <span className="text-sm text-muted-foreground">{game.userRating ?? "?"} vs {game.oppRating ?? "?"}</span>
        {game.practice && (
          <Link to="/play" title="A practice game against the engine: it never counts in your rated statistics"
            className="rounded-full bg-sky-100 px-2 py-0.5 text-xs font-medium text-sky-800 dark:bg-sky-950/50 dark:text-sky-300">
            Practice game
          </Link>
        )}
        <span className="text-sm text-muted-foreground">
          {game.playedAt ? new Date(game.playedAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "—"}
        </span>
        <span className="rounded-full bg-muted px-2 py-0.5 text-xs capitalize">{game.timeClass ?? "—"}</span>
        </>)}
        {hasAnalysis && (
          <span className="rounded-full bg-green-100 dark:bg-green-950/40 px-2 py-0.5 text-xs text-green-700 dark:text-green-400">Analyzed</span>
        )}
        {hasAnalysis && !showGuide && !hideEngine && (
          <button
            type="button"
            onClick={() => setGuideOpen(true)}
            aria-label="How to read the analysis"
            title="How to read the analysis"
            className="flex h-6 w-6 items-center justify-center rounded-full border text-xs font-semibold text-muted-foreground hover:bg-muted"
          >
            ?
          </button>
        )}
      </div>

      {game.openingName && (
        <p className="mb-4 text-sm text-muted-foreground">{game.eco ? `[${game.eco}] ` : ""}{game.openingName}</p>
      )}
      {game.termination && <p className="mb-4 text-xs text-muted-foreground">{game.termination}</p>}

      {showGuide && <AnalysisGuide onDismiss={dismissGuide} />}

      {/* Bridge: a master game → more master games and the training ground */}
      {master && (
        <div className="mb-6 flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm">
          <span>
            {hasAnalysis
              ? "Step through the game: each move is shown next to the engine's choice, and the coach explains any move you select."
              : "The engine is still analyzing this game. You can step through the moves meanwhile; the engine's view and the coach appear when it is done."}
          </span>
          <Link to="/training?tab=master" className={cn(buttonVariants({ variant: "secondary", size: "md" }), "ml-auto")}>
            More master games →
          </Link>
        </div>
      )}

      {/* Bridge: review it yourself first (ADR 0036) */}
      {hasAnalysis && ownGame && !selfMode && (
        <div className="mb-3 flex flex-wrap items-center gap-3 rounded-lg border border-primary/30 p-3 text-sm">
          {attempt ? (
            <span>You reviewed this game yourself and found {attempt.found} of {attempt.total} turning points.</span>
          ) : (
            <span>Try first: find the turning points yourself before you look at the engine.</span>
          )}
          <button type="button" onClick={() => setSelfMode(true)}
            className={cn(buttonVariants({ variant: attempt ? "secondary" : "primary", size: "md" }), "ml-auto")}>
            {attempt ? "See your review" : "Review it yourself"}
          </button>
        </div>
      )}

      {/* Bridge: the move that lost or drew it → play the position out again (ADR 0037 §3) */}
      {hasAnalysis && ownGame && !hideEngine && decisive && id && (
        <div className="mb-3 flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm">
          <span>
            {decisive.playerWinPctBefore >= CONVERSION_WIN_PCT
              ? `You were winning before ${decisive.san}. Can you convert it now?`
              : `${decisive.san} lost a playable position. Can you hold it now?`}
          </span>
          <Link to={playLink(gamePositionKey(id, decisive.ply))}
            className={cn(buttonVariants({ variant: "secondary", size: "md" }), "ml-auto")}>
            {decisive.playerWinPctBefore >= CONVERSION_WIN_PCT ? "Convert it" : "Save it"} →
          </Link>
        </div>
      )}

      {/* Bridge: an opening move of your game → your repertoire (ADR 0038 §2) */}
      {hasAnalysis && ownGame && !hideEngine && id && currentMove >= 1 && currentMove <= OPENING_PLIES && (
        <div className="mb-3 flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm">
          <span>Keep this opening, up to {moveLabel(currentMove, currentMoveData?.san ?? "")}, as a line in your repertoire.</span>
          <Link to={addFromGameLink("game", game.userColor === "black" ? "black" : "white", id, currentMove)}
            className={cn(buttonVariants({ variant: "secondary", size: "md" }), "ml-auto")}>
            Add to repertoire →
          </Link>
        </div>
      )}

      {/* Bridge: a position of your game → play it on against the engine (ADR 0039 §3) */}
      {hasAnalysis && ownGame && !hideEngine && id && currentMove + 1 <= game.moves.length && (
        <div className="mb-3 flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm">
          <span>Play on from this position against the engine, as {game.userColor === "black" ? "Black" : "White"}.</span>
          <Link to={playFromGame(id, currentMove + 1)} className={cn(buttonVariants({ variant: "secondary", size: "md" }), "ml-auto")}>
            Play on from here →
          </Link>
        </div>
      )}

      {/* Bridge: Game → train this game's mistakes */}
      {hasAnalysis && !master && !hideEngine && (
        <div className="mb-6 flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm">
          {userMistakes > 0 ? (
            <>
              <span>
                You made <span className="font-semibold">{userMistakes}</span> mistake{userMistakes === 1 ? "" : "s"} in this game.
              </span>
              <Link
                to={`/sessions?game=${game.id}`}
                // Ask for the review too, so it is ready after practice (ADR 0020). Fire and forget:
                // navigation never waits on it, and repeats return the same request.
                onClick={() => requestGameReview()}
                className={cn(buttonVariants({ size: "md" }), "ml-auto")}
              >
                🎯 Train this game&apos;s mistakes
              </Link>
            </>
          ) : (
            <>
              <span className="text-muted-foreground">No mistakes to train in this game.</span>
              <Link to="/sessions" className={cn(buttonVariants({ variant: "secondary", size: "md" }), "ml-auto")}>
                Go to today&apos;s session →
              </Link>
            </>
          )}
        </div>
      )}

      <div className="flex flex-col gap-6 md:flex-row">
        {/* Board column */}
        <div ref={boardRef} className="flex-1 scroll-mt-4">
          <div className="mx-auto max-w-md">
            <Board
              fen={boardFen}
              label={`Game position after move ${currentMove} of ${totalMoves}`}
              // Typing a move works where dragging does: proposing or trying a better move.
              {...(proposing || (trying && !tryResult?.found)
                ? { onTypedMove: (uci: string) => (proposing ? onProposeDrop : onTryDrop)({ sourceSquare: uci.slice(0, 2), targetSquare: uci.slice(2, 4) }) }
                : {})}
              options={{
                boardOrientation: game.userColor === "black" ? "black" : "white",
                allowDragging: proposing || (trying && !tryResult?.found),
                onPieceDrop: proposing ? onProposeDrop : onTryDrop,
                arrows: hideEngine ? proposedArrow : bestArrow,
                showNotation: coordinates,
              }}
            />

            {/* Navigation: also ←/→ and ↑/↓ (useMoveNavigation) */}
            <div className="mt-3 flex items-center justify-center gap-1">
              {[
                { label: "First move", key: "↑", icon: "⏮", onClick: goFirst, disabled: currentMove === 0 },
                { label: "Previous move", key: "←", icon: "◀", onClick: goPrev, disabled: currentMove === 0 },
              ].map((b) => (
                <button key={b.label} onClick={b.onClick} disabled={b.disabled} aria-label={b.label} title={`${b.label} (${b.key})`}
                  className={buttonVariants({ variant: "secondary", size: "sm" })}>{b.icon}</button>
              ))}
              <span className="min-w-16 text-center text-sm tabular-nums text-muted-foreground">{currentMove} / {totalMoves}</span>
              {[
                { label: "Next move", key: "→", icon: "▶", onClick: goNext, disabled: currentMove === totalMoves },
                { label: "Last move", key: "↓", icon: "⏭", onClick: goLast, disabled: currentMove === totalMoves },
              ].map((b) => (
                <button key={b.label} onClick={b.onClick} disabled={b.disabled} aria-label={b.label} title={`${b.label} (${b.key})`}
                  className={buttonVariants({ variant: "secondary", size: "sm" })}>{b.icon}</button>
              ))}
            </div>
            <p className="mt-1 text-center text-xs text-muted-foreground">Use ← → to step through moves, ↑ ↓ for the first and last.</p>
            {userMistakes > 0 && !hideEngine && (
              <div className="mt-2 flex justify-center gap-2">
                <button type="button" disabled={prevMistake == null} onClick={() => prevMistake != null && setCurrentMove(prevMistake)}
                  className={buttonVariants({ variant: "ghost", size: "sm" })}>◀ Previous mistake</button>
                <button type="button" disabled={nextMistake == null} onClick={() => nextMistake != null && setCurrentMove(nextMistake)}
                  className={buttonVariants({ variant: "ghost", size: "sm" })}>Next mistake ▶</button>
              </div>
            )}

            {(showBest || trying) && currentMoveData && (
              <p className="mt-2 text-center text-xs text-muted-foreground">
                The board shows the position before {moveLabel(currentMoveData.ply, currentMoveData.san)}.
              </p>
            )}

            {trying && currentMoveData && (
              <div role="status" className="mt-3 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm dark:border-blue-900 dark:bg-blue-950/40">
                {tryResult == null && <p>Drag a piece: find a better move than {currentMoveData.san}.</p>}
                {tryResult?.found && <p className="font-medium text-green-700 dark:text-green-400">That&apos;s the engine&apos;s move.</p>}
                {tryResult && !tryResult.found && <p>Not the engine&apos;s choice. Try another move, or show the best move.</p>}
                <div className="mt-2 flex gap-2">
                  {!tryResult?.found && (
                    <button type="button" onClick={() => { setTryFor(null); setBestShownFor(currentMove); }}
                      className={buttonVariants({ variant: "secondary", size: "sm" })}>Show best move</button>
                  )}
                  <button type="button" onClick={() => setTryFor(null)}
                    className={buttonVariants({ variant: "ghost", size: "sm" })}>Back to the game</button>
                </div>
              </div>
            )}

            {/* The selected move next to the engine's view (Phase 10b, 2.3) */}
            {hideEngine && game.moves && (
              <SelfReviewPanel
                moves={game.moves}
                currentMove={currentMove}
                userColor={game.userColor}
                marks={marks}
                proposingFor={proposingFor}
                onToggleMark={toggleMark}
                onPropose={setProposingFor}
                onShow={setCurrentMove}
                onSubmit={() => submitReview.mutate(marks, { onSuccess: () => { setMarks([]); setProposingFor(null); } })}
                onCancel={() => { setMarks([]); setProposingFor(null); setSelfMode(false); }}
                submitting={submitReview.isPending}
                error={submitReview.isError ? submitReview.error.message : null}
              />
            )}
            {selfMode && attempt && id && (
              <>
                <SelfReviewReveal gameId={id} review={attempt} onShow={setCurrentMove} />
                <button type="button" onClick={() => setSelfMode(false)} className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "mt-2")}>
                  Close your review
                </button>
              </>
            )}

            {currentMoveData && fenBefore && !trying && !hideEngine && (
              <MoveInsight
                move={currentMoveData}
                fenBefore={fenBefore}
                isPlayers={isPlayersMove}
                moverName={moverName}
                showBest={showBest}
                onToggleBest={() => setBestShownFor(showBest ? null : currentMove)}
                onTryBetter={startTry}
              />
            )}
            {ownGame && id && isPlayersMove && currentMoveData?.bestUci && !trying && !hideEngine && (
              <DrillButton key={currentMove} gameId={id} ply={currentMove} className="mt-2" />
            )}

            {/* Ask the coach about the selected move (ADR 0022) */}
            {hasAnalysis && currentMoveData && !hideEngine && (
              <CoachPanel
                key={currentMove}
                className="mt-4"
                context={{ gameId: game.id, ply: currentMove }}
                subject={`About ${moveLabel(currentMoveData.ply, currentMoveData.san)}${isPlayersMove ? " (your move)" : moverName ? ` (${moverName})` : ""}`}
                suggestions={[...(isError ? COACH.MOVE_SUGGESTIONS : COACH.GOOD_MOVE_SUGGESTIONS)]}
              />
            )}
            {hasAnalysis && currentMove === 0 && !hideEngine && (
              <div className="mt-4 rounded-lg border p-4 text-sm">
                <p className="text-muted-foreground">Select a move to see the engine&apos;s view and ask the coach about it.</p>
                {mistakePlies.length > 0 && (
                  <button type="button" onClick={() => setCurrentMove(mistakePlies[0])}
                    className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "mt-2")}>
                    Go to your first mistake →
                  </button>
                )}
              </div>
            )}

            {/* Theme selector */}
            <div className="mt-4 flex justify-center border-t pt-3">
              <ThemeSelector />
            </div>
          </div>
        </div>

        {/* Right column: eval chart + move list + review */}
        <div className="md:w-72">
          {/* Eval chart (only when analysis is done) */}
          {hasAnalysis && !hideEngine && <EvalChart moves={game.moves} highlightPlies={game.turningPoints?.points.map((p) => p.ply)} />}
          {hasAnalysis && !hideEngine && game.turningPoints && (
            <TurningPointsList points={game.turningPoints.points} currentPly={currentMove} onShow={showMoveOnBoard} />
          )}

          {/* Move list */}
          <h2 className="mb-2 mt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Moves</h2>
          <div className="max-h-[50vh] overflow-y-auto rounded-lg border">
            {hasAnalysis ? (
              movePairs.map((pair) => {
                const whiteIdx = pair.white?.ply ?? 0;
                const blackIdx = pair.black?.ply ?? 0;
                return (
                  <div key={pair.num} className="flex border-b last:border-0">
                    <span className="w-8 py-1.5 px-2 text-xs text-muted-foreground">{pair.num}.</span>
                    <button
                      onClick={() => setCurrentMove(whiteIdx)}
                      className={`flex-1 py-1.5 px-2 text-left text-sm transition hover:bg-muted ${
                        currentMove === whiteIdx ? "bg-primary/10 font-medium" : ""
                      } ${pair.white?.isMistake && !hideEngine ? "text-red-700 dark:text-red-400" : ""}`}
                    >
                      {pair.white?.san}{pair.white && !hideEngine && <MoveBadge classification={pair.white.classification} />}
                      {pair.white && hideEngine && marks.some((m) => m.ply === whiteIdx) && <span aria-label="marked" className="ml-1 text-primary">★</span>}
                    </button>
                    <button
                      onClick={() => pair.black && setCurrentMove(blackIdx)}
                      className={`flex-1 py-1.5 px-2 text-left text-sm transition hover:bg-muted ${
                        currentMove === blackIdx ? "bg-primary/10 font-medium" : ""
                      } ${pair.black?.isMistake && !hideEngine ? "text-red-700 dark:text-red-400" : ""}`}
                    >
                      {pair.black?.san}{pair.black && !hideEngine && <MoveBadge classification={pair.black.classification} />}
                      {pair.black && hideEngine && marks.some((m) => m.ply === blackIdx) && <span aria-label="marked" className="ml-1 text-primary">★</span>}
                    </button>
                  </div>
                );
              })
            ) : (
              movePairs.map((pair) => (
                <div key={pair.num} className="flex border-b last:border-0">
                  <span className="w-8 py-1.5 px-2 text-xs text-muted-foreground">{pair.num}.</span>
                  <button onClick={() => setCurrentMove((pair.num - 1) * 2 + 1)}
                    className={`flex-1 py-1.5 px-2 text-left text-sm transition hover:bg-muted ${currentMove === (pair.num - 1) * 2 + 1 ? "bg-primary/10 font-medium" : ""}`}>
                    {pair.white?.san ?? ""}
                  </button>
                  <button onClick={() => pair.black && setCurrentMove((pair.num - 1) * 2 + 2)}
                    className={`flex-1 py-1.5 px-2 text-left text-sm transition hover:bg-muted ${currentMove === (pair.num - 1) * 2 + 2 ? "bg-primary/10 font-medium" : ""}`}>
                    {pair.black?.san ?? ""}
                  </button>
                </div>
              ))
            )}
          </div>

        </div>
      </div>

      {/* AI review, full width below the board: reviews are about the player's own games (ADR 0024) */}
      {id && !master && !hideEngine && (
        <section className="mt-8" aria-labelledby="ai-review-title">
          <h2 id="ai-review-title" className="mb-3 flex items-center gap-2 text-lg font-semibold">
            <span aria-hidden className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-linear-to-br from-primary to-fuchsia-500 text-sm text-white">✦</span>
            AI Review
          </h2>
          <ReviewPanel key={id} gameId={id} analysisStatus={game.analysisStatus} onShowMove={showMoveOnBoard} />
        </section>
      )}
    </div>
  );
}
