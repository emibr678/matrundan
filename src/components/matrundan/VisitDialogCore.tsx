import { Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { FlowLayer } from "@/components/ui/flow-layer";
import { visitRegistrationHeader } from "@/lib/matrundan/visit-registration-flow";

import { GuestMemberLinkDialog } from "./GuestMemberLinkDialog";
import { ShareVisitDialog } from "./ShareVisitDialog";
import {
  useVisitRegistrationDraft,
  type VisitRegistrationDraft,
} from "./useVisitRegistrationDraft";
import { VisitDuplicatePrompt } from "./VisitDuplicatePrompt";
import {
  VisitRegistrationGuideStep,
  VisitRegistrationReceipt,
  VisitRegistrationReviewStep,
  VisitRegistrationTypeStep,
  VisitRegistrationVisitStep,
} from "./VisitRegistrationSteps";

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
  const { place, step } = flow;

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
        onShared={(groups) => {
          flow.recordReceiptShares(groups);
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
      <ReceiptFooterButton flow={flow} />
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
        busy={step === "receipt" ? flow.receiptSharing : flow.busy}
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

/**
 * Kvittots knapp (Issue #597): Klar utan valda grupper, annars Lägg till i …
 * så att ett ikryssat val inte kan förväxlas med att besöket redan är tillagt.
 */
function ReceiptFooterButton({ flow }: { flow: VisitRegistrationDraft }) {
  const chosen = flow.canShare
    ? flow.shareableGroups.filter((group) => flow.shareGroupIds.includes(group.groupId))
    : [];
  if (chosen.length === 0) {
    return (
      <Button className="min-h-12 w-full rounded-2xl text-base" onClick={flow.finish}>
        Klar
      </Button>
    );
  }
  return (
    <Button
      className="min-h-12 w-full rounded-2xl text-base"
      disabled={flow.receiptSharing}
      onClick={() => void flow.shareFromReceipt()}
    >
      {flow.receiptSharing ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
      <span className="min-w-0 truncate">
        {chosen.length === 1
          ? `Lägg till i ${chosen[0].name}`
          : `Lägg till i ${chosen.length} grupper`}
      </span>
    </Button>
  );
}
