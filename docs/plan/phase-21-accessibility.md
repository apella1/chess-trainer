# Phase 21: Accessibility (WCAG 2.2 AA)

**Goal:** everyone can use the app with a keyboard, a screen reader, zoom, high contrast or
reduced motion, and it stays that way.
**Depends on:** Phase 20 (the guide documents it).
**Status:** in progress (ADR 0042).

## Deliverables
- **Web:**
  - per-page titles;
  - a skip link, and the focused element kept clear of the sticky header;
  - **Type your move** and **Position in words** on every board, with moves announced;
  - chart text alternatives;
  - clock announcements;
  - reduced motion.
- **Tests:**
  - axe-core after every test, on whatever it rendered (`test/setup.ts`);
  - the theme contrast test;
  - unit tests for `boardText`, `MoveInput` and the titles.
- **Process:** AGENTS.md rule 17 and a UI checklist in §3.3.

## Out of scope
- A screen-reader-first board mode with focusable squares.
- WCAG AAA.
- Audits with real assistive-technology users.

## Contract changes
- None in the API or schema. Dev dependency `axe-core` (ADR 0042).

## Tests
- `test/a11y.ts`: axe after every test (`checkRenderedDom`), `expectAccessible` mid-test.
- `lib/contrast.test.ts`: every token pair, light and dark.
- `components/Board.test.tsx`: the named board, piece labels, typing, announcements, decorative.
- `components/ChartData.test.tsx`: the chart's name and its table.
- `lib/play.test.ts`: the low-time announcements.
- `lib/boardText.test.ts`: positions in words.
- `components/MoveInput.test.tsx`: SAN, UCI, illegal and ambiguous moves.
- `lib/pageTitles.test.ts`: every signed-in route has a title.

## User guide
- "Keyboard shortcuts and navigation" became **Keyboard and accessibility**: typed moves,
  the position in words, the skip link, reduced motion.

## Demo
1. Press Tab on any page: **Skip to main content** appears first; Enter moves focus to the page.
2. In **Train**, type `Nf3` (or the right move) in **Type your move**; open **Position in
   words** to hear the board.
3. Set the system to reduce motion: spinners and pieces stop animating.

## Acceptance checks
- [ ] Every page test passes axe (no violations) and every route has its own title.
- [ ] Every interactive board can be played by typing a move; every board can be read as text.
- [ ] The theme meets 4.5:1 for text and 3:1 for focus indicators, light and dark.
- [ ] Charts have text alternatives; clocks announce low time; reduced motion is honoured.
- [ ] AGENTS.md rule 17; the guide topic; `make test`, `make lint`, a cold start, deployed.
