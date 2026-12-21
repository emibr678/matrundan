import { Flag, Loader2, MessageCircle, Plus, UsersRound } from "lucide-react";
import { RatingStars } from "@/components/matrundan/Rating";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/matrundan/store";
import type { Visit } from "@/lib/matrundan/types";
import { formatRating } from "@/lib/matrundan/version";

/**
 * Vad kan vi göra härnäst? Gruppens besökssammanfattning, en eventuell egen
 * omdömespåminnelse och de handlingar som finns för stället i nuvarande läge.
 */
export function PlaceDetailActions({
  visitCount,
  rating,
  latestVisit,
  latestParticipantSummary,
  pendingReviewVisits,
  onOpenPendingReview,
  writable,
  readOnlyNotice,
  planned,
  canPropose,
  proposing,
  onRegister,
  onPropose,
}: {
  visitCount: number;
  rating: { overall: number; count: number };
  latestVisit: Visit | null;
  latestParticipantSummary: string | null;
  /** Bara när användaren kan komplettera omdömen i gruppen. */
  pendingReviewVisits: Visit[];
  onOpenPendingReview: (visitId: string) => void;
  writable: boolean;
  readOnlyNotice: { title: string; body: string } | null;
  /** Stället är redan Nästa stopp eller På tur. */
  planned: boolean;
  canPropose: boolean;
  proposing: boolean;
  onRegister: () => void;
  onPropose: () => void;
}) {
  const nextPendingReview = pendingReviewVisits[0] ?? null;

  return (
    <>
      <div
        data-testid="place-visit-summary"
        className="border-t border-border/60 bg-background/60 px-4 py-3 sm:px-5"
      >
        <div className="flex items-start gap-2.5">
          <UsersRound className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
          {latestVisit ? (
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                {rating.count > 0 ? (
                  <>
                    <RatingStars value={rating.overall} size={13} />
                    <span className="font-medium">{formatRating(rating.overall)}</span>
                    <span aria-hidden="true" className="text-muted-foreground">
                      ·
                    </span>
                  </>
                ) : null}
                <span className="font-medium">{visitCount} besök</span>
              </div>
              <div className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                Senast {formatDate(latestVisit.date)}
                {latestParticipantSummary ? ` · ${latestParticipantSummary}` : ""}
              </div>
            </div>
          ) : (
            <p className="min-w-0 flex-1 text-sm text-muted-foreground">
              Inga besök registrerade än
            </p>
          )}
        </div>
      </div>

      <div className="space-y-2 px-4 pb-4 pt-3 sm:px-5">
        {nextPendingReview ? (
          <div
            aria-label="Omdöme att komplettera på matstället"
            className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-primary/20 bg-primary/[0.04] py-2 pl-3 pr-2"
          >
            <MessageCircle className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <p className="min-w-0 flex-1 text-sm leading-snug">
              <span className="font-semibold">
                {pendingReviewVisits.length === 1
                  ? "Lämna ditt omdöme"
                  : `${pendingReviewVisits.length} besök här att tycka till om`}
              </span>
              <span className="block text-xs text-muted-foreground">
                {pendingReviewVisits.length === 1
                  ? `Från besöket ${formatDate(nextPendingReview.date)}.`
                  : `Öppna det senaste, från ${formatDate(nextPendingReview.date)}.`}
              </span>
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-11 shrink-0"
              onClick={() => onOpenPendingReview(nextPendingReview.id)}
            >
              Lämna omdöme
            </Button>
          </div>
        ) : null}

        {writable ? (
          <>
            <Button size="lg" onClick={onRegister} className="h-12 w-full text-base">
              <Plus className="h-4 w-4" />
              {visitCount > 0 ? "Registrera besök igen" : "Registrera besök"}
            </Button>
            {!planned ? (
              <Button
                variant="outline"
                disabled={!canPropose || proposing}
                onClick={onPropose}
                className="min-h-11 w-full whitespace-normal"
              >
                {proposing ? (
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                ) : (
                  <Flag className="h-4 w-4 shrink-0" />
                )}
                Föreslå som nästa stopp
              </Button>
            ) : null}
          </>
        ) : readOnlyNotice ? (
          <div className="rounded-2xl border border-border/70 bg-muted/40 p-3 text-sm">
            <div className="font-medium">{readOnlyNotice.title}</div>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              {readOnlyNotice.body}
            </p>
          </div>
        ) : null}
      </div>
    </>
  );
}
