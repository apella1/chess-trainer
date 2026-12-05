import { useState } from "react";
import MoveBoard from "@/components/MoveBoard";
import LinePreviewPanel from "@/components/repertoire/LinePreviewPanel";
import { buttonVariants } from "@/components/ui/buttonVariants";
import { useCourse, useCourses } from "@/hooks/useTraining";
import { fenAfter, movetext } from "@/lib/repertoire";
import { cn } from "@/lib/utils";
import type { LineRequest, RepertoireColor } from "@/types/repertoire";

const SELECT = "rounded-md border bg-background px-2 py-1 text-sm";
const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

/** The lines of one course; mounted only once a course is chosen. */
function CourseLines({ color, courseId }: { color: RepertoireColor; courseId: string }) {
  const course = useCourse(courseId);
  const [pick, setPick] = useState("");
  const [request, setRequest] = useState<LineRequest | null>(null);
  if (course.isPending) return <p className="animate-pulse text-sm text-muted-foreground">Loading the lines…</p>;
  if (course.isError) return <p role="alert" className="text-sm text-red-700 dark:text-red-400">Could not load the course: {course.error.message}</p>;
  const lines = course.data.steps.flatMap((s) => s.lines.map((l) => ({ value: `${s.id}|${l.id}`, label: `${s.title}: ${l.name}`, moves: l.moves })));
  const chosen = lines.find((l) => l.value === pick);
  return (
    <div className="space-y-3">
      <label className="flex items-center gap-2 text-sm">
        Line
        <select className={SELECT} value={pick} onChange={(e) => { setPick(e.target.value); setRequest(null); }}>
          <option value="">Choose…</option>
          {lines.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
        </select>
      </label>
      {chosen && !request && (
        <div className="text-sm">
          <p className="font-mono">{chosen.moves}</p>
          <button type="button" className={cn(buttonVariants({ size: "sm" }), "mt-2")}
            onClick={() => {
              const [stepId, lineId] = chosen.value.split("|");
              setRequest({ color, source: "course", courseId, stepId, lineId });
            }}>
            Check this line
          </button>
        </div>
      )}
      {request && <LinePreviewPanel request={request} onSaved={() => { setRequest(null); setPick(""); }} onCancel={() => setRequest(null)} />}
    </div>
  );
}

function FromCourse({ color }: { color: RepertoireColor }) {
  const courses = useCourses();
  const [courseId, setCourseId] = useState("");
  if (courses.isPending) return <p className="animate-pulse text-sm text-muted-foreground">Loading the courses…</p>;
  if (courses.isError) return <p role="alert" className="text-sm text-red-700 dark:text-red-400">Could not load the courses: {courses.error.message}</p>;
  return (
    <div className="space-y-3">
      <label className="flex items-center gap-2 text-sm">
        Course
        <select className={SELECT} value={courseId} onChange={(e) => setCourseId(e.target.value)}>
          <option value="">Choose…</option>
          {courses.data.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
        </select>
      </label>
      {courseId && <CourseLines key={courseId} color={color} courseId={courseId} />}
    </div>
  );
}

function OnTheBoard({ color }: { color: RepertoireColor }) {
  const [moves, setMoves] = useState<{ uci: string; san: string }[]>([]);
  const [request, setRequest] = useState<LineRequest | null>(null);
  const fen = fenAfter(moves.map((m) => m.uci)) ?? START_FEN;
  return (
    <div className="flex flex-col gap-4 md:flex-row">
      <div className="w-full md:max-w-[360px]">
        <MoveBoard fen={fen} orientation={color} label="Line being added" disabled={request != null} onMove={(m) => setMoves((ms) => [...ms, { uci: m.uci, san: m.san }])} />
      </div>
      <div className="flex-1 space-y-3 text-sm">
        <p className="text-muted-foreground">Play both sides from the start: your moves and the replies you want to prepare.</p>
        <p className="min-h-6 font-mono" aria-label="Line so far">{moves.length > 0 ? movetext(moves.map((m) => m.san)) : "No moves yet."}</p>
        {!request && (
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={moves.length === 0} className={buttonVariants({ size: "sm" })}
              onClick={() => setRequest({ color, source: "manual", moves: moves.map((m) => m.uci) })}>
              Check this line
            </button>
            <button type="button" disabled={moves.length === 0} className={buttonVariants({ size: "sm", variant: "secondary" })}
              onClick={() => setMoves((ms) => ms.slice(0, -1))}>
              Take back
            </button>
            <button type="button" disabled={moves.length === 0} className={buttonVariants({ size: "sm", variant: "ghost" })} onClick={() => setMoves([])}>
              Clear
            </button>
          </div>
        )}
        {request && <LinePreviewPanel request={request} onSaved={() => { setRequest(null); setMoves([]); }} onCancel={() => setRequest(null)} />}
      </div>
    </div>
  );
}

/** Adding a line to the repertoire: from a course line, or played on the board. */
export default function AddLine({ color }: { color: RepertoireColor }) {
  const [mode, setMode] = useState<"course" | "board">("course");
  return (
    <section aria-labelledby="add-line" className="rounded-lg border p-4">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h3 id="add-line" className="font-semibold">Add a line</h3>
        <div role="group" aria-label="Add from" className="flex gap-1">
          {(["course", "board"] as const).map((m) => (
            <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)}
              className={buttonVariants({ size: "sm", variant: mode === m ? "primary" : "ghost" })}>
              {m === "course" ? "From a course" : "On the board"}
            </button>
          ))}
        </div>
      </div>
      {mode === "course" ? <FromCourse color={color} /> : <OnTheBoard color={color} />}
    </section>
  );
}
