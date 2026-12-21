import { Link } from "@tanstack/react-router";
import { MessageCircle } from "lucide-react";
import { VisitRow } from "@/components/matrundan/VisitRow";
import { hasPlaceRatingAspects, placeRatingAspects } from "@/lib/matrundan/place-rating-aspects";
import { formatRecentDate } from "@/lib/matrundan/recent-visits";
import type { Place, Visit } from "@/lib/matrundan/types";
import { formatVisitContext, visitMealSymbol } from "@/lib/matrundan/visit-context";
import { formatRating } from "@/lib/matrundan/version";

/**
 * Vad har gruppen upplevt här? Snittet per del som en kort rad och därefter
 * gruppens besök, det senaste först, med samma rad som Senaste besöken på Hem.
 * Renderas bara när det finns besök; tomläget bärs av sammanfattningen under
 * namnet.
 */
export function PlaceVisitHistory({
  place,
  visits,
  pendingReviewVisitIds,
}: {
  place: Place;
  visits: Visit[];
  pendingReviewVisitIds: ReadonlySet<string>;
}) {
  const aspects = placeRatingAspects(visits);
  if (visits.length === 0) return null;

  return (
    <section aria-labelledby="place-visits-heading">
      <h2 id="place-visits-heading" className="font-display text-lg">
        Besök ({visits.length})
      </h2>
      {hasPlaceRatingAspects(aspects) ? (
        <dl aria-label="Betygsdetaljer" className="mt-2 flex flex-wrap gap-x-6 gap-y-2 sm:gap-x-10">
          <RatingAspect label="Smak" value={aspects.taste} />
          <RatingAspect label="Prisvärd" value={aspects.value} />
          <RatingAspect label="Service" value={aspects.service} />
          {aspects.atmosphere > 0 ? (
            <RatingAspect label="Atmosfär" value={aspects.atmosphere} />
          ) : null}
        </dl>
      ) : null}
      <div className="mt-3 divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/70 bg-card shadow-sm">
        {visits.map((visit) => {
          const date = formatRecentDate(visit.date);
          const context = formatVisitContext(visit);
          return (
            <VisitRow
              key={visit.id}
              visit={visit}
              place={place}
              showQuote
              fallbackSymbol={visitMealSymbol(visit.meal)}
              title={
                <Link
                  to="/matstallen/$placeId"
                  params={{ placeId: place.id }}
                  search={{ visit: visit.id }}
                  aria-label={`Öppna besöket ${date} · ${context}`}
                >
                  {context}
                </Link>
              }
              meta={date}
              status={
                pendingReviewVisitIds.has(visit.id) ? (
                  <p className="mt-1 flex items-center gap-1 text-xs font-medium text-primary">
                    <MessageCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    Lämna ditt omdöme
                  </p>
                ) : null
              }
            />
          );
        })}
      </div>
    </section>
  );
}

/** Ett nyckeltal: vikt genom typografi, utan egen ram eller stjärnor. */
function RatingAspect({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dt className=" text-xs text-muted-foreground">{label}</dt>
      <dd className="font-display text-xl font-semibold leading-tight">
        {value > 0 ? formatRating(value) : "–"}
      </dd>
    </div>
  );
}
