import * as React from "react";
import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { VisitRow } from "./VisitRow";
import { formatRecentDate, recentVisits } from "@/lib/matrundan/recent-visits";
import { useStore } from "@/lib/matrundan/store";
import { formatVisitContext } from "@/lib/matrundan/visit-context";

export function RecentVisits() {
  const { state, getPlace } = useStore();
  const visits = React.useMemo(
    () => recentVisits(state.visits.filter((visit) => getPlace(visit.placeId))),
    [state.visits, getPlace],
  );
  if (!visits.length) return null;
  return (
    <section aria-labelledby="recent-visits">
      <div className="mb-2 flex min-h-11 items-center justify-between gap-2">
        <h2 id="recent-visits" className="font-display text-lg font-semibold">
          {visits.length === 1 ? "Senaste besöket" : "Senaste besöken"}
        </h2>
        <Link
          to="/besok"
          className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-[color:color-mix(in_srgb,var(--primary)_78%,black)] dark:text-primary hover:underline"
        >
          Alla besök <ChevronRight className="size-4" aria-hidden="true" />
        </Link>
      </div>
      <div className="divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/70 bg-card shadow-sm">
        {visits.map((visit, index) => {
          const place = getPlace(visit.placeId);
          if (!place) return null;
          const featured = index === 0;
          const date = formatRecentDate(visit.date);
          return (
            <VisitRow
              key={visit.id}
              visit={visit}
              place={place}
              featured={featured}
              showQuote={featured}
              quoteLinksToReview
              title={
                <Link
                  to="/besok"
                  search={{ visit: visit.id }}
                  aria-label={`Öppna besöket på ${place.name} · ${date}`}
                >
                  {place.name}
                </Link>
              }
              meta={
                <>
                  {date} <span className="inline-block">· {formatVisitContext(visit)}</span>
                </>
              }
            />
          );
        })}
      </div>
    </section>
  );
}
