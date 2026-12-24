import * as React from "react";
import { Loader2, MessageCircle, Star } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { FlowLayer } from "@/components/ui/flow-layer";
import { closeFlowLayer } from "@/components/ui/flow-layer-history";
import { persistDemoState } from "@/lib/matrundan/demo-state";
import { saveOwnDemoReviewForVisit } from "@/lib/matrundan/demo-visit-participation";
import { saveOwnReviewForVisit } from "@/lib/matrundan/live-visit-participation";
import {
  EMPTY_REVIEW_RATINGS,
  reviewModelForContext,
  reviewRatingsComplete,
  type ReviewRatings,
} from "@/lib/matrundan/review-model";
import { useSession } from "@/lib/matrundan/session";
import { useStore } from "@/lib/matrundan/store";
import type { Occasion, Place } from "@/lib/matrundan/types";
import {
  applyPreparedVisitPhotoToDemoState,
  blobToDataUrl,
  savePhotoChanges,
} from "@/lib/matrundan/visit-photo";
import {
  SCORELESS_VISIT_NOTE,
  commentPlaceholder,
  savedVisitSummary,
  visitRegistrationHeader,
} from "@/lib/matrundan/visit-registration-flow";

import { OccasionClassificationStep } from "./OccasionClassificationStep";
import { useOccasionClassification } from "./useOccasionClassification";
import { usePhotoDraft, saveDraft, reportPhotoErrors } from "./usePhotoDraft";
import { useReviewContextGate } from "./useReviewContextGate";
import {
  FLOW_CARD,
  ReviewCommentCard,
  ReviewGuideStep,
  ReviewRatingCard,
  VisitSummaryCard,
} from "./VisitFlowCards";
import { VisitPhotoField } from "./VisitPhotoField";

/**
 * Lägg till ditt omdöme på ett befintligt besök. Samma steg och skal som i
 * Registrera besök (Issue #577), i demo, exempelgruppen och inloggat.
 */
export function AddVisitReviewDialog({
  visitId,
  place,
  placeName,
  scoreless = false,
  isTakeaway = false,
  placeOccasions = [],
  disabled = false,
  initialOpen = false,
  onSaved,
  onExit,
}: {
  visitId: string;
  place?: Place;
  placeName: string;
  scoreless?: boolean;
  isTakeaway?: boolean;
  placeOccasions?: Occasion[];
  disabled?: boolean;
  initialOpen?: boolean;
  onSaved?: () => void | Promise<void>;
  /** Tillbaka till den vy som öppnade omdömet, till exempel Hem eller Min matresa. */
  onExit?: () => void;
}) {
  const { activeGroupId, exampleMode, mode } = useSession();
  const { state, saveVisitPhoto } = useStore();
  const visit = state.visits.find((item) => item.id === visitId);

  const [open, setOpen] = React.useState(initialOpen);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const draft = usePhotoDraft(state.group.id + state.currentUserId + visit?.id + String(open));
  const [saving, setSaving] = React.useState(false);
  const [ratings, setRatings] = React.useState<ReviewRatings>(EMPTY_REVIEW_RATINGS);
  const classification = useOccasionClassification(place?.id);
  const resetClassification = classification.reset;
  const savedComment = visit?.visibleReviews?.find(
    (review) => review.userId === state.currentUserId,
  )?.comment;
  const [draftComment, setComment] = React.useState<string | null>(null);
  const comment = draftComment ?? savedComment ?? "";
  const commentChanged = comment !== (savedComment ?? "");

  React.useEffect(() => {
    if (open) return;
    setRatings(EMPTY_REVIEW_RATINGS);
    resetClassification();
    setComment(null);
  }, [open, resetClassification]);

  // Issue #577: typen väljs bara för besök på plats. Hämtmat betygsätts ändå entydigt.
  const needsInitialClassification = !scoreless && !isTakeaway && placeOccasions.length === 0;
  const activeOccasions = classification.saved ?? placeOccasions;
  const reviewGuidance = useReviewContextGate({ open, eligible: !scoreless });

  const step =
    reviewGuidance.state !== "ready"
      ? "guide"
      : needsInitialClassification && classification.saved == null
        ? "type"
        : "review";
  const model =
    scoreless || step !== "review"
      ? null
      : reviewModelForContext({ isTakeaway, occasions: activeOccasions });
  const complete = reviewRatingsComplete(model, ratings);
  const hasRatings = Object.values(ratings).some((value) => value > 0);
  const hasPhotos = draft.changes.length > 0;
  const photosOnly = hasPhotos && !hasRatings && !commentChanged;
  const canSave = photosOnly || (scoreless ? Boolean(comment.trim()) : complete);
  const busy = saving || draft.preparing || classification.saving;
  const dirty =
    hasRatings ||
    commentChanged ||
    hasPhotos ||
    (classification.saved == null && classification.selected.length > 0);

  async function close() {
    await closeFlowLayer(() => setOpen(false));
    onExit?.();
  }

  async function saveClassificationAndContinue() {
    if (busy) return;
    try {
      await classification.save();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Kunde inte spara typ av upplevelse.");
    }
  }

  const review = {
    taste: scoreless ? null : ratings.taste,
    value: scoreless ? null : ratings.value,
    service: scoreless ? null : ratings.service,
    atmosphere: scoreless ? null : ratings.atmosphere || null,
    comment: comment.trim() || null,
    reviewOccasions: classification.saved ?? undefined,
  };

  async function persistLive() {
    if (!activeGroupId) throw new Error("Ingen aktiv grupp.");
    if (!photosOnly) await saveOwnReviewForVisit(activeGroupId, visitId, review);
    return visit ? saveDraft(draft, visit, saveVisitPhoto) : { saved: [], failures: [] };
  }

  async function persistDemo() {
    let nextState = photosOnly ? state : saveOwnDemoReviewForVisit(state, visitId, review);
    const result = await savePhotoChanges(draft.changes, async (change) => {
      if ("remove" in change) throw new Error("Ogiltigt val.");
      const url = await blobToDataUrl(change.prepared.blob);
      nextState = applyPreparedVisitPhotoToDemoState(
        nextState,
        visitId,
        change.prepared,
        url,
        undefined,
        change.replace,
      );
      return url;
    });
    persistDemoState(nextState, exampleMode);
    return result;
  }

  async function save() {
    if (busy || !canSave) return;
    setSaving(true);
    try {
      const result = mode === "live" ? await persistLive() : await persistDemo();
      if (!reportPhotoErrors(result, photosOnly ? "" : "Omdömet sparades."))
        toast.success(
          photosOnly
            ? "Dina bilder är sparade."
            : scoreless
              ? "Din kommentar är tillagd."
              : "Ditt omdöme är tillagt.",
        );
      await closeFlowLayer(() => setOpen(false));
      if (mode === "live") await onSaved?.();
      onExit?.();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Kunde inte spara.");
    } finally {
      setSaving(false);
    }
  }

  const title = scoreless ? "Din kommentar" : "Ditt omdöme";
  const header = step === "review" ? null : visitRegistrationHeader(step, true);
  const missingRatings = !scoreless && !complete && dirty && !photosOnly;
  const primaryButton = "min-h-12 w-full rounded-2xl text-base";

  const footer =
    step === "guide" ? (
      <Button
        className={primaryButton}
        disabled={reviewGuidance.state !== "guide"}
        onClick={reviewGuidance.accept}
      >
        Jag förstår
      </Button>
    ) : step === "type" ? (
      <Button
        className={primaryButton}
        disabled={busy || classification.selected.length === 0}
        onClick={() => void saveClassificationAndContinue()}
      >
        {classification.saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
        Spara och fortsätt
      </Button>
    ) : (
      <div className="space-y-2">
        {missingRatings ? (
          <p id="add-review-help" className="text-center text-[13px] text-muted-foreground">
            Fyll i alla betyg för att spara.
          </p>
        ) : null}
        <Button
          className={primaryButton}
          disabled={busy || !canSave}
          aria-describedby={missingRatings ? "add-review-help" : undefined}
          onClick={() => void save()}
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {photosOnly ? "Spara bilder" : scoreless ? "Spara kommentar" : "Spara omdöme"}
        </Button>
      </div>
    );

  return (
    <>
      <Button
        ref={triggerRef}
        className="w-full"
        disabled={disabled}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {scoreless ? <MessageCircle className="h-4 w-4" /> : <Star className="h-4 w-4" />}
        {scoreless ? "Lägg till en kommentar" : "Lägg till ditt omdöme"}
      </Button>
      <FlowLayer
        open={open}
        label={title}
        title={header?.title ?? title}
        subtitle={header?.subtitle}
        stepKey={step}
        onClose={() => void close()}
        dirty={dirty}
        discardDescription={`Det du har fyllt i om besöket på ${placeName} försvinner.`}
        busy={saving || classification.saving}
        returnFocusRef={triggerRef}
        footer={footer}
      >
        {step === "guide" ? (
          <ReviewGuideStep state={reviewGuidance.state} />
        ) : (
          <div className="space-y-3">
            <VisitSummaryCard name={placeName} summary={visit ? savedVisitSummary(visit) : ""} />
            {step === "type" ? (
              <section className={FLOW_CARD}>
                <OccasionClassificationStep
                  placeName={placeName}
                  groupName={state.group.name}
                  value={classification.selected}
                  onChange={classification.setSelected}
                  disabled={busy}
                  titleAs="h3"
                  showEyebrow={false}
                  idPrefix="add-review-occasion"
                />
              </section>
            ) : (
              <>
                {classification.notice ? (
                  <p role="status" className="rounded-2xl bg-secondary/60 px-4 py-3 text-sm">
                    {classification.notice}
                  </p>
                ) : null}
                {model ? (
                  <ReviewRatingCard
                    idPrefix="add-review"
                    model={model}
                    isTakeaway={isTakeaway}
                    occasions={activeOccasions}
                    ratings={ratings}
                    onRate={(key, value) => setRatings((current) => ({ ...current, [key]: value }))}
                    onClear={() => setRatings(EMPTY_REVIEW_RATINGS)}
                    disabled={busy}
                  />
                ) : (
                  <p className="px-1 text-[13px] text-muted-foreground">{SCORELESS_VISIT_NOTE}</p>
                )}
                <ReviewCommentCard
                  id={`visit-review-comment-${visitId}`}
                  label={savedComment && !scoreless ? "Din sparade kommentar" : "Din kommentar"}
                  labelHidden={scoreless}
                  value={comment}
                  onChange={setComment}
                  readOnly={Boolean(savedComment) && !scoreless}
                  placeholder={commentPlaceholder(!scoreless)}
                  disabled={saving}
                >
                  {visit ? (
                    <VisitPhotoField
                      draft={draft}
                      visit={visit}
                      userId={state.currentUserId}
                      disabled={saving}
                    />
                  ) : null}
                </ReviewCommentCard>
              </>
            )}
          </div>
        )}
      </FlowLayer>
    </>
  );
}
