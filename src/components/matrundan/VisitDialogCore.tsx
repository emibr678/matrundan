import { Loader2 } from "lucide-react";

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
import { visitRegistrationHeader } from "@/lib/matrundan/visit-registration-flow";

import { GuestMemberLinkDialog } from "./GuestMemberLinkDialog";
import { ShareVisitDialog } from "./ShareVisitDialog";
import { useVisitRegistrationDraft } from "./useVisitRegistrationDraft";
import { VisitDuplicatePrompt } from "./VisitDuplicatePrompt";
import {
  VisitRegistrationGuideStep,
  VisitRegistrationReceipt,
  VisitRegistrationReviewStep,
  VisitRegistrationTypeStep,
  VisitRegistrationVisitStep,
} from "./VisitRegistrationSteps";
import { VisitShareExperience } from "./VisitShareExperience";

/**
 * Registrera besök i två steg i flödesskalet (Issue #577): steg 1 är det som
 * hände och steg 2 hur det var. Förklaringen för första omdömet och
 * klassificeringen är mellansteg. Kvittot ersätter toasten.
 */
export function VisitDialog({
  open,
  onOpenChange,
  placeId,
  completeNextStopOnSave = false,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  placeId: string | null;
  completeNextStopOnSave?: boolean;
}) {
  const flow = useVisitRegistrationDraft({
    open,
    onOpenChange,
    placeId,
    completeNextStopOnSave,
  });
  const { place, state, step } = flow;

  // Gästkopplingen kan ta över efter att flödet stängts.
  const continuation = (
    <>
      <ShareVisitDialog
        visitId={flow.sharePayload?.visitId ?? null}
        currentGroupId={flow.sharePayload?.groupId ?? ""}
        open={flow.sharePayload !== null}
        initialSelection={flow.sharePayload?.initialSelection ?? null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) flow.setSharePayload(null);
        }}
        onShared={() => {
          flow.resolveShareFailure();
          if (typeof window !== "undefined") {
            window.dispatchEvent(new Event("matrundan:reload"));
          }
        }}
      />
      <GuestMemberLinkDialog
        visitId={flow.guestLinkPayload?.visitId ?? null}
        sourceGroupId={flow.guestLinkPayload?.sourceGroupId ?? null}
        open={flow.guestLinkPayload !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) flow.setGuestLinkPayload(null);
        }}
      />
    </>
  );

  if (!place) return continuation;

  const header = visitRegistrationHeader(step, flow.scoredVisit);
  const shareCount = flow.shareGroupIds.length + 1;

  const footer =
    step === "visit" ? (
      <Button className="min-h-12 w-full rounded-2xl text-base" onClick={flow.continueFromVisit}>
        Fortsätt
      </Button>
    ) : step === "guide" ? (
      <Button
        className="min-h-12 w-full rounded-2xl text-base"
        disabled={flow.guideState !== "guide"}
        onClick={flow.acceptGuide}
      >
        Jag förstår
      </Button>
    ) : step === "type" ? (
      <Button
        className="min-h-12 w-full rounded-2xl text-base"
        disabled={flow.busy || flow.classification.selected.length === 0}
        onClick={() => void flow.saveClassification()}
      >
        {flow.classification.saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
        Spara och fortsätt
      </Button>
    ) : step === "review" ? (
      <div className="space-y-2">
        {flow.partialRating ? (
          <p id="visit-rating-help" className="text-center text-[13px] text-muted-foreground">
            Fyll i alla betyg eller rensa för att spara.
          </p>
        ) : null}
        <Button
          className="min-h-12 w-full rounded-2xl text-base"
          disabled={flow.busy || flow.partialRating}
          aria-describedby={flow.partialRating ? "visit-rating-help" : undefined}
          onClick={flow.submit}
        >
          {flow.busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Spara besök
        </Button>
      </div>
    ) : (
      <Button className="min-h-12 w-full rounded-2xl text-base" onClick={flow.finish}>
        Klar
      </Button>
    );

  return (
    <>
      <FlowLayer
        open={open}
        label="Registrera besök"
        title={header.title}
        subtitle={header.subtitle}
        progress={header.progress}
        stepKey={step}
        onBack={step === "visit" || step === "receipt" ? undefined : flow.goBack}
        onClose={step === "receipt" ? flow.finish : () => onOpenChange(false)}
        dirty={flow.dirty}
        discardDescription={`Det du har fyllt i om besöket på ${place.name} försvinner.`}
        busy={flow.busy && step !== "receipt"}
        footer={footer}
      >
        {step === "visit" ? (
          <VisitRegistrationVisitStep flow={flow} fromNextStop={completeNextStopOnSave} />
        ) : step === "guide" ? (
          <VisitRegistrationGuideStep flow={flow} />
        ) : step === "type" ? (
          <VisitRegistrationTypeStep flow={flow} />
        ) : step === "review" ? (
          <VisitRegistrationReviewStep flow={flow} />
        ) : (
          <VisitRegistrationReceipt flow={flow} />
        )}
      </FlowLayer>

      <AlertDialog
        open={open && flow.canShare && flow.confirmGroups}
        onOpenChange={flow.setConfirmGroups}
      >
        <AlertDialogContent className="flex max-h-[90dvh] w-[calc(100vw-1rem)] flex-col gap-0 overflow-hidden rounded-[16px] p-0 sm:rounded-lg">
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-6">
            <AlertDialogHeader className="text-left">
              <AlertDialogTitle>Spara besöket i {shareCount} grupper?</AlertDialogTitle>
              <AlertDialogDescription asChild>
                <div className="space-y-3">
                  <p>Besöket sparas i:</p>
                  <ul role="list" className="list-none space-y-2 p-0">
                    <li className="flex items-start gap-3">
                      <span aria-hidden="true" className="shrink-0">
                        {state.group.emoji}
                      </span>
                      <span className="min-w-0 break-words">{state.group.name}</span>
                    </li>
                    {flow.shareableGroups
                      .filter((group) => flow.shareGroupIds.includes(group.groupId))
                      .map((group) => (
                        <li key={group.groupId} className="flex items-start gap-3">
                          <span aria-hidden="true" className="shrink-0">
                            {group.emoji}
                          </span>
                          <span className="min-w-0 break-words">{group.name}</span>
                        </li>
                      ))}
                  </ul>
                  {flow.hasComment &&
                  flow.shareComment &&
                  flow.photoCount > 0 &&
                  flow.sharePhoto ? (
                    <p>
                      Din kommentar och {flow.photoCount}{" "}
                      {flow.photoCount === 1 ? "bild" : "bilder"} delas också.
                    </p>
                  ) : flow.hasComment && flow.shareComment ? (
                    <p>Din kommentar delas också.</p>
                  ) : flow.photoCount > 0 && flow.sharePhoto ? (
                    <p>
                      {flow.photoCount} {flow.photoCount === 1 ? "bild delas" : "bilder delas"}{" "}
                      också.
                    </p>
                  ) : null}
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <VisitShareExperience
              id="register-share-experience"
              groups={flow.unclassifiedTargets.map((group) => group.name)}
              value={flow.shareExperienceValue}
              onChange={flow.setShareExperience}
              confirmed={flow.shareExperienceConfirmed}
              onConfirmedChange={flow.setShareExperienceConfirmed}
              disabled={flow.busy}
            />
          </div>
          <AlertDialogFooter className="shrink-0 gap-2 border-t border-border/70 bg-background px-6 py-3">
            <AlertDialogCancel className="min-h-11" disabled={flow.busy}>
              Tillbaka
            </AlertDialogCancel>
            <AlertDialogAction
              className="min-h-11"
              disabled={flow.busy}
              onClick={(event) => {
                event.preventDefault();
                flow.setConfirmGroups(false);
                void flow.saveRegistration();
              }}
            >
              Spara besöket i {shareCount} grupper
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {continuation}

      <VisitDuplicatePrompt
        candidate={flow.duplicateCandidate}
        mode="register"
        busy={flow.duplicateBusy || flow.busy}
        onDismiss={() => flow.setDuplicateCandidate(null)}
        onUseExisting={() => void flow.openExistingVisit()}
        onDifferentVisit={() => void flow.registerDifferentVisit()}
      />
      {flow.shareBatch.duplicatePrompt}
    </>
  );
}
