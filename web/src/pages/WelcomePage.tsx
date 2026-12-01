import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { startSync } from "@/api/sync";
import PageShell from "@/components/PageShell";
import Showcase from "@/components/landing/Showcase";
import DemoPuzzle from "@/components/landing/DemoPuzzle";
import { Button } from "@/components/ui/Button";
import { ONBOARDING_KEY, useCompleteOnboarding, useOnboarding } from "@/hooks/useOnboarding";
import { useGameReviewRequest, useRequestReview } from "@/hooks/useReviewRequests";
import { setActiveSyncId } from "@/lib/activeSync";
import { WELCOME } from "@/lib/brand";
import { describeRequest, formatEstimate, isOpen } from "@/lib/reviewRequests";
import { cn } from "@/lib/utils";
import type { InstructiveGame, Onboarding } from "@/types/onboarding";

type StepState = "waiting" | "active" | "done";

function Step({ state, title, detail }: { state: StepState; title: string; detail?: string }) {
  return (
    <li className="flex items-start gap-3" aria-current={state === "active" ? "step" : undefined}>
      <span
        className={cn(
          "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-xs",
          state === "done" && "border-primary bg-primary text-primary-foreground",
          state === "active" && "border-primary",
          state === "waiting" && "border-muted-foreground/40",
        )}
        aria-hidden="true"
      >
        {state === "done" ? <Check className="h-3 w-3" /> : state === "active" ? <span className="h-2 w-2 animate-pulse rounded-full bg-primary" /> : null}
      </span>
      <div>
        <p className={cn("text-sm font-medium", state === "waiting" && "text-muted-foreground")}>{title}</p>
        {detail && <p className="text-xs text-muted-foreground">{detail}</p>}
      </div>
    </li>
  );
}

function Explainer() {
  return (
    <section aria-labelledby="how-it-works" className="rounded-lg border p-4">
      <h2 id="how-it-works" className="mb-3 text-sm font-semibold">How it works</h2>
      <ol className="grid gap-3 sm:grid-cols-4">
        {WELCOME.explainer.map((s, i) => (
          <li key={s.title} className="text-sm">
            <p className="font-medium">{i + 1}. {s.title}</p>
            <p className="text-xs text-muted-foreground">{s.body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Sample() {
  return (
    <section aria-labelledby="sample" className="space-y-4">
      <h2 id="sample" className="text-sm font-semibold">A sample game</h2>
      <p className="text-sm text-muted-foreground">
        Sample data, not yours: this is what a review and a puzzle look like once your own games are in.
      </p>
      <Showcase />
      <div className="max-w-md">
        <DemoPuzzle signedIn />
      </div>
    </section>
  );
}

const playedOn = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : "";

/** The first review (Phase 9c's request flow, requested once) and the way to the first puzzle. */
function FirstValue({ game, onGo }: { game: InstructiveGame; onGo: (to: string) => void }) {
  const request = useGameReviewRequest(game.id);
  const ask = useRequestReview(game.id);
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    ask.mutate();
  }, [ask]);

  const reviewExists = ask.data?.status === "EXISTS";
  const reviewState: StepState = reviewExists || (request && !isOpen(request)) ? "done" : "active";
  const reviewDetail = reviewExists ? "Review ready" : request ? describeRequest(request) : ask.isError ? "The review could not be requested" : "Requesting…";
  const move = Math.ceil(game.ply / 2);

  return (
    <>
      <Step state={reviewState} title="Writing your first review" detail={reviewDetail} />
      <li className="list-none rounded-lg border bg-muted/40 p-4">
        <p className="text-sm font-medium">
          Your most instructive game: vs {game.opponent ?? "your opponent"}{game.playedAt ? `, ${playedOn(game.playedAt)}` : ""}
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          Move {move} was your biggest mistake. See it on the board, read the review, then solve the puzzle made from it.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button onClick={() => onGo(`/games/${game.id}?ply=${game.ply}`)}>See the mistake</Button>
          {game.hasPuzzle ? (
            <Button variant="secondary" onClick={() => onGo(`/sessions?game=${game.id}`)}>Solve your first puzzle</Button>
          ) : (
            <p className="self-center text-xs text-muted-foreground">Your puzzle is being prepared…</p>
          )}
        </div>
      </li>
    </>
  );
}

function Progress({ data, onGo }: { data: Onboarding; onGo: (to: string) => void }) {
  const { stage, firstPass, games } = data;
  const fetchState: StepState = games > 0 ? "done" : "active";
  const analyzeState: StepState = stage === "READY" ? "done" : stage === "ANALYZING" ? "active" : "waiting";
  const analyzeDetail =
    stage === "ANALYZING" && firstPass.total > 0
      ? `${firstPass.done} of ${firstPass.total} done${firstPass.estimateSeconds != null ? `, ${formatEstimate(firstPass.estimateSeconds)} left` : ""}`
      : stage === "ANALYZING"
        ? "Analyzing your games"
        : undefined;
  return (
    <ol className="space-y-4" aria-label="Progress">
      <Step
        state={fetchState}
        title={`Fetching your games from chess.com (${data.username})`}
        detail={games > 0 ? `${games} game${games === 1 ? "" : "s"} so far${data.syncing ? ", older ones still coming" : ""}` : "This takes a few seconds"}
      />
      <Step
        state={analyzeState}
        title={firstPass.total > 0 ? `Analyzing your ${firstPass.total} most recent games` : "Analyzing your games"}
        detail={analyzeDetail ?? "Quick first pass; the full analysis follows in the background"}
      />
      {stage === "READY" && data.game ? (
        <FirstValue game={data.game} onGo={onGo} />
      ) : (
        <Step state="waiting" title="Writing your first review" />
      )}
    </ol>
  );
}

export default function WelcomePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const onboarding = useOnboarding();
  const complete = useCompleteOnboarding();
  const [showSample, setShowSample] = useState(false);
  const [checking, setChecking] = useState(false);

  // Finishing (any way forward) marks the account onboarded first, so the home page does not
  // send the player back here.
  const go = (to: string) => complete.mutate(undefined, { onSuccess: () => navigate(to) });

  const checkAgain = (username: string) => {
    setChecking(true);
    startSync(username)
      .then((res) => setActiveSyncId(res.syncId))
      .catch(() => undefined)
      .finally(() => {
        setChecking(false);
        queryClient.invalidateQueries({ queryKey: ONBOARDING_KEY });
      });
  };

  const skip = (
    <Button variant="ghost" size="sm" onClick={() => go("/sessions")} disabled={complete.isPending}>
      Skip for now
    </Button>
  );

  let body: React.ReactNode;
  if (onboarding.isPending) {
    body = <p className="text-sm text-muted-foreground animate-pulse">Loading…</p>;
  } else if (onboarding.isError) {
    body = (
      <div role="alert" className="rounded-lg border p-4 text-sm">
        <p className="font-medium">Could not load your progress</p>
        <Button variant="secondary" size="sm" className="mt-3" onClick={() => onboarding.refetch()}>Try again</Button>
      </div>
    );
  } else {
    const data = onboarding.data;
    if (data.stage === "NO_GAMES") {
      body = (
        <div className="rounded-lg border p-4">
          <h2 className="font-medium">No games found for {data.username}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            chess.com has no public games for this username yet, or it could not be reached. Play a game or two on
            chess.com and check again, or look around with a sample game.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button onClick={() => checkAgain(data.username)} disabled={checking}>{checking ? "Checking…" : "Check again"}</Button>
            <Button variant="secondary" onClick={() => setShowSample(true)}>Explore a sample game</Button>
          </div>
        </div>
      );
    } else if (data.stage === "NO_MISTAKES") {
      body = (
        <div className="rounded-lg border p-4">
          <h2 className="font-medium">No mistakes to train on yet</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Your analyzed games have no mistake big enough to learn from. That is good news; more games will turn up
            patterns. Meanwhile, browse your games or look around with a sample game.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button onClick={() => go("/games")}>Browse your games</Button>
            <Button variant="secondary" onClick={() => setShowSample(true)}>Explore a sample game</Button>
          </div>
        </div>
      );
    } else {
      body = <Progress data={data} onGo={go} />;
    }
  }

  return (
    <PageShell title={WELCOME.title} subtitle={WELCOME.subtitle} actions={skip} maxWidth="lg">
      <div className="space-y-6">
        {body}
        {complete.isError && <p role="alert" className="text-sm text-destructive">Could not save your progress. Try again.</p>}
        <Explainer />
        {showSample && <Sample />}
      </div>
    </PageShell>
  );
}
