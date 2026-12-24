import * as React from "react";
import { Check, ChevronDown, Loader2, UserRoundCheck, UsersRound } from "lucide-react";

import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { OCCASION_LABEL } from "@/lib/matrundan/types";
import { cn } from "@/lib/utils";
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

function ShareCard({ flow }: { flow: VisitRegistrationDraft }) {
  const [open, setOpen] = React.useState(flow.shareGroupIds.length > 0);
  const chosen = flow.shareableGroups
    .filter((group) => flow.shareGroupIds.includes(group.groupId))
    .map((group) => group.name);
  const panelId = "visit-share-groups";

  if (!flow.showShareSection) return null;
  if (flow.shareTargetsLoading) {
    return (
      <div
        role="status"
        className="flex min-h-11 items-center gap-2 rounded-3xl border border-border/70 bg-card px-4 py-3 text-sm text-muted-foreground"
      >
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Hämtar dina andra grupper…
      </div>
    );
  }
  if (flow.shareTargetsError) {
    return (
      <div role="alert" className="rounded-3xl border border-border/70 bg-card px-4 py-3 text-sm">
        <p>{flow.shareTargetsError}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          Besöket kan fortfarande sparas i den här gruppen.
        </p>
      </div>
    );
  }
  if (!flow.canShare) return null;

  return (
    <section className="space-y-2.5 rounded-3xl border border-border/70 bg-card p-4">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((current) => !current)}
        className="flex min-h-11 w-full items-center gap-3 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <span className="min-w-0 flex-1">
          <span className="block font-display text-[17px] leading-tight font-semibold">
            Lägg till i fler grupper
          </span>
          <span className="block text-[13px] text-muted-foreground [overflow-wrap:anywhere]">
            {chosen.length > 0 ? chosen.join(", ") : "Valfritt"}
          </span>
        </span>
        <ChevronDown
          aria-hidden="true"
          className={cn("h-5 w-5 shrink-0 transition-transform", open && "rotate-180")}
        />
      </button>
      {open ? (
        <div id={panelId} className="space-y-2.5">
          <div className="flex items-start justify-between gap-3">
            <p className="min-w-0 text-[13px] text-muted-foreground">
              Samma besök visas där, utan att {flow.state.group.name} syns.
            </p>
            <button
              type="button"
              onClick={flow.toggleAllShareGroups}
              disabled={flow.busy}
              className="min-h-8 shrink-0 text-xs font-medium text-primary underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
            >
              {flow.allShareGroupsSelected ? "Rensa val" : "Välj alla"}
            </button>
          </div>
          <div className="space-y-1.5">
            {flow.shareableGroups.map((group) => {
              const checked = flow.shareGroupIds.includes(group.groupId);
              return (
                <label
                  key={group.groupId}
                  className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl bg-secondary/40 px-3 py-2 text-sm"
                >
                  <Checkbox
                    checked={checked}
                    onCheckedChange={() => flow.toggleShareGroup(group.groupId)}
                    disabled={flow.busy}
                    aria-label={`Dela besöket med ${group.name}`}
                  />
                  <span aria-hidden>{group.emoji ?? "🍽️"}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block [overflow-wrap:anywhere]">{group.name}</span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      {group.placeExistsInGroup ? "Stället finns i gruppen" : "Stället läggs till"}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
          {flow.shareGroupIds.length > 0 && (flow.hasComment || flow.photoCount > 0) ? (
            <div className="space-y-1">
              {flow.hasComment ? (
                <div className="flex min-h-11 items-center justify-between gap-3">
                  <Label htmlFor="share-comment" className="text-sm font-normal">
                    Dela min kommentar
                  </Label>
                  <Switch
                    id="share-comment"
                    checked={flow.shareComment}
                    onCheckedChange={flow.setShareComment}
                    disabled={flow.busy}
                  />
                </div>
              ) : null}
              {flow.photoCount > 0 ? (
                <div className="flex min-h-11 items-center justify-between gap-3">
                  <Label htmlFor="share-photo" className="text-sm font-normal">
                    {flow.photoCount === 1 ? "Dela min bild" : "Dela mina bilder"}
                  </Label>
                  <Switch
                    id="share-photo"
                    checked={flow.sharePhoto}
                    onCheckedChange={flow.setSharePhoto}
                    disabled={flow.busy}
                  />
                </div>
              ) : null}
            </div>
          ) : null}
          {flow.guests.length > 0 && flow.shareGroupIds.length > 0 ? (
            <div className="flex gap-2 rounded-xl bg-secondary/40 px-3 py-2.5 text-xs text-muted-foreground">
              <UserRoundCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <p>
                Efter sparandet kan du koppla en gäst till en medlem i en vald grupp. Personen
                bekräftar själv.
              </p>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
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
      <ShareCard flow={flow} />
    </div>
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
      <span
        aria-hidden="true"
        className="grid h-14 w-14 place-items-center rounded-full bg-sage/45 text-sage-foreground"
      >
        <Check className="h-7 w-7" strokeWidth={2.6} />
      </span>
      <div>
        <h3 className="font-display text-[26px] leading-tight font-semibold [overflow-wrap:anywhere]">
          Besöket på {receipt.placeName} är sparat
        </h3>
        {others ? (
          <p className="mt-2 text-[15px] leading-relaxed text-foreground/80">{others}</p>
        ) : null}
      </div>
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
      {receipt.shareLater && flow.canShare ? (
        <button
          type="button"
          onClick={flow.shareFromReceipt}
          className="flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-border bg-background px-4 text-sm font-medium text-foreground transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <UsersRound className="h-4 w-4" aria-hidden="true" />
          Lägg till besöket i en annan grupp
        </button>
      ) : null}
    </div>
  );
}
