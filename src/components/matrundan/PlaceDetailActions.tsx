import { ChevronRight, Flag, Loader2, MessageCircle, Plus } from "lucide-react";
import { usePlacePracticalInfo } from "@/components/matrundan/PlacePracticalInfoContext";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/matrundan/store";
import type { Visit } from "@/lib/matrundan/types";

/**
 * Vad gör vi härnäst? En tydlig primär handling och en underordnad sekundär.
 * Väntar ditt omdöme går det först: då är det huvudknappen, att registrera ett
 * nytt besök är sekundärt och förslaget på nästa ställe får vänta. På ett stängt
 * ställe går det fortfarande att registrera ett besök man glömt.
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
  /** Stället är redan gruppens nästa ställe eller ett av förslagen. */
  planned: boolean;
  canPropose: boolean;
  proposing: boolean;
  onRegister: () => void;
  onPropose: () => void;
}) {
  const { closed } = usePlacePracticalInfo();
  const nextPendingReview = pendingReviewVisits[0] ?? null;
  const registerLabel = visitCount > 0 ? "Registrera besök igen" : "Registrera besök";
  const quietAction =
    "min-h-11 w-full whitespace-normal rounded-full text-muted-foreground hover:bg-background/60 hover:text-foreground";

  return (
    <div className="mt-5 space-y-1">
      {nextPendingReview ? (
        <button
          type="button"
          aria-label={
            pendingReviewVisits.length === 1
              ? `Lämna ditt omdöme från besöket ${formatDate(nextPendingReview.date.slice(0, 10))}`
              : `${pendingReviewVisits.length} besök här att tycka till om – öppna det senaste`
          }
          data-testid="place-pending-review"
          className="flex min-h-14 w-full items-center gap-3 rounded-2xl bg-[color:color-mix(in_srgb,var(--primary)_88%,black)] px-4 py-2 text-left text-white shadow-sm transition-colors hover:bg-[color:color-mix(in_srgb,var(--primary)_80%,black)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 dark:bg-primary dark:text-primary-foreground dark:hover:bg-primary/90"
          onClick={() => onOpenPendingReview(nextPendingReview.id)}
        >
          <MessageCircle className="size-5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="block text-base leading-snug font-medium">
              {pendingReviewVisits.length === 1
                ? "Lämna ditt omdöme"
                : `${pendingReviewVisits.length} besök här att tycka till om`}
            </span>
            <span className="block text-[13px] leading-snug">
              {pendingReviewVisits.length === 1
                ? `Vad tyckte du om besöket ${formatDate(nextPendingReview.date.slice(0, 10))}?`
                : `Öppna det senaste, från ${formatDate(nextPendingReview.date.slice(0, 10))}.`}
            </span>
          </span>
          <ChevronRight className="size-4 shrink-0" aria-hidden="true" />
        </button>
      ) : null}

      {writable && (nextPendingReview || closed) ? (
        <Button variant="ghost" onClick={onRegister} className={quietAction}>
          <Plus className="h-4 w-4 shrink-0" />
          {registerLabel}
        </Button>
      ) : writable ? (
        <>
          <Button size="lg" onClick={onRegister} className="h-12 w-full text-base">
            <Plus className="h-4 w-4" />
            {registerLabel}
          </Button>
          {!planned ? (
            <Button
              variant="ghost"
              disabled={!canPropose || proposing}
              onClick={onPropose}
              className={quietAction}
            >
              {proposing ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
              ) : (
                <Flag className="h-4 w-4 shrink-0" />
              )}
              Föreslå som nästa ställe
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
