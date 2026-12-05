import type { ReactNode } from "react";

/** The guide's groups, in the order the index shows them. */
export const GUIDE_GROUPS = [
  "Getting started",
  "Daily training",
  "Your games",
  "Study",
  "Openings",
  "Play",
  "Progress",
  "Account and help",
] as const;
export type GuideGroup = (typeof GUIDE_GROUPS)[number];

/** One guide topic (ADR 0041). Content is for users: no implementation details (AGENTS.md rule 16). */
export interface GuideTopic {
  /** The URL segment: /guide/<id>. */
  id: string;
  group: GuideGroup;
  title: string;
  /** One sentence, shown in the index and search. */
  summary: string;
  /** Extra words people might search for. */
  keywords: string[];
  /** The app routes this topic explains, in the router's syntax (`/games/:id`). */
  routes: string[];
  /** Where "Open …" at the end of the topic goes, and its label. */
  open?: { to: string; label: string };
  body: () => ReactNode;
}
