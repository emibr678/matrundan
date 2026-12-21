import { MessageCircle } from "lucide-react";
import { RatingStars } from "@/components/matrundan/Rating";
import { VisitParticipantChips, VisitPhotoThumb } from "@/components/matrundan/VisitListParts";
import { hasPlaceRatingAspects, placeRatingAspects } from "@/lib/matrundan/place-rating-aspects";
import { formatDate, useStore } from "@/lib/matrundan/store";
import type { Visit } from "@/lib/matrundan/types";
import { visitCommentAuthorName } from "@/lib/matrundan/visit-comment";
import { formatVisitContext } from "@/lib/matrundan/visit-context";
import { visitDisplayParticipants } from "@/lib/matrundan/visit-display";
import { formatRating } from "@/lib/matrundan/version";

/**
 * Vad har gruppen upplevt här? Snittet per del som en kort rad och därefter
 * gruppens besök, det senaste först, i en gemensam lista. Renderas bara när det
 * finns besök; tomläget bärs av sammanfattningen under namnet.
 */
export function PlaceVisitHistory({
  visits,
  pendingReviewVisitIds,
  onOpenVisit,
}: {
  visits: Visit[];
  pendingReviewVisitIds: ReadonlySet<string>;
  onOpenVisit: (visitId: string) => void;
}) {
  const { memberById } = useStore();
  const aspects = placeRatingAspects(visits);
  if (visits.length === 0) return null;

  const memberName = (memberId: string) => memberById(memberId)?.name;

  return (
    <section aria-labelledby="place-visits-heading">
      <h2 id="place-visits-heading" className="font-display text-lg">
        Besök ({visits.length})
      </h2>
      {hasPlaceRatingAspects(aspects) ? (
        <dl
          aria-label="Betygsdetaljer"
          className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground"
        >
          <RatingAspect label="Smak" value={aspects.taste} />
          <RatingAspect label="Prisvärd" value={aspects.value} />
          <RatingAspect label="Service" value={aspects.service} />
          {aspects.atmosphere > 0 ? (
            <RatingAspect label="Atmosfär" value={aspects.atmosphere} />
          ) : null}
        </dl>
      ) : null}
      <div className="mt-2 divide-y divide-border/60 overflow-hidden rounded-2xl border border-border/70 bg-card">
        {visits.map((visit) => {
          const commentAuthor = visit.comment ? visitCommentAuthorName(visit, memberName) : null;
          return (
            <button
              key={visit.id}
              type="button"
              onClick={() => onOpenVisit(visit.id)}
              className="block w-full p-3 text-left transition-colors hover:bg-accent focus:bg-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              aria-label={`Öppna besöket ${formatDate(visit.date)} · ${formatVisitContext(visit)}`}
            >
              <div className="flex items-start gap-3">
                <VisitPhotoThumb visit={visit} className="h-14 w-14" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 text-sm">
                      <span className="font-medium">{formatVisitContext(visit)}</span>
                      <span className="text-muted-foreground"> · {formatDate(visit.date)}</span>
                    </div>
                    {visit.overall > 0 ? (
                      <div className="flex shrink-0 items-center gap-1">
                        <RatingStars value={visit.overall} size={12} />
                        <span className="text-[11px] font-medium">
                          {formatRating(visit.overall)}
                        </span>
                      </div>
                    ) : null}
                  </div>
                  {pendingReviewVisitIds.has(visit.id) ? (
                    <div className="mt-1 flex items-center gap-1 text-xs font-medium text-primary">
                      <MessageCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>Lämna ditt omdöme</span>
                    </div>
                  ) : null}
                  <VisitParticipantChips
                    participants={visitDisplayParticipants(visit, memberById)}
                    externalParticipantCount={visit.externalParticipantCount}
                    className="mt-1.5"
                  />
                  {visit.comment ? (
                    <p className="mt-2 flex items-start gap-1.5 text-sm text-muted-foreground">
                      <MessageCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span className="min-w-0 [overflow-wrap:anywhere]">
                        {commentAuthor ? (
                          <span className="font-medium text-foreground">{commentAuthor}: </span>
                        ) : null}
                        {visit.comment}
                      </span>
                    </p>
                  ) : null}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function RatingAspect({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex gap-1">
      <dt>{label}</dt>
      <dd className="font-semibold text-foreground">{value > 0 ? formatRating(value) : "–"}</dd>
    </div>
  );
}
