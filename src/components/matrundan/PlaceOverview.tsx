import { Flag, ListX, Pencil, Plus, Star } from "lucide-react";
import { OccasionGuide } from "@/components/matrundan/OccasionPicker";
import { ClosedBadge } from "@/components/matrundan/ClosedBadge";
import { PlaceAdminDialog } from "@/components/matrundan/PlaceAdminDialog";
import { PlaceThumb } from "@/components/matrundan/PlaceCard";
import { placeSymbolRadiusClass } from "@/components/matrundan/PlaceSymbolArt";
import { cuisinesBySymbol } from "@/lib/matrundan/place-symbol";
import { PlaceSymbolDialog } from "@/components/matrundan/PlaceSymbolDialog";
import { usePlacePracticalInfo } from "@/components/matrundan/PlacePracticalInfoContext";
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
import { cn } from "@/lib/utils";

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
  belowPhotos,
}: {
  place: Place;
  planningStatus: PlacePlanningStatus;
  canChangeSymbol: boolean;
  summary: PlaceVisitSummary;
  /** Gruppens bilder ligger direkt ovanför; symbolen lappar då över dem. */
  belowPhotos: boolean;
}) {
  // Adressen kan ha uppdaterats från kartan utan att gruppens ställe hunnit laddas om.
  const { effectivePlace, closed } = usePlacePracticalInfo();
  const hasChip = closed || planningStatus !== null;
  const placeRemoved = place.collectionStatus === "archived";
  const [area, city] = placeLocality(effectivePlace);

  return (
    <>
      <div
        data-testid="place-identity-grid"
        className={cn(
          "grid grid-cols-[4rem_minmax(0,1fr)] gap-x-3 min-[390px]:grid-cols-[5rem_minmax(0,1fr)] sm:gap-x-4",
          belowPhotos ? "items-start" : "min-h-16 items-center min-[390px]:min-h-20",
        )}
      >
        <div
          className={cn(
            "grid",
            belowPhotos &&
              cn(
                "relative z-10 -mt-10 bg-secondary ring-4 ring-secondary min-[390px]:-mt-11",
                placeSymbolRadiusClass(place.category),
              ),
          )}
        >
          {canChangeSymbol ? (
            <PlaceSymbolDialog
              place={place}
              trigger={
                <button
                  type="button"
                  className={cn(
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                    placeSymbolRadiusClass(place.category),
                  )}
                  aria-label={`Ändra symbol för ${place.name}`}
                >
                  <PlaceThumb place={place} size="detail" />
                </button>
              }
            />
          ) : (
            <PlaceThumb place={place} size="detail" />
          )}
        </div>
        <div className={cn("min-w-0", belowPhotos ? "-mt-1" : "self-center")}>
          {/* Märket får plats på samma rad, så att inget flyttas när stället föreslås:
              orten kortas i stället, och hela adressen står längst ner på sidan. */}
          <div className="flex min-h-5 items-center gap-x-2 text-xs font-medium text-muted-foreground">
            <span
              data-testid="place-type-and-locality"
              className={cn(hasChip ? "min-w-0 truncate" : "[overflow-wrap:anywhere]")}
            >
              {CATEGORY_LABEL[place.category]}
              {area ? ` · ${area}` : ""}
              {city ? <span className={cn(hasChip && "max-sm:hidden")}>{`, ${city}`}</span> : null}
            </span>
            {closed ? <ClosedBadge /> : null}
            {planningStatus ? <PlanningStatusChip status={planningStatus} /> : null}
          </div>
          <h1 className="font-display text-[1.375rem] font-semibold leading-tight hyphens-auto [overflow-wrap:anywhere] min-[380px]:text-2xl md:text-3xl">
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

/** Område och ort, till exempel Norrmalm och Stockholm. Området upprepas inte när det är samma som orten. */
function placeLocality(place: Pick<Place, "area" | "city">): string[] {
  const parts = [place.area?.trim(), place.city?.trim()].filter(Boolean) as string[];
  return parts.filter(
    (part, index) =>
      parts.findIndex((other) => other.toLowerCase() === part.toLowerCase()) === index,
  );
}

function PlaceVisitSummaryLine({ summary }: { summary: PlaceVisitSummary }) {
  const { visitCount, rating, latestVisitDate } = summary;
  // Punkten före varje del ligger i en vänsterkant som klipps, så att den bara
  // syns mellan delar på samma rad och aldrig först eller sist på en rad.
  const part =
    "relative pl-3 before:absolute before:left-1 before:top-1/2 before:-translate-y-1/2 before:content-['·']";
  return (
    <div
      data-testid="place-visit-summary"
      className="mt-1 overflow-hidden text-[13px] text-muted-foreground"
    >
      {visitCount === 0 || !latestVisitDate ? (
        <span>Inga besök än</span>
      ) : (
        <div className="-ml-3 flex flex-wrap items-center gap-y-0.5">
          {rating.count > 0 ? (
            <span className={cn(part, "inline-flex items-center gap-1")}>
              <Star
                aria-hidden="true"
                className="size-3.5 fill-mustard stroke-mustard-foreground/50"
              />
              <span className="font-semibold text-foreground">
                <span className="sr-only">Betyg </span>
                {formatRating(rating.overall)}
              </span>
            </span>
          ) : null}
          <span className={part}>{visitCount} besök</span>
          <span className={part}>senast {formatDate(latestVisitDate.slice(0, 10))}</span>
        </div>
      )}
    </div>
  );
}

function PlanningStatusChip({ status }: { status: Exclude<PlacePlanningStatus, null> }) {
  return (
    <span
      data-testid="place-planning-status"
      className="inline-flex h-5 shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-primary/12 px-2 text-[11px] font-medium tracking-normal text-[color:color-mix(in_srgb,var(--primary)_78%,black)] dark:text-primary"
    >
      <Flag className="h-3 w-3 shrink-0" aria-hidden="true" />
      {status === "next" ? "Nästa ställe" : "Förslag"}
    </span>
  );
}

/**
 * Gruppens beskrivning utan egen ram: kök som neutrala pills och typ av
 * upplevelse som gula pills (Matrundans egen dimension) på var sin rad, och
 * anteckningen som vanlig text. Ändra finns i sidans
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
        <ul aria-label="Kök och inriktning" className="flex flex-wrap gap-1.5">
          {cuisinesBySymbol(place).map((cuisine) => (
            <li
              key={cuisine}
              className="rounded-full border border-foreground/15 bg-secondary px-2.5 py-0.5 text-xs font-semibold text-secondary-foreground"
            >
              {cuisine}
            </li>
          ))}
        </ul>
      ) : null}

      {occasions.length > 0 ? (
        // Hjälpknappen behåller sin tryckyta utan att göra raden högre.
        <div className="flex flex-wrap items-center gap-x-0.5 [&>button]:-my-3">
          <ul aria-label="Typ av upplevelse" className="mr-1 flex flex-wrap gap-1.5">
            {occasions.map((occasion) => (
              <li
                key={occasion}
                title={OCCASION_DESCRIPTION[occasion]}
                className="rounded-full border border-mustard/60 bg-mustard/25 px-2.5 py-0.5 text-xs font-semibold text-mustard-foreground"
              >
                {OCCASION_LABEL[occasion]}
              </li>
            ))}
          </ul>
          <OccasionGuide compact />
        </div>
      ) : null}

      {note ? (
        <p className="!mt-3 whitespace-pre-line text-sm leading-relaxed [overflow-wrap:anywhere]">
          {note}
        </p>
      ) : null}
    </section>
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
