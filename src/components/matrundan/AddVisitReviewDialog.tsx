import * as React from "react";
import { Loader2, MessageCircle, Star } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { saveOwnReviewForVisit } from "@/lib/matrundan/live-visit-participation";
import { reviewModelForContext, reviewRatingsComplete } from "@/lib/matrundan/review-model";
import { useSession } from "@/lib/matrundan/session";
import { useStore } from "@/lib/matrundan/store";
import type { Occasion, Place } from "@/lib/matrundan/types";

import { FirstReviewGuidance } from "./FirstReviewGuidance";
import { OccasionClassificationStep } from "./OccasionClassificationStep";
import { useOccasionClassification } from "./useOccasionClassification";
import { ReviewScoreFields } from "./ReviewScoreFields";
import { VisitPhotoField } from "./VisitPhotoField";
import { usePhotoDraft, saveDraft, reportPhotoErrors } from "./usePhotoDraft";
import { useReviewContextGate } from "./useReviewContextGate";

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
  onExit?: () => void;
}) {
  const { activeGroupId } = useSession();
  const { state, saveVisitPhoto } = useStore();
  const visit = state.visits.find((item) => item.id === visitId);

  const [open, setOpen] = React.useState(initialOpen);
  const draft = usePhotoDraft(state.group.id + state.currentUserId + visit?.id + String(open));
  const [saving, setSaving] = React.useState(false);
  const [taste, setTaste] = React.useState(0);
  const [value, setValue] = React.useState(0);
  const [service, setService] = React.useState(0);
  const [atmosphere, setAtmosphere] = React.useState(0);
  const classification = useOccasionClassification(place?.id);
  const resetClassification = classification.reset;
  const savedComment = visit?.visibleReviews?.find(
    (review) => review.userId === state.currentUserId,
  )?.comment;
  const [draftComment, setComment] = React.useState<string | null>(null);
  const comment = draftComment ?? savedComment ?? "";

  React.useEffect(() => {
    if (open) return;
    setTaste(0);
    setValue(0);
    setService(0);
    setAtmosphere(0);
    resetClassification();
    setComment(null);
  }, [open, resetClassification]);

  // Issue #577: typen väljs bara för besök på plats. Hämtmat betygsätts ändå entydigt.
  const needsInitialClassification = !scoreless && !isTakeaway && placeOccasions.length === 0;
  const activeOccasions = classification.saved ?? placeOccasions;

  const reviewGuidance = useReviewContextGate({
    open,
    eligible: !scoreless,
  });
  const firstGuidanceActive = reviewGuidance.state === "guide";
  const firstGuidanceLoading = reviewGuidance.state === "loading";
  const guidanceBlocking = firstGuidanceActive || firstGuidanceLoading;
  const classificationActive =
    !guidanceBlocking && needsInitialClassification && classification.saved == null;
  const reviewActive = scoreless || (!guidanceBlocking && !classificationActive);

  const model =
    scoreless || !reviewActive
      ? null
      : reviewModelForContext({
          isTakeaway,
          occasions: activeOccasions,
        });
  const complete = reviewRatingsComplete(model, {
    taste,
    service,
    value,
    atmosphere,
  });

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    if (!nextOpen && open && !saving) onExit?.();
  }

  async function saveClassificationAndContinue() {
    try {
      await classification.save();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Kunde inte spara typ av upplevelse.");
    }
  }

  const photosOnly =
    !!draft.changes.length &&
    !taste &&
    !value &&
    !service &&
    !atmosphere &&
    comment === (savedComment ?? "");
  async function save() {
    if (saving || draft.preparing) return;
    if (!activeGroupId) {
      toast.error("Ingen aktiv grupp.");
      return;
    }
    if (!photosOnly && scoreless) {
      if (!comment.trim()) {
        toast.error("Skriv en kommentar först.");
        return;
      }
    } else if (!photosOnly && (!model || !complete)) {
      toast.error("Sätt alla relevanta betyg.");
      return;
    }

    setSaving(true);
    try {
      if (!photosOnly)
        await saveOwnReviewForVisit(activeGroupId, visitId, {
          taste: scoreless ? null : taste,
          value: scoreless ? null : value,
          service: scoreless ? null : service,
          atmosphere: scoreless ? null : atmosphere || null,
          comment: comment.trim() || null,
          reviewOccasions: classification.saved ?? undefined,
        });

      const result = visit
        ? await saveDraft(draft, visit, saveVisitPhoto)
        : { saved: [], failures: [] };
      if (!reportPhotoErrors(result, photosOnly ? "" : "Omdömet sparades."))
        toast.success(
          photosOnly
            ? "Dina bilder är sparade."
            : scoreless
              ? "Din kommentar är tillagd."
              : "Ditt omdöme är tillagt.",
        );
      setOpen(false);
      await onSaved?.();
      onExit?.();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Kunde inte spara.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button className="w-full" disabled={disabled}>
          {scoreless ? <MessageCircle className="h-4 w-4" /> : <Star className="h-4 w-4" />}
          {scoreless ? "Lägg till en kommentar" : "Lägg till ditt omdöme"}
        </Button>
      </DialogTrigger>
      <DialogContent
        key={
          firstGuidanceLoading
            ? "guidance-loading"
            : firstGuidanceActive
              ? "guidance"
              : classificationActive
                ? "classification"
                : "review"
        }
        className="max-h-[90dvh] overflow-y-auto sm:max-w-lg"
      >
        {classificationActive ? null : (
          <DialogHeader>
            <DialogTitle>
              {firstGuidanceLoading
                ? "Ditt omdöme"
                : firstGuidanceActive
                  ? "Innan du sätter betyg"
                  : scoreless
                    ? "Din kommentar"
                    : "Ditt omdöme"}
            </DialogTitle>
            {firstGuidanceLoading ? (
              <DialogDescription>Förbereder omdömet…</DialogDescription>
            ) : firstGuidanceActive ? (
              <DialogDescription className="sr-only">
                Kort introduktion till Typ av upplevelse och omdömen.
              </DialogDescription>
            ) : (
              <DialogDescription>
                {scoreless
                  ? `${placeName}. Dryckesbesöket räknas som ett besök men påverkar inte ställets betyg.`
                  : placeName}
              </DialogDescription>
            )}
          </DialogHeader>
        )}

        {firstGuidanceLoading ? (
          <div
            role="status"
            className="flex min-h-24 items-center justify-center gap-2 text-sm text-muted-foreground"
          >
            <Loader2 className="h-4 w-4 animate-spin" />
            Förbereder omdömet…
          </div>
        ) : firstGuidanceActive ? (
          <FirstReviewGuidance disabled={saving} onContinue={reviewGuidance.accept} />
        ) : classificationActive ? (
          <div className="space-y-4">
            <OccasionClassificationStep
              placeName={placeName}
              groupName={state.group.name}
              value={classification.selected}
              onChange={classification.setSelected}
              disabled={classification.saving}
              titleAs={DialogTitle}
              descriptionAs={DialogDescription}
            />
            <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
              <Button
                variant="ghost"
                disabled={classification.saving}
                onClick={() => {
                  setOpen(false);
                  onExit?.();
                }}
              >
                Avbryt
              </Button>
              <Button
                disabled={classification.saving || classification.selected.length === 0}
                onClick={() => void saveClassificationAndContinue()}
              >
                {classification.saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Spara och fortsätt
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <>
            <div className="space-y-4">
              {classification.notice ? (
                <p role="status" className="rounded-xl bg-secondary/60 px-3 py-2.5 text-sm">
                  {classification.notice}
                </p>
              ) : null}
              {!scoreless && model ? (
                <ReviewScoreFields
                  model={model}
                  contextOccasions={activeOccasions}
                  taste={taste}
                  service={service}
                  value={value}
                  atmosphere={atmosphere}
                  onTasteChange={setTaste}
                  onServiceChange={setService}
                  onValueChange={setValue}
                  onAtmosphereChange={setAtmosphere}
                />
              ) : null}

              <div className="space-y-1.5">
                <Label htmlFor={`visit-review-comment-${visitId}`}>
                  {scoreless
                    ? "Kommentar"
                    : savedComment
                      ? "Din sparade kommentar"
                      : "Kommentar (frivilligt)"}
                </Label>
                <Textarea
                  id={`visit-review-comment-${visitId}`}
                  value={comment}
                  onChange={(event) => setComment(event.target.value)}
                  readOnly={Boolean(savedComment) && !scoreless}
                  rows={3}
                  placeholder="En liten minnesnotering…"
                />
              </div>

              {visit ? (
                <VisitPhotoField
                  draft={draft}
                  visit={visit}
                  userId={state.currentUserId}
                  disabled={saving}
                />
              ) : null}
            </div>

            <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
              <Button
                variant="ghost"
                disabled={saving}
                onClick={() => {
                  setOpen(false);
                  onExit?.();
                }}
              >
                Avbryt
              </Button>
              <Button
                disabled={
                  saving ||
                  draft.preparing ||
                  (!photosOnly && (scoreless ? !comment.trim() : !model || !complete))
                }
                onClick={() => void save()}
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {photosOnly ? "Spara bilder" : scoreless ? "Spara kommentar" : "Spara omdöme"}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
