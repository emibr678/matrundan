import * as React from "react";
import { Loader2, Pencil } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { FlowLayer } from "@/components/ui/flow-layer";
import { Switch } from "@/components/ui/switch";
import { setReviewGroupVisibility } from "@/lib/matrundan/live-sharing";
import {
  canUpgradeReviewModelWithAtmosphere,
  effectiveReviewModel,
  reviewModelForContext,
  reviewModelIncludesAtmosphere,
  reviewModelOccasions,
  reviewRatingsComplete,
  type ReviewRatings,
} from "@/lib/matrundan/review-model";
import { useSession } from "@/lib/matrundan/session";
import { useStore } from "@/lib/matrundan/store";
import type { VisibleReview } from "@/lib/matrundan/types";
import {
  SCORELESS_VISIT_NOTE,
  commentPlaceholder,
  savedVisitSummary,
} from "@/lib/matrundan/visit-registration-flow";

import { useVisitContentImpact } from "./useVisitContentImpact";
import { VisitPhotoField } from "./VisitPhotoField";
import { usePhotoDraft, saveDraft, reportPhotoErrors } from "./usePhotoDraft";
import {
  LegacyOverallCard,
  ReviewCommentCard,
  ReviewRatingCard,
  VisitSummaryCard,
} from "./VisitFlowCards";

function savedRatings(review: VisibleReview): ReviewRatings {
  return {
    taste: review.taste ?? 0,
    service: review.service ?? 0,
    value: review.value ?? 0,
    atmosphere: review.atmosphere ?? 0,
  };
}

/** Redigera det egna omdömet i samma steg och skal som när det skrevs (Issue #577). */
export function EditReviewDialog({
  review,
  placeName,
  compact = false,
  scoreless: scorelessOverride,
  isTakeaway = false,
  onChanged,
}: {
  review: VisibleReview;
  placeName: string;
  compact?: boolean;
  scoreless?: boolean;
  isTakeaway?: boolean;
  onChanged?: () => void | Promise<void>;
}) {
  const {
    updateOwnReview,
    upgradeOwnReviewModel,
    saveVisitPhoto,
    deleteVisitPhoto,
    submitting: storeBusy,
    state,
    demoReadOnly,
  } = useStore();
  const { mode, activeGroupId } = useSession();
  const visit = state.visits.find((item) =>
    (item.visibleReviews ?? []).some((candidate) => candidate.id === review.id),
  );

  const scoreless = scorelessOverride ?? (review.overall == null && review.reviewModel == null);
  const historicalOverallOnly = review.reviewModel === "food_v0_overall";
  const activeModel = effectiveReviewModel(review.reviewModel, isTakeaway);
  const storedModelHasAtmosphere = reviewModelIncludesAtmosphere(review.reviewModel);
  const place = visit ? state.places.find((item) => item.id === visit.placeId) : undefined;
  const currentContextModel = place
    ? reviewModelForContext({ isTakeaway, occasions: place.occasions })
    : null;
  const canCompleteAtmosphere = canUpgradeReviewModelWithAtmosphere(
    review.reviewModel,
    currentContextModel,
  );

  const [open, setOpen] = React.useState(false);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const draft = usePhotoDraft(state.group.id + state.currentUserId + visit?.id + String(open));
  const [completingAtmosphere, setCompletingAtmosphere] = React.useState(false);
  const [confirmUpgradeOpen, setConfirmUpgradeOpen] = React.useState(false);
  const displayModel = completingAtmosphere ? "food_v1_atmosphere" : activeModel;
  const activeModelHasAtmosphere = reviewModelIncludesAtmosphere(displayModel);
  const [overall, setOverall] = React.useState(review.overall ?? 0);
  const [ratings, setRatings] = React.useState<ReviewRatings>(() => savedRatings(review));
  const { taste, value, service, atmosphere } = ratings;
  const [comment, setComment] = React.useState(review.comment ?? "");
  const [commentVisible, setCommentVisible] = React.useState(review.commentVisible);

  const [saving, setSaving] = React.useState(false);
  const submitting = storeBusy || saving || draft.preparing;
  const impact = useVisitContentImpact(open && mode === "live", visit?.id, state.group.id);
  const archived = state.group.lifecycleStatus === "archived";
  const complete = historicalOverallOnly
    ? Number.isInteger(overall) && overall >= 1 && overall <= 5
    : displayModel
      ? reviewRatingsComplete(displayModel, ratings)
      : scoreless;

  // Fälten fylls när flödet öppnas. En omladdning av gruppen i bakgrunden får
  // inte skriva över det som håller på att ändras.
  const filledRef = React.useRef(false);
  React.useEffect(() => {
    if (!open) {
      filledRef.current = false;
      return;
    }
    if (filledRef.current) return;
    filledRef.current = true;
    setCompletingAtmosphere(false);
    setConfirmUpgradeOpen(false);
    setOverall(review.overall ?? 0);
    setRatings(savedRatings(review));
    setComment(review.comment ?? "");
    setCommentVisible(review.commentVisible);
  }, [open, review]);

  const saved = savedRatings(review);
  const reviewChanged =
    completingAtmosphere ||
    overall !== (review.overall ?? 0) ||
    taste !== saved.taste ||
    value !== saved.value ||
    service !== saved.service ||
    atmosphere !== saved.atmosphere ||
    comment !== (review.comment ?? "") ||
    commentVisible !== review.commentVisible;
  const photosOnly = draft.changes.length > 0 && !reviewChanged;
  async function save(upgradeConfirmed = false) {
    if (submitting) return;
    if (photosOnly && visit) {
      setSaving(true);
      try {
        if (!reportPhotoErrors(await saveDraft(draft, visit, saveVisitPhoto, deleteVisitPhoto), ""))
          toast.success("Bildändringarna är sparade.");
        setOpen(false);
        await onChanged?.();
      } finally {
        setSaving(false);
      }
      return;
    }
    if (scoreless) {
      if (!comment.trim()) {
        toast.error("Kommentaren kan inte vara tom.");
        return;
      }
    } else if (!displayModel) {
      toast.error("Omdömets betygsmodell saknas.");
      return;
    } else if (!complete) {
      toast.error("Sätt alla relevanta betyg.");
      return;
    }

    if (completingAtmosphere && !upgradeConfirmed) {
      setConfirmUpgradeOpen(true);
      return;
    }

    setSaving(true);
    try {
      const reviewInput = {
        overall: historicalOverallOnly ? overall || null : null,
        taste: scoreless || historicalOverallOnly ? null : taste || null,
        value: scoreless || historicalOverallOnly ? null : value || null,
        service: scoreless || historicalOverallOnly ? null : service || null,
        atmosphere:
          scoreless || historicalOverallOnly || (!completingAtmosphere && !storedModelHasAtmosphere)
            ? null
            : activeModelHasAtmosphere
              ? atmosphere || null
              : (review.atmosphere ?? null),
        comment: comment.trim() || null,
      };

      if (completingAtmosphere) {
        await upgradeOwnReviewModel(review.id, {
          taste,
          value,
          service,
          atmosphere,
          comment: reviewInput.comment,
        });
      } else {
        await updateOwnReview(review.id, reviewInput);
      }

      let visibilityWarning: string | null = null;
      if (
        mode === "live" &&
        activeGroupId &&
        comment.trim() &&
        commentVisible !== review.commentVisible
      ) {
        try {
          await setReviewGroupVisibility(
            review.id,
            activeGroupId,
            review.ratingVisible,
            commentVisible,
          );
        } catch {
          visibilityWarning =
            "Omdömet sparades, men kommentarens synlighet i gruppen kunde inte uppdateras.";
        }
      }

      const photoFailure =
        visit &&
        reportPhotoErrors(
          await saveDraft(draft, visit, saveVisitPhoto, deleteVisitPhoto),
          "Omdömet sparades.",
        );
      const successMessage = scoreless
        ? "Din kommentar är uppdaterad."
        : "Ditt omdöme är uppdaterat.";
      if (onChanged) await onChanged();
      if (visibilityWarning) {
        toast.warning(visibilityWarning);
      } else {
        if (!photoFailure) toast.success(successMessage);
      }
      setOpen(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Kunde inte uppdatera.");
    } finally {
      setSaving(false);
    }
  }

  if (archived || demoReadOnly) return null;

  const label = scoreless ? "Redigera din kommentar" : "Redigera ditt omdöme";
  const actionLabel = scoreless ? "Redigera kommentar" : "Redigera omdöme";
  const canSave =
    photosOnly || (scoreless ? Boolean(comment.trim()) : Boolean(displayModel) && complete);
  const shownOccasions = completingAtmosphere
    ? (place?.occasions ?? [])
    : reviewModelOccasions(displayModel, place?.occasions ?? []);
  const missingRatings = !scoreless && !historicalOverallOnly && !complete;

  return (
    <>
      <Button
        ref={triggerRef}
        variant={compact ? "ghost" : "secondary"}
        aria-haspopup="dialog"
        aria-label={compact ? actionLabel : undefined}
        title={compact ? actionLabel : undefined}
        className={
          compact
            ? "grid h-11 w-11 shrink-0 place-items-center rounded-full p-0 text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
            : "w-full border border-primary/20 bg-primary/10 text-primary hover:bg-primary/15"
        }
        onClick={() => setOpen(true)}
      >
        <Pencil className={compact ? "h-[18px] w-[18px]" : "h-3.5 w-3.5"} aria-hidden="true" />
        {compact ? null : actionLabel}
      </Button>
      <FlowLayer
        open={open}
        label={label}
        title={label}
        stepKey="review"
        onClose={() => setOpen(false)}
        dirty={reviewChanged || draft.changes.length > 0}
        discardDescription={`Det du har ändrat i ${
          scoreless ? "kommentaren" : "omdömet"
        } om ${placeName} sparas inte.`}
        busy={storeBusy || saving}
        returnFocusRef={triggerRef}
        footer={
          <div className="space-y-2">
            {missingRatings ? (
              <p id="edit-review-help" className="text-center text-[13px] text-muted-foreground">
                Fyll i alla betyg för att spara.
              </p>
            ) : null}
            <Button
              className="min-h-12 w-full rounded-2xl text-base"
              disabled={submitting || !canSave}
              aria-describedby={missingRatings ? "edit-review-help" : undefined}
              onClick={() => void save()}
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {photosOnly ? "Spara bilder" : scoreless ? "Spara kommentar" : "Spara omdöme"}
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          <VisitSummaryCard name={placeName} summary={visit ? savedVisitSummary(visit) : ""} />
          {scoreless ? (
            <p className="px-1 text-[13px] text-muted-foreground">
              {visit?.meal === "dryck"
                ? SCORELESS_VISIT_NOTE
                : "Kommentaren påverkar inte ställets betyg."}
            </p>
          ) : historicalOverallOnly ? (
            <LegacyOverallCard idPrefix="edit-review" overall={overall} onChange={setOverall} />
          ) : displayModel ? (
            <ReviewRatingCard
              idPrefix="edit-review"
              model={displayModel}
              isTakeaway={isTakeaway}
              occasions={shownOccasions}
              ratings={ratings}
              onRate={(key, next) => setRatings((current) => ({ ...current, [key]: next }))}
              disabled={submitting}
              modelUpgrade={
                canCompleteAtmosphere
                  ? {
                      active: completingAtmosphere,
                      onStart: () => setCompletingAtmosphere(true),
                      onCancel: () => {
                        setCompletingAtmosphere(false);
                        setRatings((current) => ({ ...current, atmosphere: saved.atmosphere }));
                      },
                    }
                  : undefined
              }
            />
          ) : null}
          <ReviewCommentCard
            id={`edit-review-${review.id}-comment`}
            labelHidden={scoreless}
            value={comment}
            onChange={setComment}
            placeholder={commentPlaceholder(visit?.meal !== "dryck")}
            disabled={submitting}
          >
            {comment !== (review.comment ?? "") &&
            (impact?.impact?.commentSharedElsewhere || (mode === "live" && !impact?.impact)) ? (
              <p className="text-[13px] text-muted-foreground">
                {!impact?.impact
                  ? "Om kommentaren visas i andra grupper ändras texten där också."
                  : "Texten ändras även i andra grupper där din kommentar visas."}
              </p>
            ) : null}
            {mode === "live" && activeGroupId && visit?.linkType === "shared" && comment.trim() ? (
              <div className="flex min-h-11 items-center justify-between gap-3">
                <span className="text-sm">Visa kommentaren i den här gruppen</span>
                <Switch
                  aria-label="Visa kommentaren i den här gruppen"
                  checked={commentVisible}
                  onCheckedChange={setCommentVisible}
                  disabled={submitting}
                />
              </div>
            ) : null}
            {visit ? (
              <VisitPhotoField
                draft={draft}
                visit={visit}
                userId={state.currentUserId}
                disabled={submitting}
                allowRemove
              />
            ) : null}
          </ReviewCommentCard>
        </div>
      </FlowLayer>

      <AlertDialog
        open={confirmUpgradeOpen}
        onOpenChange={(nextOpen) => {
          if (!submitting) setConfirmUpgradeOpen(nextOpen);
        }}
      >
        <AlertDialogContent className="w-[calc(100vw-1rem)] max-w-md rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Lägga till Atmosfär?</AlertDialogTitle>
            <AlertDialogDescription>
              När du sparar blir Atmosfär en permanent del av omdömet och helhetsbetyget räknas om.
              Du kan ändra betyget senare, men inte ta bort Atmosfär igen.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:gap-0">
            <AlertDialogCancel disabled={submitting}>Avbryt</AlertDialogCancel>
            <AlertDialogAction disabled={submitting} onClick={() => void save(true)}>
              {submitting ? "Sparar…" : "Lägg till och spara"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
