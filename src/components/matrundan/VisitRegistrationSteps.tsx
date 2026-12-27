import * as React from "react";
import { Check, ChevronDown, UserRoundCheck } from "lucide-react";

import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { orderShareTargets, visibleShareTargets } from "@/lib/matrundan/sharing-selection";
import { OCCASION_LABEL } from "@/lib/matrundan/types";
import { formatRating } from "@/lib/matrundan/version";
import { VISIT_MEALS } from "@/lib/matrundan/visit-context";
import {
  SCORELESS_VISIT_NOTE,
  commentPlaceholder,
  othersCanAddLine,
  visitWhenLabel,
} from "@/lib/matrundan/visit-registration-flow";

import { OccasionClassificationStep } from "./OccasionClassificationStep";
import type { VisitRegistrationDraft } from "./useVisitRegistrationDraft";
import {
  FLOW_CARD,
  ReviewCommentCard,
  ReviewGuideStep,
  ReviewRatingCard,
  VisitPlaceCard,
  VisitSummaryCard,
  VisitWhenCard,
  VisitWhoCard,
} from "./VisitFlowCards";
import { VisitPhotoField } from "./VisitPhotoField";

/** Besökskortet överst i senare steg; Ändra går tillbaka till steg 1. */
function RegistrationSummary({ flow }: { flow: VisitRegistrationDraft }) {
  const count = flow.participants.length + flow.guests.length;
  return (
    <VisitSummaryCard
      name={flow.place?.name ?? ""}
      summary={`${visitWhenLabel({
        date: flow.date,
        meal: flow.meal,
        isTakeaway: flow.isTakeaway,
      })} · ${count} med`}
      onEdit={() => flow.setStep("visit")}
      disabled={flow.busy}
    />
  );
}

export function VisitRegistrationVisitStep({
  flow,
  fromNextStop,
}: {
  flow: VisitRegistrationDraft;
  fromNextStop: boolean;
}) {
  const place = flow.place!;
  const groupName = flow.state.group.name;

  return (
    <div className="space-y-3">
      <VisitPlaceCard
        name={place.name}
        line={
          fromNextStop
            ? `Nästa stopp i ${groupName}`
            : [place.area || place.city, groupName].filter(Boolean).join(" · ")
        }
      />
      <VisitWhenCard
        idPrefix="visit"
        date={flow.date}
        onDateChange={flow.setDate}
        meals={VISIT_MEALS}
        meal={flow.meal}
        onMealChange={flow.setMeal}
        showTakeaway={flow.scoredVisit}
        isTakeaway={flow.isTakeaway}
        onTakeawayChange={flow.setIsTakeaway}
        disabled={flow.busy}
      />
      <VisitWhoCard
        idPrefix="visit"
        members={flow.state.members}
        currentUserId={flow.state.currentUserId}
        selectedIds={flow.participants}
        onToggle={flow.toggleParticipant}
        guests={flow.guests}
        onRemoveGuest={flow.removeGuest}
        guestInput={{
          open: flow.guestInputOpen,
          name: flow.guestName,
          onNameChange: flow.setGuestName,
          onOpen: () => flow.setGuestInputOpen(true),
          onClose: flow.closeGuestInput,
          onAdd: flow.addGuest,
        }}
        disabled={flow.busy}
      />
    </div>
  );
}

export function VisitRegistrationGuideStep({ flow }: { flow: VisitRegistrationDraft }) {
  return <ReviewGuideStep state={flow.guideState} />;
}

export function VisitRegistrationTypeStep({ flow }: { flow: VisitRegistrationDraft }) {
  return (
    <div className="space-y-3">
      <RegistrationSummary flow={flow} />
      <section className={FLOW_CARD}>
        <OccasionClassificationStep
          placeName={flow.place?.name ?? ""}
          groupName={flow.state.group.name}
          value={flow.classification.selected}
          onChange={flow.classification.setSelected}
          disabled={flow.busy}
          titleAs="h3"
          showEyebrow={false}
          idPrefix="visit-occasion"
        />
      </section>
    </div>
  );
}

export function VisitRegistrationReviewStep({ flow }: { flow: VisitRegistrationDraft }) {
  return (
    <div className="space-y-3">
      <RegistrationSummary flow={flow} />
      {flow.classification.notice ? (
        <p role="status" className="rounded-2xl bg-secondary/60 px-4 py-3 text-sm">
          {flow.classification.notice}
        </p>
      ) : null}
      {flow.reviewModel ? (
        <ReviewRatingCard
          idPrefix="visit"
          model={flow.reviewModel}
          isTakeaway={flow.isTakeaway}
          occasions={flow.placeOccasions}
          ratings={flow.ratings}
          onRate={flow.rate}
          onClear={flow.clearRatings}
          disabled={flow.busy}
        />
      ) : null}
      {flow.scoredVisit ? null : (
        <p className="px-1 text-[13px] text-muted-foreground">{SCORELESS_VISIT_NOTE}</p>
      )}
      <ReviewCommentCard
        id="visit-comment"
        value={flow.comment}
        onChange={flow.setComment}
        placeholder={commentPlaceholder(flow.scoredVisit)}
        disabled={flow.busy}
      >
        <VisitPhotoField
          draft={flow.draft}
          userId={flow.state.currentUserId}
          disabled={flow.busy}
        />
      </ReviewCommentCard>
    </div>
  );
}

/**
 * Kvittots fråga om fler grupper (Issue #597). Inget skrivs förrän knappen
 * nederst, som då heter Lägg till i …, trycks. Kortet visas inte medan
 * grupperna hämtas eller om de inte kunde hämtas; Fler grupper på besökssidan
 * finns kvar.
 */
function ReceiptShareCard({ flow }: { flow: VisitRegistrationDraft }) {
  const [expanded, setExpanded] = React.useState(false);
  const ordered = React.useMemo(
    () => orderShareTargets(flow.shareableGroups),
    [flow.shareableGroups],
  );
  if (!flow.canShare || flow.receiptShareDone || flow.shareTargetsLoading) return null;
  const { visible, collapsed } = visibleShareTargets(ordered, flow.shareGroupIds, expanded);
  const showContent =
    flow.shareGroupIds.length > 0 && (flow.hasComment || flow.savedPhotoCount > 0);

  return (
    <section
      aria-labelledby="receipt-share-title"
      className="space-y-2.5 rounded-3xl border border-border/70 bg-card p-4"
    >
      <div>
        <h4
          id="receipt-share-title"
          className="font-display text-[17px] leading-tight font-semibold"
        >
          Lägg till i fler grupper?
        </h4>
        <p className="mt-0.5 text-[13px] text-muted-foreground">
          Besöket hamnar också i deras historik.
        </p>
      </div>
      <div className="space-y-1.5">
        {visible.map((group) => (
          <label
            key={group.groupId}
            className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl bg-secondary/40 px-3 py-2 text-sm"
          >
            <Checkbox
              checked={flow.shareGroupIds.includes(group.groupId)}
              onCheckedChange={() => flow.toggleShareGroup(group.groupId)}
              disabled={flow.receiptSharing}
              aria-label={`Lägg till besöket i ${group.name}`}
            />
            <span aria-hidden>{group.emoji || "🍽️"}</span>
            <span className="min-w-0 flex-1">
              <span className="block [overflow-wrap:anywhere]">{group.name}</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">
                {group.placeExistsInGroup ? "Stället finns i gruppen" : "Stället läggs till"}
              </span>
            </span>
          </label>
        ))}
      </div>
      {collapsed ? (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl text-sm font-medium text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          Visa alla {ordered.length} grupper
          <ChevronDown className="h-4 w-4" aria-hidden="true" />
        </button>
      ) : null}
      {showContent ? (
        <div className="space-y-1">
          {flow.hasComment ? (
            <div className="flex min-h-11 items-center justify-between gap-3">
              <Label htmlFor="receipt-share-comment" className="text-sm font-normal">
                Dela min kommentar
              </Label>
              <Switch
                id="receipt-share-comment"
                checked={flow.shareComment}
                onCheckedChange={flow.setShareComment}
                disabled={flow.receiptSharing}
              />
            </div>
          ) : null}
          {flow.savedPhotoCount > 0 ? (
            <div className="flex min-h-11 items-center justify-between gap-3">
              <Label htmlFor="receipt-share-photo" className="text-sm font-normal">
                {flow.savedPhotoCount === 1 ? "Dela min bild" : "Dela mina bilder"}
              </Label>
              <Switch
                id="receipt-share-photo"
                checked={flow.sharePhoto}
                onCheckedChange={flow.setSharePhoto}
                disabled={flow.receiptSharing}
              />
            </div>
          ) : null}
        </div>
      ) : null}
      {flow.guests.length > 0 && flow.shareGroupIds.length > 0 ? (
        <div className="flex gap-2 rounded-xl bg-secondary/40 px-3 py-2.5 text-xs text-muted-foreground">
          <UserRoundCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <p>
            Sedan kan du koppla en gäst till en medlem i en vald grupp. Personen bekräftar själv.
          </p>
        </div>
      ) : null}
    </section>
  );
}

export function VisitRegistrationReceipt({ flow }: { flow: VisitRegistrationDraft }) {
  const receipt = flow.receipt;
  if (!receipt) return null;
  const others = othersCanAddLine(receipt.otherMemberNames, receipt.scored);
  const rows: Array<[string, string]> = [
    [
      "När",
      visitWhenLabel({ date: receipt.date, meal: receipt.meal, isTakeaway: receipt.isTakeaway }),
    ],
    ["Med", receipt.participantNames.join(", ")],
    [
      "Ditt betyg",
      !receipt.scored
        ? "Inget betyg för Ett glas"
        : receipt.overall == null
          ? "Inget betyg ännu"
          : `${formatRating(receipt.overall)} av 5`,
    ],
    [
      "Kommentar",
      receipt.comment
        ? `”${receipt.comment.length > 60 ? `${receipt.comment.slice(0, 60)}…` : receipt.comment}”`
        : "Ingen",
    ],
    [
      "Bilder",
      receipt.photoCount === 0
        ? "Inga"
        : `${receipt.photoCount} ${receipt.photoCount === 1 ? "bild" : "bilder"}`,
    ],
  ];
  if (receipt.classifiedNow && receipt.classifiedNow.length > 0) {
    rows.push([
      "Typ av upplevelse",
      receipt.classifiedNow.map((occasion) => OCCASION_LABEL[occasion]).join(" och "),
    ]);
  }
  if (receipt.sharedGroupNames.length > 0) {
    // Alla grupper där besöket nu finns, med gruppen det registrerades i först.
    rows.push(["Sparat i", [receipt.groupName, ...receipt.sharedGroupNames].join(", ")]);
  }

  return (
    <div className="space-y-5 pt-4">
      <div>
        <div className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-sage/45 text-sage-foreground"
          >
            <Check className="h-5 w-5" strokeWidth={2.6} />
          </span>
          <h3 className="min-w-0 font-display text-[26px] leading-tight font-semibold [overflow-wrap:anywhere]">
            Besöket på {receipt.placeName} är sparat
          </h3>
        </div>
        {others ? (
          <p className="mt-2 text-[15px] leading-relaxed text-foreground/80">{others}</p>
        ) : null}
      </div>
      {flow.receiptAddedNames.length > 0 ? (
        <p
          role="status"
          className="flex items-start gap-2 rounded-2xl bg-sage/25 px-4 py-3 text-sm [overflow-wrap:anywhere]"
        >
          <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Besöket finns nu också i {joinNames(flow.receiptAddedNames)}.</span>
        </p>
      ) : null}
      {receipt.shareFailure ? (
        <div
          role="alert"
          className="space-y-2 rounded-2xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm"
        >
          <p>
            Besöket kunde inte läggas till i alla grupper:{" "}
            <span className="font-medium">
              {receipt.shareFailure.groups.map((group) => group.name).join(", ")}
            </span>
            .
          </p>
          <button
            type="button"
            onClick={flow.retryFailedShares}
            className="min-h-10 rounded-xl bg-background px-3 text-sm font-medium text-primary ring-1 ring-border focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            Försök igen
          </button>
        </div>
      ) : null}
      <dl className="space-y-2 rounded-3xl border border-border/70 bg-card p-4 text-[15px] leading-relaxed">
        {rows.map(([label, value]) => (
          <div key={label} className="flex gap-3">
            <dt className="w-28 shrink-0 text-muted-foreground">{label}</dt>
            <dd className="min-w-0 [overflow-wrap:anywhere]">{value}</dd>
          </div>
        ))}
      </dl>
      <ReceiptShareCard flow={flow} />
    </div>
  );
}

/** "A", "A och B", "A, B och C". */
function joinNames(names: string[]) {
  return names.length < 2
    ? (names[0] ?? "")
    : `${names.slice(0, -1).join(", ")} och ${names[names.length - 1]}`;
}
