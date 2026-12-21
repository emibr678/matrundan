import { Flag, ListX, Pencil, Plus } from "lucide-react";
import { OccasionGuide } from "@/components/matrundan/OccasionPicker";
import { PlaceAdminDialog } from "@/components/matrundan/PlaceAdminDialog";
import { PlaceThumb } from "@/components/matrundan/PlaceCard";
import { PlaceSymbolDialog } from "@/components/matrundan/PlaceSymbolDialog";
import { Button } from "@/components/ui/button";
import { normalizeOccasionClassification } from "@/lib/matrundan/occasions";
import { usePlaceAdminAccess } from "@/lib/matrundan/use-place-admin-access";
import {
  CATEGORY_LABEL,
  OCCASION_DESCRIPTION,
  OCCASION_LABEL,
  type Place,
} from "@/lib/matrundan/types";

export type PlacePlanningStatus = "next" | "queued" | null;

/**
 * Vad är det här för ställe? Identitet, planeringsstatus och gruppens egen
 * beskrivning (kök, typ av upplevelse och anteckning) med Ändra i samma ruta.
 * Gemensamma praktiska uppgifter renderas separat med sina egna handlingar.
 */
export function PlaceOverview({
  place,
  planningStatus,
  canChangeSymbol,
}: {
  place: Place;
  planningStatus: PlacePlanningStatus;
  canChangeSymbol: boolean;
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
 * Gruppens beskrivning. Ändra ligger i rutans övre hörn så att den uppfattas
 * gälla hela rutan: kök, typ av upplevelse och anteckning.
 */
function PlaceGroupDescription({ place }: { place: Place }) {
  const { canOpen } = usePlaceAdminAccess(place);
  const occasions = normalizeOccasionClassification(place.occasions);
  const note = place.notes?.trim() ? place.notes : null;
  const empty = place.cuisines.length === 0 && occasions.length === 0 && !note;

  if (empty && !canOpen) return null;

  if (empty) {
    return (
      <div data-testid="place-group-description" className="mt-4">
        <PlaceAdminDialog
          place={place}
          trigger={
            <Button
              type="button"
              variant="outline"
              className="min-h-11 w-full justify-start whitespace-normal rounded-2xl border-dashed bg-background/35 text-left font-medium text-primary hover:bg-background/60"
            >
              {place.collectionStatus === "archived" ? (
                <>
                  <Pencil className="h-4 w-4 shrink-0" />
                  Ändra
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4 shrink-0" />
                  Lägg till kök, upplevelse och anteckning
                </>
              )}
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
      className="mt-4 flow-root rounded-2xl border border-border/60 bg-background/35 p-3"
    >
      {canOpen ? (
        // Flyter i rutans övre hörn så att chipsen bryts runt knappen i stället
        // för att hela första raden smalnar av.
        <div className="float-right -mr-2 -mt-2 ml-1">
          <PlaceAdminDialog
            place={place}
            trigger={
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="min-h-11 rounded-full px-3 text-muted-foreground hover:text-foreground"
              >
                <Pencil className="h-4 w-4" />
                Ändra
              </Button>
            }
          />
        </div>
      ) : null}

      <div className="space-y-2">
        {place.cuisines.length > 0 ? (
          <ul aria-label="Kök och inriktning" className="-mb-1.5 pt-0.5">
            {place.cuisines.map((cuisine) => (
              <li
                key={cuisine}
                className="mb-1.5 mr-1.5 inline-block rounded-full bg-secondary px-2.5 py-0.5 text-xs font-semibold text-secondary-foreground"
              >
                {cuisine}
              </li>
            ))}
          </ul>
        ) : null}

        {occasions.length > 0 ? (
          <div className={place.cuisines.length > 0 ? "-my-1.5 clear-right" : "-my-1.5"}>
            <ul aria-label="Typ av upplevelse" className="inline">
              {occasions.map((occasion) => (
                <li
                  key={occasion}
                  title={OCCASION_DESCRIPTION[occasion]}
                  className="mr-1.5 inline-block rounded-full border border-mustard/60 bg-mustard/25 px-2.5 py-0.5 align-middle text-xs font-semibold text-mustard-foreground"
                >
                  {OCCASION_LABEL[occasion]}
                </li>
              ))}
            </ul>
            <span className="inline-block align-middle">
              <OccasionGuide compact />
            </span>
          </div>
        ) : null}

        {note ? (
          <div>
            <div className="text-[11px] font-medium text-muted-foreground">Gruppens anteckning</div>
            <p className="mt-0.5 whitespace-pre-line text-sm leading-relaxed [overflow-wrap:anywhere]">
              {note}
            </p>
          </div>
        ) : null}
      </div>
    </section>
  );
}
