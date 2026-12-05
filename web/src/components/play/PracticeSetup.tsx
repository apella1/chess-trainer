import { useState } from "react";
import { Link } from "react-router-dom";
import { buttonVariants } from "@/components/ui/buttonVariants";
import { useEndgames } from "@/hooks/useEndgames";
import { useRepertoire } from "@/hooks/useRepertoire";
import { useCourse, useCourses } from "@/hooks/useTraining";
import { useStartPractice } from "@/hooks/usePlay";
import { START_LABEL } from "@/lib/play";
import { movetext, pathSan } from "@/lib/repertoire";
import { cn } from "@/lib/utils";
import type { PlayColor, PracticeOverview, StartKind, StartPractice } from "@/types/play";

const SELECT = "rounded-md border bg-background px-2 py-1 text-sm";

/** A start chosen elsewhere (a link from the repertoire, an endgame or a game), from the URL. */
export interface LinkedStart {
  kind: StartKind;
  label: string;
  fields: Partial<StartPractice>;
}

function ColorPick({ color, onChange }: { color: PlayColor; onChange: (c: PlayColor) => void }) {
  return (
    <div role="group" aria-label="Your colour" className="flex gap-1">
      {(["white", "black"] as const).map((c) => (
        <button key={c} type="button" aria-pressed={color === c} onClick={() => onChange(c)}
          className={buttonVariants({ size: "sm", variant: color === c ? "secondary" : "ghost" })}>
          {c === "white" ? "White" : "Black"}
        </button>
      ))}
    </div>
  );
}

function RepertoirePick({ color, value, onChange }: { color: PlayColor; value: string; onChange: (id: string) => void }) {
  const repertoire = useRepertoire(color);
  if (repertoire.isPending) return <p className="text-sm text-muted-foreground">Loading your repertoire…</p>;
  if (repertoire.isError) return <p role="alert" className="text-sm text-red-700 dark:text-red-400">{repertoire.error.message}</p>;
  const moves = repertoire.data.moves.filter((m) => m.by === "player");
  if (moves.length === 0) {
    return (
      <p className="text-sm">
        No lines as {color} yet. <Link to={`/repertoire?color=${color}`} className="underline underline-offset-2">Build your repertoire</Link> first.
      </p>
    );
  }
  return (
    <label className="flex items-center gap-2 text-sm">
      Play from after
      <select className={SELECT} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Choose…</option>
        {moves.map((m) => <option key={m.id} value={m.id}>{movetext(pathSan([...m.path, m.uci]))}</option>)}
      </select>
    </label>
  );
}

function CourseLinePick({ courseId, value, onChange }: { courseId: string; value: string; onChange: (v: string) => void }) {
  const course = useCourse(courseId);
  if (course.isPending) return <p className="text-sm text-muted-foreground">Loading the lines…</p>;
  if (course.isError) return <p role="alert" className="text-sm text-red-700 dark:text-red-400">{course.error.message}</p>;
  return (
    <label className="flex items-center gap-2 text-sm">
      Line
      <select className={SELECT} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Choose…</option>
        {course.data.steps.flatMap((s) => s.lines.map((l) => (
          <option key={`${s.id}|${l.id}`} value={`${s.id}|${l.id}`}>{s.title}: {l.name}</option>
        )))}
      </select>
    </label>
  );
}

function CoursePick({ courseId, line, onCourse, onLine }: { courseId: string; line: string; onCourse: (id: string) => void; onLine: (v: string) => void }) {
  const courses = useCourses();
  if (courses.isPending) return <p className="text-sm text-muted-foreground">Loading the courses…</p>;
  if (courses.isError) return <p role="alert" className="text-sm text-red-700 dark:text-red-400">{courses.error.message}</p>;
  return (
    <div className="flex flex-wrap gap-3">
      <label className="flex items-center gap-2 text-sm">
        Course
        <select className={SELECT} value={courseId} onChange={(e) => onCourse(e.target.value)}>
          <option value="">Choose…</option>
          {courses.data.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
        </select>
      </label>
      {courseId && <CourseLinePick key={courseId} courseId={courseId} value={line} onChange={onLine} />}
    </div>
  );
}

function EndgamePick({ value, onChange }: { value: string; onChange: (key: string) => void }) {
  const endgames = useEndgames();
  if (endgames.isPending) return <p className="text-sm text-muted-foreground">Loading the endgames…</p>;
  if (endgames.isError) return <p role="alert" className="text-sm text-red-700 dark:text-red-400">{endgames.error.message}</p>;
  return (
    <label className="flex items-center gap-2 text-sm">
      Position
      <select className={SELECT} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Choose…</option>
        {endgames.data.lessons.flatMap((l) => l.positions.map((p) => <option key={p.key} value={p.key}>{l.title}: {p.title}</option>))}
      </select>
    </label>
  );
}

/** Level, time control, blunder check and the start (ADR 0039 §3). */
export default function PracticeSetup({ overview, linked, linkedTimeControl, onStarted }: {
  overview: PracticeOverview; linked: LinkedStart | null; linkedTimeControl: string | null; onStarted: (id: string) => void;
}) {
  const start = useStartPractice();
  const [level, setLevel] = useState(overview.defaultLevel);
  // A link may choose the time control (`?tc=600+5`, from the daily plan).
  const [timeControl, setTimeControl] = useState(
    linkedTimeControl && overview.timeControls.some((tc) => tc.id === linkedTimeControl) ? linkedTimeControl : overview.defaultTimeControl,
  );
  const [blunderCheck, setBlunderCheck] = useState(false);
  const [kind, setKind] = useState<StartKind>(linked?.kind ?? "start");
  const [color, setColor] = useState<PlayColor>("white");
  const [moveId, setMoveId] = useState("");
  const [courseId, setCourseId] = useState("");
  const [line, setLine] = useState("");
  const [endgameKey, setEndgameKey] = useState("");

  const useLinked = linked != null && kind === linked.kind;
  let fields: Partial<StartPractice> | null = null;
  if (useLinked) fields = linked.fields;
  else if (kind === "start") fields = { color };
  else if (kind === "repertoire" && moveId) fields = { repertoireMoveId: moveId };
  else if (kind === "course" && courseId && line) fields = { courseId, stepId: line.split("|")[0], lineId: line.split("|")[1], color };
  else if (kind === "endgame" && endgameKey) fields = { endgameKey };

  const kinds: StartKind[] = ["start", "repertoire", "course", "endgame", ...(linked?.kind === "game" ? (["game"] as const) : [])];

  return (
    <section aria-labelledby="new-game" className="space-y-4 rounded-lg border p-4">
      <h2 id="new-game" className="font-semibold">New game</h2>
      <div className="flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2 text-sm">
          Opponent level
          <select className={SELECT} value={level} onChange={(e) => setLevel(Number(e.target.value))}>
            {overview.levels.map((l) => <option key={l} value={l}>{l}</option>)}
          </select>
        </label>
        <div role="group" aria-label="Time control" className="flex gap-1">
          {overview.timeControls.map((tc) => (
            <button key={tc.id} type="button" aria-pressed={timeControl === tc.id} onClick={() => setTimeControl(tc.id)}
              className={buttonVariants({ size: "sm", variant: timeControl === tc.id ? "secondary" : "ghost" })}>
              {tc.label}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={blunderCheck} onChange={(e) => setBlunderCheck(e.target.checked)} />
          Blunder check
        </label>
      </div>
      <p className="text-xs text-muted-foreground">
        {overview.rating != null ? `Your rating is ${overview.rating}. ` : ""}A level is a chess.com rapid rating: up to 1300
        the opponent's strength is matched to how rapid players of that rating play in your games; above 1300 it is an
        estimate. With the blunder check on, you are sometimes asked to name your opponent's threat before your move.
      </p>
      <div role="group" aria-label="Start from" className="flex flex-wrap gap-1">
        {kinds.map((k) => (
          <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}
            className={buttonVariants({ size: "sm", variant: kind === k ? "primary" : "ghost" })}>
            {START_LABEL[k]}
          </button>
        ))}
      </div>
      {useLinked ? (
        <p className="text-sm">{linked.label}</p>
      ) : (
        <div className="space-y-2">
          {(kind === "start" || kind === "course") && <ColorPick color={color} onChange={setColor} />}
          {kind === "repertoire" && (
            <div className="space-y-2">
              <ColorPick color={color} onChange={(c) => { setColor(c); setMoveId(""); }} />
              <RepertoirePick key={color} color={color} value={moveId} onChange={setMoveId} />
            </div>
          )}
          {kind === "course" && <CoursePick courseId={courseId} line={line} onCourse={(id) => { setCourseId(id); setLine(""); }} onLine={setLine} />}
          {kind === "endgame" && <EndgamePick value={endgameKey} onChange={setEndgameKey} />}
        </div>
      )}
      {start.isError && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{start.error.message}</p>}
      <button type="button" disabled={fields == null || start.isPending} className={cn(buttonVariants())}
        onClick={() => fields && start.mutate({ kind, level, timeControl, blunderCheck, ...fields }, { onSuccess: (g) => onStarted(g.id) })}>
        {start.isPending ? "Setting up…" : overview.current ? "Start a new game (abandons the current one)" : "Play"}
      </button>
    </section>
  );
}
