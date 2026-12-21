import type * as React from "react";
import { Flag, ListX, NotebookPen, Pencil, Plus, Sparkles, UtensilsCrossed } from "lucide-react";
import { OccasionGuide } from "@/components/matrundan/OccasionPicker";
import { PlaceAdminDialog } from "@/components/matrundan/PlaceAdminDialog";
import { PlaceThumb } from "@/components/matrundan/PlaceCard";
import { PlaceSymbolDialog } from "@/components/matrundan/PlaceSymbolDialog";
import { RatingStars } from "@/components/matrundan/Rating";
import { Button } from "@/components/ui/button";
import { normalizeOccasionClassification } from "@/lib/matrundan/occasions";
import { formatDate } from "@/lib/matrundan/store";
import { usePlaceAdminAccess } from "@/lib/matrundan/use-place-admin-access";
import {
  CATEGORY_LABEL,
  OCCASION_DESCRIPTION,
  OCCASION_LABEL,
  type Place,
} from "@/lib/matrundan/types";
import { formatRating } from "@/lib/matrundan/version";

export type PlacePlanningStatus = "next" | "queued" | null;

export type PlaceVisitSummary = {
  visitCount: number;
  rating: { overall: number; count: number };
  latestVisitDate: string | null;
};

/**
 * Vad är det här för ställe och hur har det varit för oss? Identitet,
 * planeringsstatus, gruppens samlade betyg direkt under namnet och gruppens
 * egen beskrivning. Typografi och luft grupperar i stället för inre ramar.
 */
export function PlaceOverview({
  place,
  planningStatus,
  canChangeSymbol,
  summary,
}: {
  place: Place;
  planningStatus: PlacePlanningStatus;
  canChangeSymbol: boolean;
  summary: PlaceVisitSummary;
}) {
  const placeRemoved = place.collectionStatus === "archived";

  return (
    <>
      <div
        data-testid="place-identity-grid"
        className="grid min-h-16 grid-cols-[4rem_minmax(0,1fr)] items-center gap-x-3 min-[390px]:min-h-20 min-[390px]:grid-cols-[5rem_minmax(0,1fr)] sm:gap-x-4"
      >
        {canChangeSymbol ? (
          <PlaceSymbolDialog
            place={place}
            trigger={
              <button
                type="button"
                className="rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                aria-label={`Ändra symbol för ${place.name}`}
              >
                <PlaceThumb place={place} size="detail" />
              </button>
            }
          />
        ) : (
          <PlaceThumb place={place} size="detail" />
        )}
        <div className="min-w-0 self-center">
          <div className="flex min-h-5 flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-medium tracking-wide text-muted-foreground">
            <span>{CATEGORY_LABEL[place.category]}</span>
            {planningStatus ? <PlanningStatusChip status={planningStatus} /> : null}
          </div>
          <h1 className="font-display text-2xl font-semibold leading-tight [overflow-wrap:anywhere] md:text-3xl">
            {place.name}
          </h1>
          <PlaceVisitSummaryLine summary={summary} />
        </div>
      </div>

      {placeRemoved ? (
        <p className="mt-3 inline-flex max-w-full items-start gap-1.5 rounded-2xl border border-border/70 bg-background/50 px-2.5 py-1 text-xs font-medium">
          <ListX className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Inte längre i gruppens lista
        </p>
      ) : null}

      <PlaceGroupDescription place={place} />
    </>
  );
}

function PlaceVisitSummaryLine({ summary }: { summary: PlaceVisitSummary }) {
  const { visitCount, rating, latestVisitDate } = summary;
  return (
    <div
      data-testid="place-visit-summary"
      className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm text-muted-foreground"
    >
      {visitCount === 0 || !latestVisitDate ? (
        <span>Inga besök än</span>
      ) : (
        <>
          {rating.count > 0 ? (
            <span className="inline-flex items-center gap-1.5">
              <RatingStars value={rating.overall} size={13} />
              <span className="font-semibold text-foreground">{formatRating(rating.overall)}</span>
              <span aria-hidden="true">·</span>
            </span>
          ) : null}
          <span>{visitCount} besök</span>
          <span aria-hidden="true">·</span>
          <span>senast {formatDate(latestVisitDate)}</span>
        </>
      )}
    </div>
  );
}

function PlanningStatusChip({ status }: { status: Exclude<PlacePlanningStatus, null> }) {
  return (
    <span
      data-testid="place-planning-status"
      className="inline-flex h-5 items-center gap-1 rounded-full bg-primary/12 px-2 text-[11px] font-medium tracking-normal text-[color:color-mix(in_srgb,var(--primary)_78%,black)] dark:text-primary"
    >
      <Flag className="h-3 w-3 shrink-0" aria-hidden="true" />
      {status === "next" ? "Nästa stopp" : "På tur"}
    </span>
  );
}

/**
 * Gruppens beskrivning utan egen ram: kök, typ av upplevelse och anteckning som
 * rader med en liten symbol och gemensam textkant. Ändra finns i sidans
 * topprad; här visas bara en inbjudan när beskrivningen saknas.
 */
function PlaceGroupDescription({ place }: { place: Place }) {
  const { canOpen } = usePlaceAdminAccess(place);
  const occasions = normalizeOccasionClassification(place.occasions);
  const note = place.notes?.trim() ? place.notes : null;
  const empty = place.cuisines.length === 0 && occasions.length === 0 && !note;

  if (empty) {
    if (!canOpen || place.collectionStatus === "archived") return null;
    return (
      <div data-testid="place-group-description" className="mt-3 -ml-3">
        <PlaceAdminDialog
          place={place}
          trigger={
            <Button
              type="button"
              variant="ghost"
              aria-label="Lägg till kök, upplevelse och anteckning"
              className="min-h-11 whitespace-normal rounded-full px-3 text-left font-medium text-primary hover:bg-background/60 hover:text-primary"
            >
              <Plus className="h-4 w-4 shrink-0" />
              Lägg till kök, upplevelse och anteckning
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <section
      data-testid="place-group-description"
      aria-label="Gruppens beskrivning av stället"
      className="mt-4 space-y-2"
    >
      {place.cuisines.length > 0 ? (
        <DescriptionRow icon={<UtensilsCrossed className="h-4 w-4 text-muted-foreground" />}>
          <ul aria-label="Kök och inriktning" className="flex flex-wrap gap-x-1.5 font-medium">
            {place.cuisines.map((cuisine) => (
              <li
                key={cuisine}
                className="before:mr-1.5 before:font-normal before:text-muted-foreground before:content-['·'] first:before:content-none"
              >
                {cuisine}
              </li>
            ))}
          </ul>
        </DescriptionRow>
      ) : null}

      {occasions.length > 0 ? (
        <DescriptionRow icon={<Sparkles className="h-4 w-4 text-mustard" />}>
          {/* Hjälpknappen behåller sin tryckyta utan att göra raden högre. */}
          <div className="flex flex-wrap items-center gap-x-0.5 [&>button]:-my-3">
            <ul aria-label="Typ av upplevelse" className="flex flex-wrap gap-x-1.5 font-medium">
              {occasions.map((occasion) => (
                <li
                  key={occasion}
                  title={OCCASION_DESCRIPTION[occasion]}
                  className="before:mr-1.5 before:font-normal before:text-muted-foreground before:content-['·'] first:before:content-none"
                >
                  {OCCASION_LABEL[occasion]}
                </li>
              ))}
            </ul>
            <OccasionGuide compact />
          </div>
        </DescriptionRow>
      ) : null}

      {note ? (
        <DescriptionRow icon={<NotebookPen className="h-4 w-4 text-muted-foreground" />}>
          <p className="whitespace-pre-line leading-relaxed [overflow-wrap:anywhere]">{note}</p>
        </DescriptionRow>
      ) : null}
    </section>
  );
}

/**
 * En rad i gruppens beskrivning: en liten symbol säger vad raden är och texten
 * börjar på samma kant som de praktiska uppgifternas rader.
 */
function DescriptionRow({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[1rem_minmax(0,1fr)] gap-x-1 text-sm text-foreground/85">
      <span aria-hidden="true" className="flex h-5 items-center">
        {icon}
      </span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** Ändra i sidans topprad: gäller hela stället, inte en enskild ruta. */
export function PlaceEditButton({ place }: { place: Place }) {
  const { canOpen } = usePlaceAdminAccess(place);
  if (!canOpen) return null;
  return (
    <PlaceAdminDialog
      place={place}
      trigger={
        <Button
          type="button"
          variant="ghost"
          className="h-11 rounded-full border border-border/70 bg-background/70 px-4 shadow-sm backdrop-blur hover:bg-background"
        >
          <Pencil className="h-4 w-4" />
          Ändra
        </Button>
      }
    />
  );
}
