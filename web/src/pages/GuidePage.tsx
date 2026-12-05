import { useState } from "react";
import { useSubjectTitle } from "@/lib/pageTitles";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, Search } from "lucide-react";
import { buttonVariants } from "@/components/ui/buttonVariants";
import { searchTopics } from "@/guide/match";
import { GUIDE_TOPICS } from "@/guide/topics";
import { GUIDE_GROUPS } from "@/guide/types";
import { cn } from "@/lib/utils";

/** The guide's index: topics by group, with a search (ADR 0041). Static: no API calls. */
function GuideIndex() {
  const [query, setQuery] = useState("");
  const found = searchTopics(GUIDE_TOPICS, query);
  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="text-2xl font-bold">Guide</h1>
      <p className="mt-1 text-sm text-muted-foreground">How to use each part of the app, and how to get the most out of it.</p>
      <label className="mt-6 flex items-center gap-2 rounded-md border border-input bg-background px-3 py-2 focus-within:ring-2 focus-within:ring-ring">
        <Search size={16} aria-hidden className="text-muted-foreground" />
        <span className="sr-only">Search the guide</span>
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search the guide"
          className="w-full bg-transparent text-sm outline-none" />
      </label>
      <p aria-live="polite" className="sr-only">{query ? `${found.length} ${found.length === 1 ? "topic" : "topics"} found` : ""}</p>
      {found.length === 0 ? (
        <p className="mt-8 text-sm">
          No topic matches “{query}”. Try another word, or start with <Link to="/guide/getting-started" className="underline underline-offset-2">Getting started</Link>.
        </p>
      ) : (
        <div className="mt-8 space-y-8">
          {GUIDE_GROUPS.map((group) => {
            const topics = found.filter((t) => t.group === group);
            if (topics.length === 0) return null;
            return (
              <section key={group} aria-labelledby={`group-${group}`}>
                <h2 id={`group-${group}`} className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">{group}</h2>
                <ul className="divide-y rounded-lg border">
                  {topics.map((t) => (
                    <li key={t.id}>
                      <Link to={`/guide/${t.id}`} className="block px-4 py-3 transition hover:bg-muted focus-visible:bg-muted">
                        <span className="font-medium">{t.title}</span>
                        <span className="block text-sm text-muted-foreground">{t.summary}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** One topic, with its feature link and the neighbouring topics. */
function GuideTopicView({ id }: { id: string }) {
  const index = GUIDE_TOPICS.findIndex((t) => t.id === id);
  useSubjectTitle(`/guide/${id}`, GUIDE_TOPICS[index]?.title);
  if (index < 0) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-8">
        <h1 className="text-2xl font-bold">Topic not found</h1>
        <p className="mt-2 text-sm">There is no guide topic called “{id}”. It may have been renamed.</p>
        <Link to="/guide" className={cn(buttonVariants({ size: "sm" }), "mt-4 inline-flex")}>All guide topics</Link>
      </div>
    );
  }
  const topic = GUIDE_TOPICS[index];
  const prev = GUIDE_TOPICS[index - 1];
  const next = GUIDE_TOPICS[index + 1];
  return (
    <article className="mx-auto max-w-3xl px-4 py-8">
      <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
        <Link to="/guide" className="underline underline-offset-2">Guide</Link> <span aria-hidden>›</span> {topic.group}
      </nav>
      <h1 className="mt-2 text-2xl font-bold">{topic.title}</h1>
      <p className="mt-1 text-muted-foreground">{topic.summary}</p>
      <div className="mt-6 space-y-5">{topic.body()}</div>
      {topic.open && (
        <Link to={topic.open.to} className={cn(buttonVariants(), "mt-8 inline-flex")}>{topic.open.label} →</Link>
      )}
      <nav aria-label="More topics" className="mt-10 flex flex-wrap justify-between gap-3 border-t pt-4 text-sm">
        {prev ? (
          <Link to={`/guide/${prev.id}`} className="inline-flex items-center gap-1 underline-offset-2 hover:underline">
            <ArrowLeft size={14} aria-hidden /> {prev.title}
          </Link>
        ) : <span />}
        {next && (
          <Link to={`/guide/${next.id}`} className="inline-flex items-center gap-1 underline-offset-2 hover:underline">
            {next.title} <ArrowRight size={14} aria-hidden />
          </Link>
        )}
      </nav>
    </article>
  );
}

export default function GuidePage() {
  const { topicId } = useParams();
  return topicId ? <GuideTopicView key={topicId} id={topicId} /> : <GuideIndex />;
}
