import { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { APP, ATTRIBUTION, LINKS, PRIVACY } from "@/lib/brand";

/**
 * Public licenses and privacy page (ADR 0019). Static: no API calls (AGENTS rule 15). The full,
 * versioned list lives in THIRD_PARTY_NOTICES.md; this page names the components whose licenses
 * carry obligations and links to the rest.
 */
const GROUPS: { title: string; rows: [string, string, string][] }[] = [
  {
    title: "Chess engine and chess logic",
    rows: [
      ["Stockfish 17", "GPL-3.0-or-later", "https://github.com/official-stockfish/Stockfish"],
      ["Stockfish NNUE networks", "CC0-1.0", "https://tests.stockfishchess.org/nns"],
      ["python-chess", "GPL-3.0-or-later", "https://github.com/niklasf/python-chess"],
      ["Lichess chess-openings", "CC0-1.0", "https://github.com/lichess-org/chess-openings"],
      ["Lichess puzzle database (supplementary puzzles)", "CC0-1.0", "https://database.lichess.org/#puzzles"],
      ["Master game scores, 1851–1907", "Public domain", LINKS.notices],
      ["chess.js", "BSD-2-Clause", "https://github.com/jhlywa/chess.js"],
      ["react-chessboard", "MIT", "https://github.com/Clariity/react-chessboard"],
    ],
  },
  {
    title: "Server and database",
    rows: [
      ["Spring Boot, Spring Framework, Spring Security, Spring Session", "Apache-2.0", "https://spring.io/projects"],
      ["Hibernate ORM, Flyway, Jackson, Kotlin", "Apache-2.0", LINKS.notices],
      ["PostgreSQL JDBC driver", "BSD-2-Clause", "https://github.com/pgjdbc/pgjdbc"],
      ["psycopg 3", "LGPL-3.0-only", "https://psycopg.org/"],
      ["PostgreSQL", "PostgreSQL License", "https://www.postgresql.org/"],
    ],
  },
  {
    title: "Web app",
    rows: [
      ["React, React Router, TanStack Query, Redux Toolkit, Recharts, Tailwind CSS", "MIT", LINKS.notices],
      ["Lucide icons, d3 modules", "ISC", LINKS.notices],
    ],
  },
  {
    title: "Local AI",
    rows: [
      ["Ollama", "MIT", "https://github.com/ollama/ollama"],
      ["Qwen3 model weights (default)", "Apache-2.0", "https://ollama.com/library/qwen3"],
    ],
  },
];

export default function LicensesPage() {
  const { hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);

  return (
    <div className="mx-auto max-w-3xl space-y-10 px-4 py-10">
      <header className="space-y-2">
        <h1 className="text-3xl font-bold tracking-tight">Licenses and privacy</h1>
        <p className="text-muted-foreground">
          {APP.name} is free software: you can redistribute it and modify it under the terms of the{" "}
          <a href={LINKS.license} className="underline underline-offset-2">
            GNU General Public License v3.0
          </a>{" "}
          or any later version. It comes with no warranty.
        </p>
        <p className="text-muted-foreground">
          The complete list, with versions, is in{" "}
          <a href={LINKS.notices} className="underline underline-offset-2">
            THIRD_PARTY_NOTICES.md
          </a>
          . Source code:{" "}
          <a href={LINKS.repository} className="underline underline-offset-2">
            {LINKS.repository.replace("https://", "")}
          </a>
          .
        </p>
      </header>

      {GROUPS.map((g) => (
        <section key={g.title} className="space-y-3">
          <h2 className="text-lg font-semibold">{g.title}</h2>
          <ul className="divide-y rounded-lg border">
            {g.rows.map(([name, license, url]) => (
              <li key={name} className="flex flex-col gap-1 px-3 py-2.5 text-sm sm:flex-row sm:items-center sm:justify-between">
                <a href={url} className="font-medium underline-offset-2 hover:underline">
                  {name}
                </a>
                <span className="text-muted-foreground">{license}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <section className="space-y-2 text-sm text-muted-foreground">
        <p>
          {ATTRIBUTION.engines} are licensed under the {ATTRIBUTION.license}. Their source code is available at the
          links above; Stockfish is also available as the Debian source package <code>stockfish</code>.{" "}
          {ATTRIBUTION.data}
        </p>
      </section>

      <section id="privacy" className="scroll-mt-6 space-y-3">
        <h2 className="text-lg font-semibold">Privacy</h2>
        <ul className="list-disc space-y-2 pl-5 text-sm text-muted-foreground">
          {PRIVACY.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </section>

      <p className="text-sm">
        <Link to="/" className="underline underline-offset-2">
          ← Back to {APP.name}
        </Link>
      </p>
    </div>
  );
}
