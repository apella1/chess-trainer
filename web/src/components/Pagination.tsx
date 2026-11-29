interface PaginationProps {
  page: number; // 0-indexed current page
  totalPages: number;
  onPage: (p: number) => void;
  totalElements?: number;
  pageSize?: number;
}

export default function Pagination({
  page,
  totalPages,
  onPage,
  totalElements,
  pageSize,
}: PaginationProps) {
  const showFirstLast = totalPages > 3;

  // "X–Y of Z results"
  let rangeLabel: string | null = null;
  if (totalElements != null && pageSize != null && totalElements > 0) {
    const start = page * pageSize + 1;
    const end = Math.min((page + 1) * pageSize, totalElements);
    rangeLabel = `${start}–${end} of ${totalElements} results`;
  }

  if (totalPages <= 1 && !rangeLabel) return null;

  const btnClass =
    "border rounded px-3 py-1.5 text-sm transition hover:bg-muted disabled:opacity-30";

  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
      {rangeLabel ? (
        <span className="text-xs text-muted-foreground">{rangeLabel}</span>
      ) : (
        <span />
      )}

      {totalPages > 1 && (
        <div className="flex items-center gap-1.5">
          {showFirstLast && (
            <button
              onClick={() => onPage(0)}
              disabled={page === 0}
              className={btnClass}
              aria-label="First page"
            >
              «
            </button>
          )}
          <button
            onClick={() => onPage(page - 1)}
            disabled={page === 0}
            className={btnClass}
            aria-label="Previous page"
          >
            ‹ Prev
          </button>

          <span className="px-2 text-sm text-muted-foreground">
            Page {page + 1} of {totalPages}
          </span>

          <button
            onClick={() => onPage(page + 1)}
            disabled={page >= totalPages - 1}
            className={btnClass}
            aria-label="Next page"
          >
            Next ›
          </button>
          {showFirstLast && (
            <button
              onClick={() => onPage(totalPages - 1)}
              disabled={page >= totalPages - 1}
              className={btnClass}
              aria-label="Last page"
            >
              »
            </button>
          )}
        </div>
      )}
    </div>
  );
}
