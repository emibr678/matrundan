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
import { persistDemoState } from "@/lib/matrundan/demo-state";
import { saveOwnDemoReviewForVisit } from "@/lib/matrundan/demo-visit-participation";
import { reviewModelForContext, reviewRatingsComplete } from "@/lib/matrundan/review-model";
import { useSession } from "@/lib/matrundan/session";
import { useStore } from "@/lib/matrundan/store";
import type { Occasion, Place } from "@/lib/matrundan/types";
import {
  applyPreparedVisitPhotoToDemoState,
  blobToDataUrl,
  savePhotoChanges,
} from "@/lib/matrundan/visit-photo";
import { OccasionClassificationChoices } from "./OccasionPicker";
import { ReviewScoreFields } from "./ReviewScoreFields";
import { VisitPhotoField } from "./VisitPhotoField";
import { usePhotoDraft, reportPhotoErrors } from "./usePhotoDraft";

export function DemoAddVisitReviewDialog({
  visitId,
  place,
  placeName,
  scoreless = false,
  isTakeaway = false,
  placeOccasions = [],
  disabled = false,
  initialOpen = false,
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
  onExit?: () => void;
}) {
  const { state, updatePlaceMetadata } = useStore();
  const { exampleMode } = useSession();
  const visit = state.visits.find((item) => item.id === visitId);

  const [open, setOpen] = React.useState(initialOpen);
  const draft = usePhotoDraft(state.group.id + state.currentUserId + visit?.id + String(open));
  const [saving, setSaving] = React.useState(false);
  const [taste, setTaste] = React.useState(0);
  const [value, setValue] = React.useState(0);
  const [service, setService] = React.useState(0);
  const [atmosphere, setAtmosphere] = React.useState(0);
  const [reviewOccasions, setReviewOccasions] = React.useState<Occasion[]>([]);
  const [classificationSaved, setClassificationSaved] = React.useState(false);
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
    setReviewOccasions([]);
    setClassificationSaved(false);
    setComment(null);
  }, [open]);

  const needsInitialClassification = !scoreless && placeOccasions.length === 0;
  const classificationActive = needsInitialClassification && !classificationSaved;
  const activeOccasions = needsInitialClassification ? reviewOccasions : placeOccasions;
  const model =
    scoreless || classificationActive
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
    if (reviewOccasions.length === 0) {
      toast.error("Välj minst ett alternativ.");
      return;
    }
    if (!place) {
      toast.error("Kunde inte hitta matstället.");
      return;
    }

    setSaving(true);
    try {
      await updatePlaceMetadata(place.id, {
        categoryOverride: place.categoryOverride ?? null,
        cuisinesOverride: place.cuisinesOverride ?? null,
        occasions: reviewOccasions,
        notes: place.notes ?? null,
      });
      setClassificationSaved(true);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Kunde inte spara typ av upplevelse.");
    } finally {
      setSaving(false);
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
      let nextState = photosOnly
        ? state
        : saveOwnDemoReviewForVisit(state, visitId, {
            taste: scoreless ? null : taste,
            value: scoreless ? null : value,
            service: scoreless ? null : service,
            atmosphere: scoreless ? null : atmosphere || null,
            comment: comment.trim() || null,
            reviewOccasions:
              needsInitialClassification && reviewOccasions.length > 0
                ? reviewOccasions
                : undefined,
          });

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
      if (!reportPhotoErrors(result, photosOnly ? "" : "Omdömet sparades."))
        toast.success(
          photosOnly
            ? "Dina bilder är sparade."
            : scoreless
              ? "Din kommentar är tillagd."
              : "Ditt omdöme är tillagt.",
        );
      setOpen(false);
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
        key={classificationActive ? "classification" : "review"}
        className="max-h-[90dvh] overflow-y-auto sm:max-w-lg"
      >
        <DialogHeader>
          <DialogTitle>
            {classificationActive
              ? "Hur skulle ni beskriva matupplevelsen?"
              : scoreless
                ? "Din kommentar"
                : "Ditt omdöme"}
          </DialogTitle>
          <DialogDescription>
            {classificationActive
              ? "Välj den typ av upplevelse som bäst beskriver stället – eller två om båda passar. Valet sparas för gruppen."
              : scoreless
                ? `${placeName}. Dryckesbesöket räknas som ett besök men påverkar inte ställets betyg.`
                : placeName}
          </DialogDescription>
        </DialogHeader>

        {classificationActive ? (
          <div className="space-y-4">
            <OccasionClassificationChoices
              value={reviewOccasions}
              onChange={setReviewOccasions}
              disabled={saving}
            />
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
                disabled={saving || reviewOccasions.length === 0}
                onClick={() => void saveClassificationAndContinue()}
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Spara och fortsätt
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <>
            <div className="space-y-4">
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
                <Label htmlFor={`demo-visit-review-comment-${visitId}`}>
                  {scoreless
                    ? "Kommentar"
                    : savedComment
                      ? "Din sparade kommentar"
                      : "Kommentar (frivilligt)"}
                </Label>
                <Textarea
                  id={`demo-visit-review-comment-${visitId}`}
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
