/**
 * "Skip to main content" (WCAG 2.4.1): the first thing Tab reaches. Hidden until focused; it moves
 * focus to the page's <main id="main" tabIndex={-1}> without touching the URL.
 */
export const MAIN_ID = "main";

export default function SkipLink() {
  return (
    <a
      href={`#${MAIN_ID}`}
      onClick={(e) => {
        e.preventDefault();
        document.getElementById(MAIN_ID)?.focus();
      }}
      className="sr-only rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50"
    >
      Skip to main content
    </a>
  );
}
