import { PhotoChoices } from "./PhotoChoices";
import * as React from "react";
import { toast } from "sonner";
import { Image as ImageIcon, MessageSquare } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { listVisitShareTargets, type VisitShareTarget } from "@/lib/matrundan/live-sharing";
import { useVisitShareBatch } from "./useVisitShareBatch";
import { useStore } from "@/lib/matrundan/store";
import { inheritedShareExperience } from "@/lib/matrundan/occasions";
import { shareVisibilityLine } from "@/lib/matrundan/sharing-selection";
import { joinSwedishList } from "@/lib/matrundan/visit-registration-flow";
import { ShareGroupList } from "./ShareGroupList";

interface Props {
  visitId: string | null;
  currentGroupId: string;
  open: boolean;
  initialSelection?: {
    groupIds: string[];
    shareComment: boolean;
    sharePhoto: boolean;
    photoRevisions?: string[];
  } | null;
  onOpenChange: (open: boolean) => void;
  /** Anropas med grupperna som fick besöket, även när andra mål återstår. */
  onShared: (groups: Array<{ groupId: string; name: string }>) => Promise<void> | void;
}
function canSelect(target: VisitShareTarget) {
  return (
    !target.alreadyLinked ||
    (target.ownHasComment && !target.ownCommentShared) ||
    (target.ownHasPhoto && !target.ownPhotoShared)
  );
}
export function ShareVisitDialog({
  visitId,
  currentGroupId,
  open,
  initialSelection = null,
  onOpenChange,
  onShared,
}: Props) {
  const { state } = useStore();
  const [targets, setTargets] = React.useState<VisitShareTarget[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [selected, setSelected] = React.useState<string[]>([]);
  const [shareComment, setShareComment] = React.useState(true);
  const [revisions, setRevisions] = React.useState<string[]>([]);
  const [sharePhoto, setSharePhoto] = React.useState(true);
  const [submitting, setSubmitting] = React.useState(false);
  const [failures, setFailures] = React.useState<
    Array<{ groupId: string; name: string; message: string }>
  >([]);
  const batch = useVisitShareBatch();
  React.useEffect(() => {
    if (!open || !visitId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setTargets([]);
    setSelected([]);
    setFailures([]);
    setShareComment(initialSelection?.shareComment ?? true);
    setSharePhoto(initialSelection?.sharePhoto ?? true);
    listVisitShareTargets(visitId)
      .then((rows) => {
        if (cancelled) return;
        setTargets(rows);
        setRevisions(
          initialSelection?.photoRevisions ?? rows[0]?.ownPhotos.map((p) => p.revision) ?? [],
        );
        if (initialSelection) {
          const requested = new Set(initialSelection.groupIds);
          setSelected(
            rows
              .filter(
                (target) =>
                  target.groupId !== currentGroupId &&
                  requested.has(target.groupId) &&
                  (!target.alreadyLinked ||
                    (initialSelection.shareComment &&
                      target.ownHasComment &&
                      !target.ownCommentShared) ||
                    (initialSelection.sharePhoto && target.ownHasPhoto && !target.ownPhotoShared)),
              )
              .map((target) => target.groupId),
          );
        }
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "Kunde inte hämta grupper.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [currentGroupId, initialSelection, open, visitId]);
  const otherGroups = targets.filter((target) => target.groupId !== currentGroupId);
  const chosen = otherGroups.filter((target) => selected.includes(target.groupId));
  const visit = state.visits.find((item) => item.id === visitId);
  // Typ av upplevelse följer med från gruppen besöket delas från till mål som
  // saknar typ; befintliga typer i målgruppen lämnas orörda (#577).
  const inheritedExperience = inheritedShareExperience(
    state.group.id === currentGroupId
      ? state.places.find((place) => place.id === visit?.placeId)?.occasions
      : undefined,
  );
  const hasComment = chosen.some(
    (target) => target.ownHasComment && (!target.alreadyLinked || !target.ownCommentShared),
  );
  const choices = chosen[0]?.ownPhotos ?? [];
  const hasPhoto = choices.length > 0;
  function missing(t: VisitShareTarget) {
    return t.ownPhotos
      .filter((p) => !p.shared && revisions.includes(p.revision))
      .map((p) => p.revision);
  }

  const jobs = chosen.filter(
    (target) =>
      !target.alreadyLinked ||
      (shareComment && target.ownHasComment && !target.ownCommentShared) ||
      (sharePhoto && missing(target).length > 0),
  );
  async function submit() {
    if (!visitId || submitting || jobs.length === 0) return;
    setSubmitting(true);
    setFailures([]);
    try {
      const results = await batch.run(
        jobs.map((target) => ({
          visitId,
          groupId: target.groupId,
          label: target.name,
          alreadyLinked: target.alreadyLinked,
          shareComment: target.ownHasComment && shareComment,
          sharePhoto: sharePhoto && missing(target).length > 0,
          photoRevisions: missing(target),
          confirmedExperience: target.hasExperienceClassification ? undefined : inheritedExperience,
        })),
      );
      const successful = results.filter((result) => result.status === "success");
      const remaining = results.filter(
        (result) => result.status === "failed" || result.status === "pending",
      );
      setSelected(remaining.map((result) => result.job.groupId));
      setFailures(
        remaining.map((result) => ({
          groupId: result.job.groupId,
          name: result.job.label,
          message: result.error ?? "Inte sparat ännu.",
        })),
      );
      if (successful.length > 0) {
        setTargets((current) =>
          current.map((target) =>
            successful.some((result) => result.job.groupId === target.groupId)
              ? {
                  ...target,
                  alreadyLinked: true,
                  hasExperienceClassification:
                    target.hasExperienceClassification || inheritedExperience !== undefined,
                  ownCommentShared:
                    target.ownCommentShared || (target.ownHasComment && shareComment),
                  ownPhotos: target.ownPhotos.map((p) => ({
                    ...p,
                    shared: p.shared || (sharePhoto && revisions.includes(p.revision)),
                  })),
                  ownPhotoShared:
                    target.ownPhotoShared ||
                    (sharePhoto &&
                      target.ownPhotos.every((p) => p.shared || revisions.includes(p.revision))),
                }
              : target,
          ),
        );
        const names = joinSwedishList(successful.map((result) => result.job.label));
        toast.success(
          successful.every((result) => result.job.alreadyLinked)
            ? `Ditt innehåll finns nu också i ${names}.`
            : `Besöket finns nu också i ${names}.`,
        );
        try {
          await onShared(
            successful.map((result) => ({ groupId: result.job.groupId, name: result.job.label })),
          );
        } catch {
          toast.warning(
            "Delningen är sparad, men vyn kunde inte uppdateras. Ladda om för att se den.",
          );
        }
      }
      if (remaining.length === 0) onOpenChange(false);
    } finally {
      setSubmitting(false);
    }
  }
  // Grupper där både besöket och ditt innehåll redan finns går inte att välja;
  // de sammanfattas på en rad i stället för att se ut som ovalda grupper.
  const complete = otherGroups.filter((target) => !canSelect(target));
  const groupOptions = otherGroups.filter(canSelect).map((target) => ({
    groupId: target.groupId,
    name: target.name,
    emoji: target.emoji,
    placeExistsInGroup: target.placeExistsInGroup,
    alreadyLinked: target.alreadyLinked,
    hint: target.alreadyLinked ? "Besöket finns redan" : undefined,
    detail: shareVisibilityLine(target, state.currentUserId),
  }));
  const completeLine =
    complete.length > 0
      ? `Finns redan i ${joinSwedishList(complete.map((target) => target.name))}.`
      : null;
  const primaryLabel = submitting
    ? "Sparar…"
    : failures.length
      ? "Försök igen"
      : jobs.length === 0
        ? "Välj grupp"
        : jobs.length === 1
          ? `Lägg till i ${jobs[0].name}`
          : `Lägg till i ${jobs.length} grupper`;
  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!submitting) onOpenChange(next);
        }}
      >
        <DialogContent className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden rounded-[16px] p-0 sm:max-w-md sm:rounded-lg">
          <DialogHeader className="shrink-0 px-6 pt-6">
            <DialogTitle>Lägg till besöket i fler grupper</DialogTitle>
            <DialogDescription>Besöket hamnar också i deras historik.</DialogDescription>
          </DialogHeader>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4">
            {loading ? (
              <p role="status" className="py-6 text-sm text-muted-foreground">
                Hämtar grupper…
              </p>
            ) : error ? (
              <p role="alert" className="py-6 text-sm text-destructive">
                {error}
              </p>
            ) : otherGroups.length === 0 ? (
              <p className="py-6 text-sm text-muted-foreground">
                Du har ingen annan aktiv grupp att lägga till besöket i.
              </p>
            ) : groupOptions.length === 0 ? (
              <p className="py-6 text-sm text-muted-foreground">
                Besöket och ditt innehåll finns redan i dina andra grupper.
              </p>
            ) : (
              <ShareGroupList
                groups={groupOptions}
                selectedIds={selected}
                onToggle={(groupId) =>
                  setSelected((current) =>
                    current.includes(groupId)
                      ? current.filter((id) => id !== groupId)
                      : [...current, groupId],
                  )
                }
                disabled={submitting}
                idPrefix="share-visit"
              />
            )}
            {completeLine && groupOptions.length > 0 ? (
              <p className="-mt-2 px-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                {completeLine}
              </p>
            ) : null}
            {hasComment || hasPhoto ? (
              <div className="space-y-2 rounded-xl border border-border/70 bg-muted/30 p-3">
                {hasComment ? (
                  <div className="flex min-h-11 items-center justify-between gap-3">
                    <Label htmlFor="share-comment" className="flex items-center gap-2">
                      <MessageSquare className="h-4 w-4 shrink-0" />
                      Dela min kommentar
                    </Label>
                    <Switch
                      id="share-comment"
                      checked={shareComment}
                      onCheckedChange={setShareComment}
                      disabled={submitting}
                    />
                  </div>
                ) : null}
                {hasPhoto ? (
                  <div className="flex min-h-11 items-center justify-between gap-3">
                    <Label htmlFor="share-photo" className="flex items-center gap-2">
                      <ImageIcon className="h-4 w-4 shrink-0" />
                      {choices.length === 1 ? "Dela min bild" : "Dela mina bilder"}
                    </Label>
                    <Switch
                      id="share-photo"
                      checked={sharePhoto}
                      onCheckedChange={setSharePhoto}
                      disabled={submitting}
                    />
                  </div>
                ) : null}
                {/* Med en bild räcker reglaget; med flera väljs bilderna när reglaget är på. */}
                {hasPhoto && sharePhoto && choices.length > 1 ? (
                  <PhotoChoices
                    photos={choices}
                    selected={revisions}
                    onChange={setRevisions}
                    disabled={submitting || !sharePhoto}
                    targets={chosen}
                  />
                ) : null}
                <p className="text-xs text-muted-foreground">
                  Andras kommentarer och bilder följer inte med.
                </p>
              </div>
            ) : null}
            {failures.length > 0 ? (
              <div role="alert" className="space-y-1 text-sm">
                <p className="font-medium">De här grupperna återstår</p>
                {failures.map((failure) => (
                  <p key={failure.groupId} className="break-words text-muted-foreground">
                    {failure.name}: {failure.message}
                  </p>
                ))}
                <p className="text-xs text-muted-foreground">
                  Lyckade grupper är sparade. Försök igen med de val som återstår.
                </p>
              </div>
            ) : null}
          </div>
          <DialogFooter className="shrink-0 gap-2 border-t border-border/70 bg-background px-6 py-3">
            <Button
              variant="ghost"
              className="min-h-11"
              disabled={submitting}
              onClick={() => onOpenChange(false)}
            >
              Avbryt
            </Button>
            <Button
              className="min-h-11 min-w-0"
              onClick={() => void submit()}
              disabled={jobs.length === 0 || submitting}
            >
              <span className="min-w-0 truncate">{primaryLabel}</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {batch.duplicatePrompt}
    </>
  );
}
