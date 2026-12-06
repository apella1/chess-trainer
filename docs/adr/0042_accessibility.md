# ADR 0042: Accessibility to WCAG 2.2 AA

## Status
Accepted (2026-12-05). Requested by the owner: "let's have accessibility properly handled for the
app". The owner approved the phase plan, which includes an automated check in the tests (axe-core,
a dev-only dependency). Phase 21.

## Context
An audit of the web app on 2026-12-05 found:
- **Page titles.** Every page has the same document title (`main.tsx`), which fails WCAG 2.4.2.
- **Skip link.** There is no "skip to content" link (2.4.1). The sticky header can cover the
  focused element when the page scrolls (2.4.11).
- **Chessboards.** A move can only be played with the mouse.
  - `react-chessboard`'s keyboard sensor drags a focused piece, but its squares have no names, so
    a screen-reader user cannot tell what is on the board or play a move (1.1.1, 2.1.1).
  - Click-to-move exists as the single-pointer alternative to dragging (2.5.7).
- **Charts.** The evaluation chart has no text alternative (1.1.1). The trend charts have partial
  ones.
- **Motion.** `prefers-reduced-motion` is ignored by the spinners, the pulses and the board's
  piece animations.
- **Clocks.** The practice clocks change every 100 ms with no accessible announcement of low
  time.
- **No automated check.** Nothing keeps these from coming back.

What is already sound:
- `lang="en"`.
- Labelled form fields with `autocomplete`, which accessible sign-in needs (3.3.8).
- Radix and native controls, visible focus rings on buttons, `role="alert"` on errors.
- The Guide link sits in the same place on every page, which consistent help needs (3.2.6).

## Decision

### 1. Target
- **WCAG 2.2 level AA,** for every page, public or signed in.

### 2. Structure
- **Titles.** Every route has a title, `"<page> · <app name>"`, set by the app shell from a route
  map (`lib/pageTitles.ts`). Pages with a subject (a game, a lesson, a guide topic) add it.
- **Skip link and focus.** A **Skip to main content** link is the first focusable element. The
  `<main>` landmark takes focus when it is used. `scroll-padding-top` keeps focused elements below
  the sticky header.

### 3. Chessboards
- **Every board** has a **Position in words** disclosure listing each side's pieces by square
  and the side to move (`lib/boardText.ts`, from the FEN). The board itself is a named group.
- **Every board you can move on** gets a **Type your move** field (`MoveInput`). It takes SAN
  (`Nf3`, `exd5`, `O-O`, `e8=Q`) or UCI (`g1f3`), checks the move with chess.js, and reports an
  illegal or unclear move in words. Typed moves go through the same handler as clicks and drags.
- **Moves are announced.** The last move played, by either side, is read out in a polite live
  region.

### 4. Charts and clocks
- **Charts** have a text alternative: a summary as the chart's name (`role="img"`) and, where the
  numbers matter, the same data as a table.
- **The practice clock** announces your remaining time at 60, 30 and 10 seconds, politely, never
  on every tick.

### 5. Motion
- **Reduced motion.** Under `prefers-reduced-motion: reduce`, animations and transitions are
  near-instant (global CSS) and the boards do not animate pieces.

### 6. Contrast
- **The theme's colour tokens** are checked by a unit test that converts their OKLCH values to
  sRGB and computes WCAG contrast:
  - text pairs must reach 4.5:1;
  - focus rings and borders of controls must reach 3:1;
  - both light and dark themes are checked.
- jsdom cannot compute rendered colours, so this replaces axe's colour rule in the unit tests.

### 7. Automated checks
- **axe-core** (MPL-2.0, dev dependency only, never shipped in the bundle, so the GPL audit is
  unchanged) runs in Vitest with the WCAG 2.0–2.2 A and AA rules and the colour-contrast rule off
  (§6).
- **It runs after every test** on whatever the test rendered (a global `afterEach` in
  `src/test/setup.ts`), so no test can forget it. `expectAccessible(container)` checks a state
  mid-test; `skipA11yCheck(reason)` opts one test out, with a reason (AGENTS.md rule 17).

### 8. The rule
- **AGENTS.md rule 17:** UI changes keep this level, and a checklist in §3.3 lists what to check.

### 9. The guide
- **"Keyboard and accessibility"** in the user guide explains typed moves, the position in words,
  the skip link, reduced motion and the shortcuts.

### 10. Text size and finding help (added 2026-12-06, at the owner's request)
- **The owner found text too small in places and could not find the guide.** At the time:
  - most text was 14px, 260 places used 12px, a few 10–11px, and chart labels 10px;
  - the sidebar did not scroll, so on a short window or when zoomed its last items (Guide,
    Status, Settings) were cut off (also a reflow failure, 1.4.10).
- **Bigger defaults.** `text-xs` is 13px and `text-sm` 15px (`@theme` in `index.css`).
  Nothing is smaller than 12px: no `text-[Npx]` under 12 and chart labels at 12, checked by
  `lib/textSizes.test.ts`.
- **Settings → Text size** (Default, Large, Larger) sets the root font size to 100, 112.5 or
  125%, so all text and rem-based layout grow together. It is a browser preference with the
  others (`lib/preferences.ts`), not stored on the server.
- **Help stays in view.**
  - Guide, Status and Settings are pinned at the bottom of the sidebar and the drawer; the
    sections above them scroll.
  - The header link reads **Help** on narrow screens instead of being an icon only. Its name,
    "Help: how this page works", contains both visible labels (2.5.3).

## Rationale
- **Text alternatives over a keyboard-driven board.** A typed move (SAN or UCI) is how blind
  players already play online. It works with every screen reader and is simpler and more robust
  than making 64 squares focusable. Click-to-move stays for pointer users.
- **Contrast in a unit test.** Colour comes from a small set of tokens, so testing the tokens
  covers most text. A browser-based audit would need a new heavy dependency.

## Consequences
- **New dev dependency:** `axe-core`. No runtime dependency, API, schema or env var.
- **Every board grows two controls,** a field and a disclosure. They are compact and placed under
  the board.
- **Tests are slower** by the time axe takes per test (well under a second each).
