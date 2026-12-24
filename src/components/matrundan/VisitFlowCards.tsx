import * as React from "react";
import {
  Check,
  CircleHelp,
  Coffee,
  Croissant,
  Loader2,
  Moon,
  Plus,
  Soup,
  Star,
  UtensilsCrossed,
  Wine,
  X,
  type LucideIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  deriveReviewOverall,
  filledReviewRatings,
  reviewModelIncludesAtmosphere,
  reviewRatingKeys,
  type ReviewModel,
  type ReviewRatingKey,
  type ReviewRatings,
} from "@/lib/matrundan/review-model";
import {
  OCCASION_CONTRAST_EXAMPLE,
  OCCASION_DESCRIPTION,
  OCCASION_LABEL,
  type Occasion,
  type VisitMeal,
} from "@/lib/matrundan/types";
import { cn } from "@/lib/utils";
import { formatRating } from "@/lib/matrundan/version";
import { VISIT_MEAL_LABEL } from "@/lib/matrundan/visit-context";
import {
  localIsoDate,
  ratingProgressText,
  visitDateChoice,
  type ReviewGuideState,
} from "@/lib/matrundan/visit-registration-flow";

import { FirstReviewIntro } from "./FirstReviewGuidance";
import { MemberAvatar } from "./MemberAvatar";
import { RatingInput } from "./Rating";

/**
 * Korten som Registrera besök, Lägg till och Redigera omdöme samt Redigera
 * besök delar i flödesskalet (Issue #577). De är styrda och känner inte till
 * vilket flöde de visas i.
 */

const MEAL_ICON: Record<VisitMeal, LucideIcon> = {
  frukost: Croissant,
  lunch: Soup,
  fika: Coffee,
  middag: UtensilsCrossed,
  dryck: Wine,
  kväll: Moon,
};

export const FLOW_CARD = "space-y-3.5 rounded-3xl border border-border/70 bg-card p-4";
/**
 * Åtgärder på en egen rad i ett kort, till exempel Ändra och Fler grupper.
 * Pillret är 32 px inuti en tryckyta på 44 px, så att raden inte tar mer
 * höjd än den behöver.
 */
export const PillAction = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon }
>(function PillAction({ icon: Icon, className, children, ...props }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      className={cn(
        "group shrink-0 rounded-full py-1.5 outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
      {...props}
    >
      <span className="flex h-8 items-center gap-1.5 rounded-full border border-border bg-background px-3 text-sm font-medium transition-colors group-hover:bg-secondary/60">
        <Icon className="h-4 w-4 text-primary" aria-hidden="true" />
        {children}
      </span>
    </button>
  );
});
const CARD_TITLE = "font-display text-lg leading-tight font-semibold";

export function VisitPlaceCard({ name, line }: { name: string; line: string }) {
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

/** Besökskortet överst i omdömets steg. Med `onEdit` går det att ändra besöket. */
export function VisitSummaryCard({
  name,
  summary,
  onEdit,
  disabled = false,
}: {
  name: string;
  summary: string;
  onEdit?: () => void;
  disabled?: boolean;
}) {
  const content = (
    <span className="min-w-0 flex-1">
      <span className="block font-display text-base font-semibold [overflow-wrap:anywhere]">
        {name}
      </span>
      {summary ? <span className="block text-sm text-foreground/75">{summary}</span> : null}
    </span>
  );
  const shape = "flex w-full min-w-0 items-center gap-3 rounded-2xl bg-sage/45 px-4 py-3 text-left";
  if (!onEdit) return <div className={shape}>{content}</div>;
  return (
    <button
      type="button"
      onClick={onEdit}
      disabled={disabled}
      aria-label={`Ändra besöket: ${summary}`}
      className={cn(
        shape,
        "transition-colors hover:bg-sage/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60",
      )}
    >
      {content}
      <span aria-hidden="true" className="shrink-0 text-sm font-medium">
        Ändra
      </span>
    </button>
  );
}

export function VisitWhenCard<M extends VisitMeal>({
  idPrefix,
  date,
  onDateChange,
  meals,
  meal,
  onMealChange,
  showTakeaway,
  isTakeaway,
  onTakeawayChange,
  disabled = false,
}: {
  idPrefix: string;
  date: string;
  onDateChange: (date: string) => void;
  meals: readonly M[];
  meal: M;
  onMealChange: (meal: M) => void;
  showTakeaway: boolean;
  isTakeaway: boolean;
  onTakeawayChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  const today = localIsoDate();
  const yesterday = localIsoDate(-1);
  const choice = visitDateChoice(date);
  const [otherOpen, setOtherOpen] = React.useState(false);
  const pressed = otherOpen ? "other" : choice;
  const headingId = `${idPrefix}-when-heading`;

  return (
    <section className={FLOW_CARD} aria-labelledby={headingId}>
      <h3 id={headingId} className={CARD_TITLE}>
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
            disabled={disabled}
            onClick={() => {
              if (value) onDateChange(value);
              setOtherOpen(!value);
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
      {pressed === "other" ? (
        <div className="flex items-center gap-3">
          <Label htmlFor={`${idPrefix}-date`} className="shrink-0 text-sm">
            Datum
          </Label>
          <input
            id={`${idPrefix}-date`}
            type="date"
            value={date}
            max={today}
            disabled={disabled}
            onChange={(event) => {
              if (!event.target.value) return;
              // Fältet ligger kvar även om det valda datumet råkar vara i dag.
              setOtherOpen(true);
              onDateChange(event.target.value);
            }}
            className="flex min-h-11 w-full min-w-0 flex-1 rounded-xl border border-input bg-background px-3 text-sm"
          />
        </div>
      ) : null}
      <div
        role="group"
        aria-label="Tillfälle"
        className={cn("grid gap-1.5", meals.length > 5 ? "grid-cols-3" : "grid-cols-5")}
      >
        {meals.map((option) => {
          const Icon: LucideIcon = MEAL_ICON[option];
          const active = meal === option;
          return (
            <button
              key={option}
              type="button"
              aria-pressed={active}
              disabled={disabled}
              onClick={() => onMealChange(option)}
              className={cn(
                "flex min-h-16 min-w-0 flex-col items-center justify-center gap-1 rounded-2xl border px-0.5 py-1.5 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                active
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-background hover:bg-secondary/50",
              )}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              <span className="max-w-full truncate">
                {option === "kväll" ? "Kväll (äldre)" : VISIT_MEAL_LABEL[option]}
              </span>
            </button>
          );
        })}
      </div>
      {showTakeaway ? (
        <div className="flex items-center gap-3 border-t border-border/60 pt-3">
          <div className="min-w-0 flex-1">
            <Label htmlFor={`${idPrefix}-takeaway`} className="text-[15px] font-medium">
              Hämtmat
            </Label>
            <p className="text-[13px] text-muted-foreground">Maten åts inte på plats</p>
          </div>
          <Switch
            id={`${idPrefix}-takeaway`}
            checked={isTakeaway}
            onCheckedChange={onTakeawayChange}
            disabled={disabled}
            aria-label="Markera besöket som Hämtmat"
          />
        </div>
      ) : null}
    </section>
  );
}

export interface VisitWhoMember {
  id: string;
  name: string;
  avatar?: string | null;
  avatarImage?: string | null;
  /** Tidigare medlem som finns kvar på ett befintligt besök. */
  left?: boolean;
}

export function VisitWhoCard({
  idPrefix,
  members,
  currentUserId,
  selectedIds,
  onToggle,
  guests,
  onRemoveGuest,
  guestInput,
  disabled = false,
  children,
}: {
  idPrefix: string;
  members: VisitWhoMember[];
  currentUserId: string;
  selectedIds: string[];
  onToggle: (id: string) => void;
  guests: Array<{ id: string; name: string }>;
  onRemoveGuest: (id: string) => void;
  /** Saknas när gäster inte kan ändras här, till exempel på ett delat besök. */
  guestInput?: {
    open: boolean;
    name: string;
    onNameChange: (name: string) => void;
    onOpen: () => void;
    onClose: () => void;
    onAdd: () => void;
  };
  disabled?: boolean;
  /** Rader som bara gäller det aktuella flödet. */
  children?: React.ReactNode;
}) {
  const headingId = `${idPrefix}-who-heading`;
  return (
    <section className={FLOW_CARD} aria-labelledby={headingId}>
      <h3 id={headingId} className={CARD_TITLE}>
        Vilka var med?
      </h3>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(3.75rem,1fr))] gap-x-1 gap-y-3">
        {members.map((member) => {
          const isRegistrar = member.id === currentUserId;
          const active = selectedIds.includes(member.id);
          const spokenName = member.left ? `${member.name}, tidigare medlem,` : member.name;
          return (
            <button
              key={member.id}
              type="button"
              aria-pressed={active}
              aria-label={
                isRegistrar
                  ? `${member.name}, du, deltagare`
                  : `${active ? "Ta bort" : "Lägg till"} ${spokenName} som deltagare`
              }
              disabled={isRegistrar || disabled}
              onClick={() => onToggle(member.id)}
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
              {member.left ? (
                <span className="-mt-1.5 text-center text-[11px] leading-tight text-muted-foreground">
                  Tidigare medlem
                </span>
              ) : null}
            </button>
          );
        })}
        {guests.map((guest) => {
          const guestAvatar = (
            <span className="grid h-12 w-12 place-items-center rounded-full bg-secondary text-lg font-semibold">
              {guest.name.charAt(0).toUpperCase()}
            </span>
          );
          const guestName = (
            <span className="max-w-full truncate text-[13px] font-semibold">
              {guest.name} (gäst)
            </span>
          );
          if (!guestInput) {
            return (
              <div key={guest.id} className="flex min-w-0 flex-col items-center gap-1.5 py-1">
                {guestAvatar}
                {guestName}
              </div>
            );
          }
          return (
            <button
              key={guest.id}
              type="button"
              aria-label={`Ta bort gästen ${guest.name}`}
              disabled={disabled}
              onClick={() => onRemoveGuest(guest.id)}
              className="flex min-w-0 flex-col items-center gap-1.5 rounded-2xl py-1 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <span className="relative rounded-full ring-2 ring-primary ring-offset-2 ring-offset-card">
                {guestAvatar}
                <span
                  aria-hidden="true"
                  className="absolute -right-1 -bottom-1 grid h-5 w-5 place-items-center rounded-full border-2 border-card bg-primary text-primary-foreground"
                >
                  <X className="h-3 w-3" strokeWidth={3.5} />
                </span>
              </span>
              {guestName}
            </button>
          );
        })}
        {guestInput ? (
          <button
            type="button"
            aria-label="Lägg till gäst"
            aria-expanded={guestInput.open}
            disabled={disabled || guests.length >= 10}
            onClick={guestInput.open ? guestInput.onClose : guestInput.onOpen}
            className="flex min-w-0 flex-col items-center gap-1.5 rounded-2xl py-1 text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
          >
            <span className="grid h-12 w-12 place-items-center rounded-full border-[1.5px] border-dashed border-muted-foreground/60">
              <Plus className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="text-[13px]">Gäst</span>
          </button>
        ) : null}
      </div>
      {guestInput?.open ? (
        <div className="space-y-1.5">
          <div className="flex min-w-0 items-center gap-2">
            <Label htmlFor={`${idPrefix}-guest-name`} className="sr-only">
              Gästens namn
            </Label>
            <Input
              id={`${idPrefix}-guest-name`}
              value={guestInput.name}
              maxLength={60}
              placeholder="Gästens namn"
              data-flow-escape="local"
              autoFocus
              disabled={disabled}
              className="min-h-11 min-w-0 flex-1"
              onChange={(event) => guestInput.onNameChange(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  guestInput.onAdd();
                }
                if (event.key === "Escape") {
                  event.preventDefault();
                  event.stopPropagation();
                  guestInput.onClose();
                }
              }}
            />
            <button
              type="button"
              onClick={guestInput.onAdd}
              disabled={disabled}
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
      {children}
    </section>
  );
}

/** Förklaringen inför första omdömet, eller väntan medan läget laddas. */
export function ReviewGuideStep({ state }: { state: ReviewGuideState }) {
  if (state === "guide") return <FirstReviewIntro />;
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

function OverallBadge({ overall }: { overall: number | null }) {
  return (
    <div
      role="img"
      aria-label={
        overall == null
          ? "Helheten räknas ut när alla betyg är satta"
          : `Helhet ${formatRating(overall)} av 5`
      }
      className={cn(
        "flex shrink-0 items-center gap-1.5 rounded-full py-1.5 pr-2.5 pl-2",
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
  );
}

const RATING_LABEL: Record<ReviewRatingKey, string> = {
  taste: "Smak",
  service: "Service",
  value: "Prisvärdhet",
  atmosphere: "Atmosfär",
};

export function ReviewRatingCard({
  idPrefix,
  model,
  isTakeaway,
  occasions,
  ratings,
  onRate,
  onClear,
  modelUpgrade,
  disabled = false,
}: {
  idPrefix: string;
  model: ReviewModel;
  /** Besöket är Hämtmat och betygsätts som det. */
  isTakeaway: boolean;
  /** Typerna som betyget gäller. Tomt när de inte är kända för ett äldre omdöme. */
  occasions: readonly Occasion[];
  ratings: ReviewRatings;
  onRate: (key: ReviewRatingKey, value: number) => void;
  onClear?: () => void;
  modelUpgrade?: { active: boolean; onStart: () => void; onCancel: () => void };
  disabled?: boolean;
}) {
  const [infoOpen, setInfoOpen] = React.useState(false);
  const keys = reviewRatingKeys(model);
  const filled = filledReviewRatings(model, ratings);
  const asLabels = isTakeaway ? ["Hämtmat"] : occasions.map((item) => OCCASION_LABEL[item]);
  const infoId = `${idPrefix}-rating-info`;
  const headingId = `${idPrefix}-rating-heading`;

  return (
    <section className={FLOW_CARD} aria-labelledby={headingId}>
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-3">
          <h3 id={headingId} className={CARD_TITLE}>
            Ditt betyg
          </h3>
          <OverallBadge overall={deriveReviewOverall(model, ratings)} />
        </div>
        {asLabels.length > 0 ? (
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
                aria-label={`Vad betyder ${isTakeaway ? "hämtmat" : asLabels.join(" och ")}?`}
                onClick={() => setInfoOpen((open) => !open)}
                className="-my-2.5 grid h-11 w-11 place-items-center rounded-full text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <CircleHelp className="h-4 w-4" aria-hidden="true" />
              </button>
            </span>
          </div>
        ) : null}
      </div>
      {infoOpen && asLabels.length > 0 ? (
        <div
          id={infoId}
          className="space-y-1.5 rounded-2xl bg-secondary/50 px-3.5 py-3 text-sm leading-relaxed"
        >
          {isTakeaway ? (
            <p>
              <strong className="font-semibold">Hämtmat. </strong>Betygsätts på smak, service och
              prisvärdhet.
            </p>
          ) : (
            <>
              {occasions.map((occasion) => (
                <p key={occasion}>
                  <strong className="font-semibold">{OCCASION_LABEL[occasion]}. </strong>
                  {OCCASION_DESCRIPTION[occasion]}
                </p>
              ))}
              {model === "food_v1_quick" ? (
                <p>
                  Atmosfär räknas inte med, eftersom miljön oftast spelar mindre roll på sådana
                  ställen.
                </p>
              ) : null}
              <p>{OCCASION_CONTRAST_EXAMPLE}</p>
            </>
          )}
        </div>
      ) : null}
      <div role="group" aria-label="Detaljbetyg" className="space-y-0.5">
        {keys.map((key) => (
          <RatingInput
            key={key}
            layout="row"
            size={30}
            label={RATING_LABEL[key]}
            value={ratings[key]}
            onChange={(value) => onRate(key, value)}
          />
        ))}
        {modelUpgrade?.active ? (
          <div className="rounded-2xl bg-secondary/50 px-3.5 py-2.5 text-sm">
            <p className="text-muted-foreground">
              När du sparar läggs Atmosfär till i omdömet och helhetsbetyget räknas om.
            </p>
            <Button
              type="button"
              variant="ghost"
              className="min-h-11 px-0 text-sm text-primary hover:bg-transparent"
              disabled={disabled}
              onClick={modelUpgrade.onCancel}
            >
              Ångra
            </Button>
          </div>
        ) : modelUpgrade && !reviewModelIncludesAtmosphere(model) ? (
          <div className="mt-2 border-t border-border/60 pt-3">
            <div className="text-[15px] font-medium">Atmosfär</div>
            <p className="text-[13px] text-muted-foreground">
              Ingick inte i betyget när omdömet skapades.
            </p>
            <Button
              type="button"
              variant="ghost"
              className="min-h-11 px-0 text-sm text-primary hover:bg-transparent"
              disabled={disabled}
              onClick={modelUpgrade.onStart}
            >
              Lägg till Atmosfär
            </Button>
          </div>
        ) : null}
      </div>
      <div className="-mt-1 flex items-center justify-between gap-2">
        <p aria-live="polite" className="text-[13px] text-muted-foreground">
          {ratingProgressText(filled, keys.length)}
        </p>
        {onClear && filled > 0 ? (
          <button
            type="button"
            onClick={onClear}
            disabled={disabled}
            className="min-h-10 shrink-0 px-1 text-sm font-medium text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            Rensa
          </button>
        ) : null}
      </div>
    </section>
  );
}

/** Äldre omdömen där bara helhetsbetyget sparades. */
export function LegacyOverallCard({
  idPrefix,
  overall,
  onChange,
}: {
  idPrefix: string;
  overall: number;
  onChange: (value: number) => void;
}) {
  const headingId = `${idPrefix}-rating-heading`;
  return (
    <section className={FLOW_CARD} aria-labelledby={headingId}>
      <div className="flex items-center justify-between gap-3">
        <h3 id={headingId} className={CARD_TITLE}>
          Ditt betyg
        </h3>
        <OverallBadge overall={overall > 0 ? overall : null} />
      </div>
      <RatingInput layout="row" size={30} value={overall} onChange={onChange} />
      <p className="text-[13px] leading-relaxed text-muted-foreground">
        Det här är ett äldre omdöme där bara helhetsbetyget sparades.
      </p>
    </section>
  );
}

export function ReviewCommentCard({
  id,
  label = "Din kommentar",
  labelHidden = false,
  value,
  onChange,
  placeholder,
  readOnly = false,
  disabled = false,
  children,
}: {
  id: string;
  label?: string;
  /** När stegets rubrik redan säger samma sak. */
  labelHidden?: boolean;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  readOnly?: boolean;
  disabled?: boolean;
  /** Bilderna och eventuella val som hör till kommentaren. */
  children?: React.ReactNode;
}) {
  return (
    <section className={FLOW_CARD}>
      <Label htmlFor={id} className={labelHidden ? "sr-only" : cn(CARD_TITLE, "block")}>
        {label}
      </Label>
      <Textarea
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        rows={3}
        readOnly={readOnly}
        disabled={disabled}
        placeholder={placeholder}
        className="resize-none rounded-2xl text-[15px]"
      />
      {children}
    </section>
  );
}
