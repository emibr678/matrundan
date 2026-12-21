import { Flag, Loader2, MessageCircle, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/matrundan/store";
import type { Visit } from "@/lib/matrundan/types";

/**
 * Vad gör vi härnäst? En eventuell egen omdömespåminnelse, en tydlig primär
 * handling och en underordnad sekundär. Besökssammanfattningen bor under
 * namnet i platsöversikten.
 */
export function PlaceDetailActions({
  visitCount,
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
    <div className="mt-5 space-y-1">
      {nextPendingReview ? (
        <div
          aria-label="Omdöme att komplettera på matstället"
          className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-primary/20 bg-background/60 py-2 pl-3 pr-2"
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
                ? `Från besöket ${formatDate(nextPendingReview.date.slice(0, 10))}.`
                : `Öppna det senaste, från ${formatDate(nextPendingReview.date.slice(0, 10))}.`}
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
              variant="ghost"
              disabled={!canPropose || proposing}
              onClick={onPropose}
              className="min-h-11 w-full whitespace-normal rounded-full text-muted-foreground hover:bg-background/60 hover:text-foreground"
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
        <div className="rounded-2xl bg-background/50 p-3 text-sm">
          <div className="font-medium">{readOnlyNotice.title}</div>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {readOnlyNotice.body}
          </p>
        </div>
      ) : null}
    </div>
  );
}
