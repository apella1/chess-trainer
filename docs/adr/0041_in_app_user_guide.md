# ADR 0041: In-app user guide

## Status
Accepted (2026-12-05). Requested by the owner: "a docs section in the app to guide users how to
use the app and tips to get the most of the app … separate from the technical docs", with
AGENTS.md rules so every feature is incorporated. Phase 20.

## Context
- **What users have today.** The app has 24 signed-in routes across 14 sidebar sections. Help
  is spread over empty states, "How this is made" notes and the first-login wizard (ADR 0021).
  Nothing explains the coaching loop as a whole, or how to get the most out of each part.
- **What `docs/` is for.** It is written for agents and developers building the app, so it
  cannot serve as user help.
- **What stops the guide going stale.** Only a rule and a check: a guide written once is wrong
  after the next feature.

## Decision

### 1. A guide inside the app
- **Routes.** `/guide` lists the topics by group, with a search over titles, summaries and
  keywords. `/guide/:topicId` shows one topic.
  - Both are signed-in pages in the app shell, next to the features they explain.
  - The sidebar gets **Guide** (`g` then `u`).
- **Content is code.** Topics live in `web/src/guide/` as typed data
  (`id, group, title, summary, keywords, routes, body`). The body is written with a few guide
  components: steps, tips and links.
  - No new dependency: no markdown renderer, no CMS.
  - Content is reviewed in the same diff as the feature, and the type checker catches broken
    topic references.
- **Writing.** Second person, plain words, what to do and why it helps. Each topic ends with a
  link that opens the feature (rule 12) and with **Tips** for getting the most out of it.
- **Static.** The guide makes no API calls, so it loads even when the API or worker is down.

### 2. Help from every page
- **The help link.** The app header shows a "How this page works" link to the topic whose
  `routes` cover the current path. It is in the header, not `PageShell`, because most pages
  draw their own title.
- **Matching.** Route patterns use the router's syntax (`/games/:id`); the most specific pattern
  wins.

### 3. Keeping it current
- **The check.** A Vitest test reads `App.tsx` and fails when a signed-in route has no guide
  topic. It also checks that every topic's routes exist, and that every sidebar section is
  covered.
- **The rule.** AGENTS.md gains a binding rule: a change that adds or changes something users
  see updates the guide in the same change. Phase files gain a **User guide** section. The
  phase report says what changed in the guide.
- **Ownership.** `web/src/guide/` owns "how to use a feature", in the AGENTS.md table of owning
  docs.

## Rationale
- **Inside the app.** Help sits next to the thing it explains, and the per-page link is one
  click away. A separate site would drift.
- **Typed content over markdown.** Topics link to routes with the router, reuse the app's
  components and styles, and break the build when a link target moves. The cost is that content
  is edited in TSX, which is acceptable for a project where the same people write features and
  the guide.
- **A mechanical check.** Rules alone are forgotten; a failing test is not.

## Consequences
- **One more route and nav item.** `/guide` and `/guide/:topicId`, and the Guide nav item
  (`u`). No API, table, env var or dependency change.
- **Every route needs a topic.** A feature with a route cannot merge without one.
- **The guide describes behaviour,** not implementation. Thresholds and model details stay in
  `docs/`, and the guide links to in-app "How this is made" notes where they exist.
