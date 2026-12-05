import type { ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import SkipLink, { MAIN_ID } from "@/components/SkipLink";
import { useRouteTitle } from "@/lib/pageTitles";
import { APP, LINKS, ATTRIBUTION } from "@/lib/brand";
import { useSignedInHint } from "@/lib/auth";
import { buttonVariants } from "@/components/ui/buttonVariants";

/**
 * Public pages (landing, licenses, sign-in, registration). No activity pill or due badge, and no
 * API calls at all (AGENTS rule 15): whether to offer "Open the app" comes from a local hint.
 */
export default function PublicLayout({ children }: { children: ReactNode }) {
  const signedIn = useSignedInHint();
  useRouteTitle(useLocation().pathname);
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <SkipLink />
      <header className="border-b">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3.5">
          <Link to="/" className="flex items-center gap-2 text-base font-semibold">
            <span aria-hidden>{APP.icon}</span>
            <span>{APP.name}</span>
          </Link>
          <nav className="ml-auto flex items-center gap-2 text-sm">
            {signedIn ? (
              <Link
                to="/sessions"
                className={buttonVariants({ size: "sm" })}
              >
                Open the app
              </Link>
            ) : (
              <>
                <Link to="/login" className="rounded-lg px-3 py-1.5 font-medium transition hover:bg-muted">
                  Sign in
                </Link>
                <Link
                  to="/register"
                  className={buttonVariants({ size: "sm" })}
                >
                  Get started
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>
      <main id={MAIN_ID} tabIndex={-1} className="flex-1 focus:outline-none">{children}</main>
      <PublicFooter />
    </div>
  );
}

function PublicFooter() {
  return (
    <footer className="border-t bg-muted/30 text-sm">
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:grid-cols-2 lg:grid-cols-3">
        <div className="space-y-2">
          <p className="font-semibold">
            <span aria-hidden>{APP.icon}</span> {APP.name}
          </p>
          <p className="text-muted-foreground">
            Free software under the{" "}
            <a href={LINKS.license} className="underline underline-offset-2 hover:text-foreground">
              {ATTRIBUTION.license}
            </a>
            .
          </p>
          <ul className="flex flex-wrap gap-x-4 gap-y-1">
            <li>
              <a href={LINKS.repository} className="underline underline-offset-2 hover:text-foreground">
                Source code
              </a>
            </li>
            <li>
              <a href={LINKS.docs} className="underline underline-offset-2 hover:text-foreground">
                Docs
              </a>
            </li>
            <li>
              <Link to="/licenses" className="underline underline-offset-2 hover:text-foreground">
                Licenses
              </Link>
            </li>
            <li>
              <Link to="/licenses#privacy" className="underline underline-offset-2 hover:text-foreground">
                Privacy
              </Link>
            </li>
          </ul>
        </div>
        <div className="space-y-2 text-muted-foreground" data-testid="gpl-notice">
          <p className="font-medium text-foreground">Built on free software</p>
          <p>
            Analysis by{" "}
            <a href="https://github.com/official-stockfish/Stockfish" className="underline underline-offset-2 hover:text-foreground">
              Stockfish
            </a>{" "}
            and{" "}
            <a href="https://github.com/niklasf/python-chess" className="underline underline-offset-2 hover:text-foreground">
              python-chess
            </a>
            , both licensed under the {ATTRIBUTION.license}. {ATTRIBUTION.data}{" "}
            <Link to="/licenses" className="underline underline-offset-2 hover:text-foreground">
              All notices
            </Link>
          </p>
        </div>
        <div className="space-y-2 text-muted-foreground">
          <p className="font-medium text-foreground">Privacy</p>
          <p>
            Runs on your own computer. Your games, puzzles, and progress stay in its local database, and AI reviews
            are written by a model on the same machine. No analytics or trackers.
          </p>
        </div>
      </div>
    </footer>
  );
}
