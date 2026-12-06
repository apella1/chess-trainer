# Phase 21: Accessibility (WCAG 2.2 AA)

**Goal:** everyone can use the app with a keyboard, a screen reader, zoom, high contrast or
reduced motion, and it stays that way.
**Depends on:** Phase 20 (the guide documents it).
**Status:** Done (2026-12-05, ADR 0042).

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

- **Follow-up from the owner (2026-12-06):** larger default text, Settings → **Text size**, no
  text under 12px; Guide, Status and Settings pinned in the sidebar, which scrolls; the header
  link reads **Help** on narrow screens (ADR 0042 §10).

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
  the position in words, move and low-time announcements, chart tables, the skip link, zoom and
  reduced motion.
- **Sessions**: the move can be dragged, clicked or typed.
- **Settings and your data**: lists the board, sound and appearance settings, including
  **Text size** (they were missing).
- **Keyboard and accessibility**: **Text size**. **Getting started**: where the guide lives.

## Demo
1. Press Tab on any page: **Skip to main content** appears first; Enter moves focus to the page.
2. In **Train**, type `Nf3` (or the right move) in **Type your move**; open **Position in
   words** to hear the board.
3. Set the system to reduce motion: spinners and pieces stop animating.

## Acceptance checks
Verified 2026-12-05 (`a112d5e`).
- [x] Every test passes axe, and every route has its own title.
  - axe runs after all 292 web tests (`test/setup.ts`); when first switched on it failed 23 tests
    (unnamed theme selects, unnamed draggable pieces), now fixed.
  - `pageTitles.test.ts` checks all routes in `App.tsx`; `AppShell.test.tsx` checks the title
    and the skip link.
- [x] Every board you can move on takes a typed move; every board can be read as text.
  - All boards go through `Board`; no file but `Board.tsx` imports `react-chessboard`'s board.
  - `Board.test.tsx` uses the real react-chessboard: the named group, piece names, typing,
    announcements, decorative thumbnails. `boardText.test.ts`, `MoveInput.test.tsx`.
- [x] The theme meets 4.5:1 for text and 3:1 for focus and field borders, light and dark.
  - `contrast.test.ts` (39 checks). It found light field borders at 1.4:1: `--input` is now
    3:1 and outlines form fields.
  - `textColors.test.ts`: Tailwind palette text. It found 91 classes with no dark variant
    and light `-600` shades at 3.0–4.4:1; fixed. It fails on a planted `text-amber-600`.
  - The gradient page headings measure 5.1:1 at worst (light) and 10:1 (dark).
- [x] Charts have text alternatives (`ChartData.test.tsx`); practice and puzzle clocks announce
  60, 30 and 10 seconds (`play.test.ts`); reduced motion: global CSS, and the board's
  animation is off (`Board.test.tsx`).
- [x] AGENTS.md rule 17 and the §3.3 checklist; the guide topic.
  - `make test` (exit 0: web 292, worker 304 + 51 engine, API) and `make lint` (exit 0).
  - Cold start from a fresh clone on the isolated network: all six services healthy.
  - Deployed with `make prod-up`; the live bundle has the new UI, and the data is intact.
- [x] Follow-up (ADR 0042 §10), verified 2026-12-06:
  - `textSizes.test.ts`: nothing under 12px. `SettingsPage.test.tsx`: Text size sets and
    clears `data-text-size`. `preferences.test.ts`: the stored value.
  - `AppShell.test.tsx`: Guide, Status and Settings pinned; the sections scroll; the
    help link reads Help.
- **Not verified:** a real screen reader (VoiceOver, NVDA), real 200% zoom and keyboard-only
  use in a browser, and rendered contrast of hard-coded board and chart colours. jsdom does not
  lay out or paint.
