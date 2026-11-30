import { Link } from "react-router-dom";
import DemoPuzzle from "@/components/landing/DemoPuzzle";
import Showcase from "@/components/landing/Showcase";
import { APP, LANDING, PILLARS } from "@/lib/brand";

/**
 * Public landing page (Phase 9). Everything here is static: the demo puzzle and showcase use
 * landingSamples.ts, and nothing calls the API (AGENTS rule 15).
 */
export default function LandingPage() {
  return (
    <div>
      {/* Hero */}
      <section className="border-b bg-gradient-to-b from-muted/50 to-background">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:py-20">
          <p className="mb-3 text-sm font-medium text-muted-foreground">
            <span aria-hidden>{APP.icon}</span> {APP.name}
          </p>
          <h1 className="max-w-3xl text-4xl font-bold tracking-tight sm:text-5xl">{LANDING.heroTitle}</h1>
          <p className="mt-4 max-w-2xl text-base text-muted-foreground sm:text-lg">{LANDING.heroBody}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              to="/register"
              className="rounded-lg bg-primary px-6 py-2.5 text-sm font-medium text-primary-foreground transition hover:opacity-90"
            >
              {LANDING.primaryCta} →
            </Link>
            <a href="#demo" className="rounded-lg border px-6 py-2.5 text-sm font-medium transition hover:bg-muted">
              {LANDING.secondaryCta}
            </a>
          </div>
        </div>
      </section>

      {/* Demo puzzle */}
      <section id="demo" className="mx-auto max-w-6xl scroll-mt-4 px-4 py-14">
        <h2 className="mb-6 text-2xl font-bold tracking-tight">{LANDING.demoTitle}</h2>
        <DemoPuzzle />
      </section>

      {/* Pillars */}
      <section className="border-y bg-muted/30">
        <div className="mx-auto max-w-6xl px-4 py-14">
          <h2 className="mb-8 text-2xl font-bold tracking-tight">{LANDING.pillarsTitle}</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {PILLARS.map((p) => (
              <div key={p.title} className="rounded-xl border bg-background p-5">
                <div className="mb-3 text-2xl" aria-hidden>
                  {p.icon}
                </div>
                <h3 className="font-semibold">{p.title}</h3>
                <p className="mt-2 text-sm text-muted-foreground">{p.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Showcase */}
      <section className="mx-auto max-w-6xl px-4 py-14">
        <h2 className="text-2xl font-bold tracking-tight">{LANDING.showcaseTitle}</h2>
        <p className="mb-8 mt-2 max-w-2xl text-muted-foreground">{LANDING.showcaseBody}</p>
        <Showcase />
      </section>

      {/* Closing CTA */}
      <section className="border-t">
        <div className="mx-auto flex max-w-6xl flex-col items-start gap-4 px-4 py-14 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-2xl font-bold tracking-tight">{LANDING.closingTitle}</h2>
            <p className="mt-2 text-muted-foreground">{LANDING.closingBody}</p>
          </div>
          <Link
            to="/register"
            className="shrink-0 rounded-lg bg-primary px-6 py-2.5 text-sm font-medium text-primary-foreground transition hover:opacity-90"
          >
            {LANDING.primaryCta} →
          </Link>
        </div>
      </section>
    </div>
  );
}
