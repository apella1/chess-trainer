import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Lightbulb } from "lucide-react";

/** Building blocks for guide topics, so every topic reads the same way. */

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export function P({ children }: { children: ReactNode }) {
  return <p className="leading-relaxed">{children}</p>;
}

export function Steps({ children }: { children: ReactNode }) {
  return <ol className="list-decimal space-y-1 pl-6 leading-relaxed">{children}</ol>;
}

export function List({ children }: { children: ReactNode }) {
  return <ul className="list-disc space-y-1 pl-6 leading-relaxed">{children}</ul>;
}

/** A label exactly as the app shows it. */
export function UI({ children }: { children: ReactNode }) {
  return <strong className="font-semibold">{children}</strong>;
}

export function Keys({ keys }: { keys: string[] }) {
  return (
    <span className="whitespace-nowrap">
      {keys.map((k, i) => (
        <span key={k}>
          {i > 0 && " then "}
          <kbd className="rounded border bg-muted px-1.5 font-mono text-xs">{k}</kbd>
        </span>
      ))}
    </span>
  );
}

/** A link into the app or to another topic. */
export function To({ to, children }: { to: string; children: ReactNode }) {
  return <Link to={to} className="font-medium underline underline-offset-2">{children}</Link>;
}

export function Tips({ children }: { children: ReactNode }) {
  return (
    <aside aria-label="Tips" className="rounded-lg border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/30">
      <h2 className="mb-2 flex items-center gap-2 font-semibold">
        <Lightbulb size={16} aria-hidden /> Tips
      </h2>
      <ul className="list-disc space-y-1 pl-6 leading-relaxed">{children}</ul>
    </aside>
  );
}
