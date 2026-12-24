import * as React from "react";
import {
  Check,
  ChevronDown,
  Coffee,
  Croissant,
  CircleHelp,
  Loader2,
  Plus,
  Soup,
  Star,
  UserRoundCheck,
  UsersRound,
  UtensilsCrossed,
  Wine,
  X,
  type LucideIcon,
} from "lucide-react";

import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { reviewModelIncludesAtmosphere } from "@/lib/matrundan/review-model";
import {
  OCCASION_CONTRAST_EXAMPLE,
  OCCASION_DESCRIPTION,
  OCCASION_LABEL,
} from "@/lib/matrundan/types";
import { cn } from "@/lib/utils";
import { formatRating } from "@/lib/matrundan/version";
import { VISIT_MEALS, VISIT_MEAL_LABEL } from "@/lib/matrundan/visit-context";
import {
  commentPlaceholder,
  localIsoDate,
  othersCanAddLine,
  ratingProgressText,
  visitDateChoice,
  visitWhenLabel,
} from "@/lib/matrundan/visit-registration-flow";

import { FirstReviewIntro } from "./FirstReviewGuidance";
import { MemberAvatar } from "./MemberAvatar";
import { OccasionClassificationStep } from "./OccasionClassificationStep";
import { RatingInput } from "./Rating";
import type { VisitMealChoice, VisitRegistrationDraft } from "./useVisitRegistrationDraft";
import { VisitPhotoField } from "./VisitPhotoField";

const MEAL_ICON: Record<VisitMealChoice, LucideIcon> = {
  frukost: Croissant,
  lunch: Soup,
  fika: Coffee,
  middag: UtensilsCrossed,
  dryck: Wine,
};

const CARD = "space-y-3.5 rounded-3xl border border-border/70 bg-card p-4";
const CARD_TITLE = "font-display text-lg leading-tight font-semibold";

function PlaceCard({ name, line }: { name: string; line: string }) {
  return (
    <div className="flex items-center gap-3.5 rounded-3xl bg-sage/45 p-4">
      <span
        aria-hidden="true"
        className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-background/80 text-sage-foreground"
      >
        <UtensilsCrossed className="h-6 w-6" />
      </span>
      <div className="min-w-0">
        <div className="font-display text-xl leading-tight font-semibold [overflow-wrap:anywhere]">
          {name}
        </div>
        <div className="mt-0.5 text-sm text-foreground/75 [overflow-wrap:anywhere]">{line}</div>
      </div>
    </div>
  );
}

/** Besökskortet överst i senare steg; Ändra går tillbaka till steg 1. */
function VisitSummaryCard({ flow }: { flow: VisitRegistrationDraft }) {
  const count = flow.participants.length + flow.guests.length;
  const summary = `${visitWhenLabel({
    date: flow.date,
    meal: flow.meal,
    isTakeaway: flow.isTakeaway,
  })} · ${count} med`;
  return (
    <button
      type="button"
      onClick={() => flow.setStep("visit")}
      disabled={flow.busy}
      aria-label={`Ändra besöket: ${summary}`}
      className="flex w-full min-w-0 items-center gap-3 rounded-2xl bg-sage/45 px-4 py-3 text-left transition-colors hover:bg-sage/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60"
    >
      <span className="min-w-0 flex-1">
        <span className="block font-display text-base font-semibold [overflow-wrap:anywhere]">
          {flow.place?.name}
        </span>
        <span className="block text-sm text-foreground/75">{summary}</span>
      </span>
      <span aria-hidden="true" className="shrink-0 text-sm font-medium">
        Ändra
      </span>
    </button>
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
  const today = localIsoDate();
  const yesterday = localIsoDate(-1);
  const choice = visitDateChoice(flow.date);
  const [otherOpen, setOtherOpen] = React.useState(choice === "other");
  const pressed = otherOpen ? "other" : choice;
  const area = place.area || place.city;

  return (
    <div className="space-y-3">
      <PlaceCard
        name={place.name}
        line={
          fromNextStop
            ? `Nästa stopp i ${groupName}`
            : [area, groupName].filter(Boolean).join(" · ")
        }
      />

      <section className={CARD} aria-labelledby="visit-when-heading">
        <h3 id="visit-when-heading" className={CARD_TITLE}>
          När?
        </h3>
        <div role="group" aria-label="Dag" className="flex gap-0.5 rounded-2xl bg-secondary/70 p-1">
          {(
            [
              ["today", "I dag", today],
              ["yesterday", "I går", yesterday],
              ["other", "Annat", null],
            ] as const
          ).map(([key, label, value]) => (
            <button
              key={key}
              type="button"
              aria-pressed={pressed === key}
              disabled={flow.busy}
              onClick={() => {
                if (value) {
                  flow.setDate(value);
                  setOtherOpen(false);
                } else {
                  setOtherOpen(true);
                }
              }}
              className={cn(
                "min-h-10 flex-1 rounded-xl px-2 text-sm font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                pressed === key
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        {otherOpen ? (
          <div className="flex items-center gap-3">
            <Label htmlFor="visit-date" className="shrink-0 text-sm">
              Datum
            </Label>
            <input
              id="visit-date"
              type="date"
              value={flow.date}
              max={today}
              disabled={flow.busy}
              onChange={(event) => {
                if (event.target.value) flow.setDate(event.target.value);
              }}
              className="flex min-h-11 w-full min-w-0 flex-1 rounded-xl border border-input bg-background px-3 text-sm"
            />
          </div>
        ) : null}
        <div role="group" aria-label="Tillfälle" className="grid grid-cols-5 gap-1.5">
          {VISIT_MEALS.map((meal) => {
            const Icon = MEAL_ICON[meal];
            const active = flow.meal === meal;
            return (
              <button
                key={meal}
                type="button"
                aria-pressed={active}
                disabled={flow.busy}
                onClick={() => flow.setMeal(meal)}
                className={cn(
                  "flex min-h-16 min-w-0 flex-col items-center justify-center gap-1 rounded-2xl border px-0.5 py-1.5 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background hover:bg-secondary/50",
                )}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span className="max-w-full truncate">{VISIT_MEAL_LABEL[meal]}</span>
              </button>
            );
          })}
        </div>
        {flow.scoredVisit ? (
          <div className="flex items-center gap-3 border-t border-border/60 pt-3">
            <div className="min-w-0 flex-1">
              <Label htmlFor="visit-takeaway" className="text-[15px] font-medium">
                Hämtmat
              </Label>
              <p className="text-[13px] text-muted-foreground">Maten åts inte på plats</p>
            </div>
            <Switch
              id="visit-takeaway"
              checked={flow.isTakeaway}
              onCheckedChange={flow.setIsTakeaway}
              disabled={flow.busy}
              aria-label="Markera besöket som Hämtmat"
            />
          </div>
        ) : null}
      </section>

      <section className={CARD} aria-labelledby="visit-who-heading">
        <h3 id="visit-who-heading" className={CARD_TITLE}>
          Vilka var med?
        </h3>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(3.75rem,1fr))] gap-x-1 gap-y-3">
          {flow.state.members.map((member) => {
            const isRegistrar = member.id === flow.state.currentUserId;
            const active = flow.participants.includes(member.id);
            return (
              <button
                key={member.id}
                type="button"
                aria-pressed={active}
                aria-label={
                  isRegistrar
                    ? `${member.name}, du, deltagare`
                    : `${active ? "Ta bort" : "Lägg till"} ${member.name} som deltagare`
                }
                disabled={isRegistrar || flow.busy}
                onClick={() => flow.toggleParticipant(member.id)}
                className="group flex min-w-0 flex-col items-center gap-1.5 rounded-2xl py-1 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-default"
              >
                <span
                  className={cn(
                    "relative rounded-full ring-offset-2 ring-offset-card",
                    isRegistrar
                      ? "ring-[1.5px] ring-muted-foreground/40"
                      : active
                        ? "ring-2 ring-primary"
                        : "opacity-75",
                  )}
                >
                  <MemberAvatar member={member} size={48} />
                  {active && !isRegistrar ? (
                    <span
                      aria-hidden="true"
                      className="absolute -right-1 -bottom-1 grid h-5 w-5 place-items-center rounded-full border-2 border-card bg-primary text-primary-foreground"
                    >
                      <Check className="h-3 w-3" strokeWidth={3.5} />
                    </span>
                  ) : null}
                </span>
                <span
                  className={cn(
                    "max-w-full truncate text-[13px]",
                    active ? "font-semibold text-foreground" : "text-muted-foreground",
                  )}
                >
                  {isRegistrar ? "Du" : member.name}
                </span>
              </button>
            );
          })}
          {flow.guests.map((guest) => (
            <button
              key={guest.id}
              type="button"
              aria-label={`Ta bort gästen ${guest.name}`}
              disabled={flow.busy}
              onClick={() => flow.removeGuest(guest.id)}
              className="flex min-w-0 flex-col items-center gap-1.5 rounded-2xl py-1 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <span className="relative rounded-full ring-2 ring-primary ring-offset-2 ring-offset-card">
                <span className="grid h-12 w-12 place-items-center rounded-full bg-secondary text-lg font-semibold">
                  {guest.name.charAt(0).toUpperCase()}
                </span>
                <span
                  aria-hidden="true"
                  className="absolute -right-1 -bottom-1 grid h-5 w-5 place-items-center rounded-full border-2 border-card bg-primary text-primary-foreground"
                >
                  <X className="h-3 w-3" strokeWidth={3.5} />
                </span>
              </span>
              <span className="max-w-full truncate text-[13px] font-semibold">
                {guest.name} (gäst)
              </span>
            </button>
          ))}
          <button
            type="button"
            aria-label="Lägg till gäst"
            aria-expanded={flow.guestInputOpen}
            disabled={flow.busy || flow.guests.length >= 10}
            onClick={() =>
              flow.guestInputOpen ? flow.closeGuestInput() : flow.setGuestInputOpen(true)
            }
            className="flex min-w-0 flex-col items-center gap-1.5 rounded-2xl py-1 text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
          >
            <span className="grid h-12 w-12 place-items-center rounded-full border-[1.5px] border-dashed border-muted-foreground/60">
              <Plus className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="text-[13px]">Gäst</span>
          </button>
        </div>
        {flow.guestInputOpen ? (
          <div className="space-y-1.5">
            <div className="flex min-w-0 items-center gap-2">
              <Label htmlFor="visit-guest-name" className="sr-only">
                Gästens namn
              </Label>
              <Input
                id="visit-guest-name"
                value={flow.guestName}
                maxLength={60}
                placeholder="Gästens namn"
                data-flow-escape="local"
                autoFocus
                className="min-h-11 min-w-0 flex-1"
                onChange={(event) => flow.setGuestName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    flow.addGuest();
                  }
                  if (event.key === "Escape") {
                    event.preventDefault();
                    event.stopPropagation();
                    flow.closeGuestInput();
                  }
                }}
              />
              <button
                type="button"
                onClick={flow.addGuest}
                className="min-h-11 shrink-0 rounded-xl bg-secondary px-3.5 text-sm font-medium hover:bg-secondary/80 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                Lägg till
              </button>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Gäster hör bara till besöket och visas anonymt vid delning.
            </p>
          </div>
        ) : null}
      </section>
    </div>
  );
}

export function VisitRegistrationGuideStep({ flow }: { flow: VisitRegistrationDraft }) {
  if (flow.guideState !== "guide") {
    return (
      <div
        role="status"
        className="flex min-h-32 items-center justify-center gap-2 rounded-3xl border border-border/70 bg-card p-4 text-sm text-muted-foreground"
      >
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        Förbereder omdömet…
      </div>
    );
  }
  return <FirstReviewIntro />;
}

export function VisitRegistrationTypeStep({ flow }: { flow: VisitRegistrationDraft }) {
  return (
    <div className="space-y-3">
      <VisitSummaryCard flow={flow} />
      <section className="rounded-3xl border border-border/70 bg-card p-4">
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

function RatingCard({ flow }: { flow: VisitRegistrationDraft }) {
  const [infoOpen, setInfoOpen] = React.useState(false);
  const model = flow.reviewModel;
  if (!model) return null;
  const takeaway = flow.isTakeaway;
  const asLabels = takeaway ? ["Hämtmat"] : flow.placeOccasions.map((o) => OCCASION_LABEL[o]);
  const overall = flow.reviewComplete ? flow.derivedOverall : null;
  const infoId = "visit-rating-info";

  return (
    <section className={CARD} aria-labelledby="visit-rating-heading">
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-3">
          <h3 id="visit-rating-heading" className={CARD_TITLE}>
            Ditt betyg
          </h3>
          <div
            role="img"
            aria-label={
              overall == null
                ? "Helheten räknas ut när alla betyg är satta"
                : `Helhet ${formatRating(overall)} av 5`
            }
            className={cn(
              "flex items-center gap-1.5 rounded-full py-1.5 pr-2.5 pl-2",
              overall == null ? "bg-secondary/60" : "bg-mustard/25",
            )}
          >
            <Star
              aria-hidden="true"
              className={cn(
                "h-6 w-6",
                overall == null
                  ? "fill-transparent stroke-muted-foreground/60"
                  : "fill-mustard stroke-mustard-foreground/50",
              )}
            />
            <span
              className={cn(
                "font-display text-[22px] leading-none font-semibold",
                overall == null && "text-muted-foreground",
              )}
            >
              {overall == null ? "–" : formatRating(overall)}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[13px] text-muted-foreground">Betygsätt som</span>
          <span className="inline-flex flex-wrap items-center gap-1.5">
            {asLabels.map((label) => (
              <span
                key={label}
                className="rounded-full bg-secondary px-2.5 py-0.5 text-[13px] font-medium"
              >
                {label}
              </span>
            ))}
            <button
              type="button"
              aria-expanded={infoOpen}
              aria-controls={infoId}
              aria-label={`Vad betyder ${takeaway ? "hämtmat" : asLabels.join(" och ")}?`}
              onClick={() => setInfoOpen((open) => !open)}
              className="-my-2.5 grid h-11 w-11 place-items-center rounded-full text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <CircleHelp className="h-4 w-4" aria-hidden="true" />
            </button>
          </span>
        </div>
      </div>
      {infoOpen ? (
        <div
          id={infoId}
          className="space-y-1.5 rounded-2xl bg-secondary/50 px-3.5 py-3 text-sm leading-relaxed"
        >
          {takeaway ? (
            <p>
              <strong className="font-semibold">Hämtmat. </strong>Betygsätts på smak, service och
              prisvärdhet.
            </p>
          ) : (
            <>
              {flow.placeOccasions.map((occasion) => (
                <p key={occasion}>
                  <strong className="font-semibold">{OCCASION_LABEL[occasion]}. </strong>
                  {OCCASION_DESCRIPTION[occasion]}
                </p>
              ))}
              <p>{OCCASION_CONTRAST_EXAMPLE}</p>
            </>
          )}
        </div>
      ) : null}
      <div role="group" aria-label="Detaljbetyg" className="space-y-0.5">
        <RatingInput
          layout="row"
          size={30}
          label="Smak"
          value={flow.ratings.taste}
          onChange={flow.setTaste}
        />
        <RatingInput
          layout="row"
          size={30}
          label="Service"
          value={flow.ratings.service}
          onChange={flow.setService}
        />
        <RatingInput
          layout="row"
          size={30}
          label="Prisvärdhet"
          value={flow.ratings.value}
          onChange={flow.setValue}
        />
        {reviewModelIncludesAtmosphere(model) ? (
          <RatingInput
            layout="row"
            size={30}
            label="Atmosfär"
            value={flow.ratings.atmosphere}
            onChange={flow.setAtmosphere}
          />
        ) : null}
      </div>
      <div className="-mt-1 flex items-center justify-between gap-2">
        <p
          id="visit-rating-progress"
          aria-live="polite"
          className="text-[13px] text-muted-foreground"
        >
          {ratingProgressText(flow.filledRatings, flow.totalRatings)}
        </p>
        {flow.filledRatings > 0 ? (
          <button
            type="button"
            onClick={flow.clearRatings}
            disabled={flow.busy}
            className="min-h-10 shrink-0 px-1 text-sm font-medium text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            Rensa
          </button>
        ) : null}
      </div>
    </section>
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
      <VisitSummaryCard flow={flow} />
      {flow.classification.notice ? (
        <p role="status" className="rounded-2xl bg-secondary/60 px-4 py-3 text-sm">
          {flow.classification.notice}
        </p>
      ) : null}
      {flow.scoredVisit ? (
        <RatingCard flow={flow} />
      ) : (
        <p className="px-1 text-[13px] text-muted-foreground">
          Ett glas sparas utan betyg och påverkar inte ställets betyg.
        </p>
      )}
      <section className={CARD}>
        <Label htmlFor="visit-comment" className={cn(CARD_TITLE, "block")}>
          Din kommentar
        </Label>
        <Textarea
          id="visit-comment"
          value={flow.comment}
          onChange={(event) => flow.setComment(event.target.value)}
          rows={3}
          disabled={flow.busy}
          placeholder={commentPlaceholder(flow.scoredVisit)}
          className="resize-none rounded-2xl text-[15px]"
        />
        <VisitPhotoField
          draft={flow.draft}
          userId={flow.state.currentUserId}
          disabled={flow.busy}
        />
      </section>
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
