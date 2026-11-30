import { Fragment } from "react";
import { Link } from "react-router-dom";

export interface Crumb {
  label: string;
  /** Omit for the current page (the last crumb). */
  to?: string;
}

/** Trail for nested views, for example Games › vs opponent › Move 24. */
export default function Breadcrumbs({ items }: { items: Crumb[] }) {
  return (
    <nav aria-label="Breadcrumb" className="mb-4 text-sm">
      <ol className="flex flex-wrap items-center gap-1.5 text-muted-foreground">
        {items.map((item, i) => {
          const last = i === items.length - 1;
          return (
            <Fragment key={`${i}-${item.label}`}>
              <li>
                {item.to && !last ? (
                  <Link to={item.to} className="transition hover:text-foreground">{item.label}</Link>
                ) : (
                  <span aria-current={last ? "page" : undefined} className={last ? "text-foreground" : undefined}>
                    {item.label}
                  </span>
                )}
              </li>
              {!last && <li aria-hidden>›</li>}
            </Fragment>
          );
        })}
      </ol>
    </nav>
  );
}
