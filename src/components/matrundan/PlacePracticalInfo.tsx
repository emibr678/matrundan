import * as React from "react";
import { PlaceDataAttribution } from "./PlaceDataAttribution";
import { ChevronDown, Clock3, Globe2, Loader2, MapPin, Pencil, Plus } from "lucide-react";

import { PlaceExternalLink } from "./PlaceExternalLink";
import { PlaceLocationRefresh } from "./PlaceLocationRefresh";
import { PlacePracticalInfoDialog } from "./PlacePracticalInfoDialog";
import { PlacePracticalInfoProvider, usePlacePracticalInfo } from "./PlacePracticalInfoContext";
import { Button } from "@/components/ui/button";
import {
  openingHoursDaySummary,
  openingHoursForDate,
  type OpeningHoursSchedule,
} from "@/lib/matrundan/opening-hours";
import {
  groupOpeningHoursLookStale,
  practicalSourceLabel,
} from "@/lib/matrundan/practical-info-resolution";
import { googleMapsUrl } from "@/lib/matrundan/store";
import { useSession } from "@/lib/matrundan/session";
import { cn } from "@/lib/utils";

export { PlacePracticalInfoProvider };

export function OpeningHoursScheduleList({
  schedule,
  timezone,
}: {
  schedule: OpeningHoursSchedule;
  timezone: string | null;
}) {
  const today = openingHoursForDate(schedule, new Date(), timezone);

  return (
    <>
      <dl className="space-y-1.5 text-sm">
        {schedule.days.map((day) => (
          <div key={day.code} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3">
            <dt className={day.code === today.code ? "font-medium" : "text-muted-foreground"}>
              {day.label}
            </dt>
            <dd className="max-w-[11rem] text-right [overflow-wrap:anywhere]">
              {openingHoursDaySummary(day)}
            </dd>
          </div>
        ))}
      </dl>
      {schedule.partiallyParsed ? (
        <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
          Specialdagar eller ovanliga regler kan avvika. Kontrollera gärna ställets egen information
          före besöket.
        </p>
      ) : null}
    </>
  );
}

function AddWebsiteButton({ compact = false }: { compact?: boolean }) {
  return (
    <PlacePracticalInfoDialog
      focus="website"
      trigger={
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={cn(
            "min-h-11 justify-start text-sm font-medium text-primary",
            compact ? "h-full w-full gap-1 rounded-none pl-2 pr-3" : "gap-2 px-2",
          )}
          aria-label="Lägg till webbplats"
        >
          <Plus className="h-4 w-4 shrink-0" />
          <span className="truncate">Webbplats</span>
        </Button>
      }
    />
  );
}

export function PlaceWebsiteInfo({ compact = false }: { compact?: boolean }) {
  const { place, websiteUrl, canEdit, websitePending, practicalInfoError, loadPracticalInfo } =
    usePlacePracticalInfo();

  if (websitePending) {
    return (
      <div className="flex min-h-11 items-center gap-2 px-3 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
        <span className="truncate">Hämtar…</span>
      </div>
    );
  }

  if (websiteUrl) {
    // I den kompakta raden med penna ryms inte en extra extern-symbol: den
    // hamnade i pennans tryckyta. Länken klipper i stället för att flöda över.
    const withEdit = canEdit;
    const link = (
      <PlaceExternalLink
        href={websiteUrl}
        target="_blank"
        rel="noreferrer"
        icon={Globe2}
        tail="Webbplats"
        hideExternalIcon={compact && withEdit}
        className={cn(
          "min-w-0 flex-1 overflow-hidden",
          compact ? (withEdit ? "gap-1 pl-2 pr-0" : "gap-1 pl-2 pr-3") : null,
        )}
        aria-label={`Öppna webbplatsen för ${place.name}`}
      />
    );
    if (!canEdit) return <div className="flex min-w-0 items-center">{link}</div>;
    // Webbplatsen har en egen ingång; formuläret öppnas med fokus på den.
    return (
      <div className="flex min-w-0 items-center">
        {link}
        <PlacePracticalInfoDialog
          focus="website"
          trigger={
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-11 w-11 shrink-0 rounded-none text-muted-foreground"
              aria-label="Ändra webbplats"
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
          }
        />
      </div>
    );
  }

  if (canEdit) return <AddWebsiteButton compact={compact} />;

  if (practicalInfoError) {
    return (
      <button
        type="button"
        onClick={() => void loadPracticalInfo()}
        className="flex min-h-11 w-full items-center gap-2 px-3 text-left text-sm text-muted-foreground"
      >
        <Globe2 className="h-4 w-4 shrink-0" />
        <span className="min-w-0">Kunde inte läsa uppgifter. Försök igen</span>
      </button>
    );
  }

  return (
    <div className="flex min-h-11 items-center gap-2 px-3 text-sm text-muted-foreground">
      <Globe2 className="h-4 w-4 shrink-0" />
      <span className="truncate">Webbplats saknas</span>
    </div>
  );
}

/** Diskret källa och datum per fält. Visar aldrig grupp eller medlem. */
function PracticalInfoProvenance() {
  const { resolved } = usePlacePracticalInfo();
  const rows = [
    { label: "Webbplats", text: practicalSourceLabel(resolved.website) },
    { label: "Öppettider", text: practicalSourceLabel(resolved.openingHours) },
  ].filter((row): row is { label: string; text: string } => Boolean(row.text));
  if (rows.length === 0) return null;
  return (
    <dl className="space-y-0.5 text-[11px] leading-relaxed text-muted-foreground">
      {rows.map((row) => (
        <div key={row.label} className="flex min-w-0 flex-wrap gap-x-1">
          <dt>{row.label}:</dt>
          <dd className="min-w-0 [overflow-wrap:anywhere]">{row.text}</dd>
        </div>
      ))}
    </dl>
  );
}

export function PlaceOpeningHoursInfo({ compact = false }: { compact?: boolean }) {
  const {
    details,
    resolved,
    openingHours,
    todaySummary,
    hasExternalSource,
    canEdit,
    loading,
    error,
    practicalInfoError,
    loadPracticalInfo,
  } = usePlacePracticalInfo();
  const contentError =
    practicalInfoError ?? (hasExternalSource && error && !details ? error : null);
  // "Saknas" sägs bara när vi vet det; ett fel är inte detsamma som att
  // tiderna saknas.
  const summary = loading
    ? "Hämtar…"
    : (todaySummary ?? (contentError ? "Kunde inte kontrollera" : "Saknas"));
  const keptAfterRemoval = Boolean(openingHours && resolved.openingHours.missingFromSource);
  const canExpand = Boolean(openingHours || canEdit || contentError);

  const summaryContent = (
    <>
      <Clock3 className="h-4 w-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block truncate text-[11px] font-medium text-muted-foreground">
          {keptAfterRemoval ? "Öppettider · ej bekräftade" : "Öppettider"}
        </span>
        <span className="block truncate font-medium">{summary}</span>
      </span>
    </>
  );

  if (!canExpand) {
    return (
      <div
        className={cn(
          "flex min-h-11 items-center gap-2 px-3 text-sm",
          compact ? "col-span-1" : "mt-2 border-t border-border/60",
        )}
        aria-label={`Öppettider: ${summary}`}
      >
        {summaryContent}
      </div>
    );
  }

  return (
    <details
      className={cn(
        "group",
        compact ? "col-span-1 open:col-span-2" : "mt-2 border-t border-border/60 pt-1",
      )}
    >
      <summary
        className={cn(
          "flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-sm marker:content-none transition-colors hover:bg-background/35",
          compact ? "rounded-none" : "rounded-xl",
        )}
        aria-label={`Öppettider: ${summary}${keptAfterRemoval ? ", inte längre bekräftade i källan" : ""}`}
      >
        {summaryContent}
        <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
      </summary>

      <div className="space-y-3 border-t border-border/60 px-3 pb-3 pt-3">
        {openingHours ? (
          <div className="rounded-xl bg-background/45 px-3 py-3">
            <OpeningHoursScheduleList
              schedule={openingHours}
              timezone={details?.timezone ?? null}
            />
          </div>
        ) : null}

        <PracticalInfoProvenance />

        {groupOpeningHoursLookStale(resolved.openingHours) ? (
          <p className="text-xs leading-relaxed text-muted-foreground">
            Gruppens öppettider ändrades för över ett halvår sedan. Stämmer de fortfarande?
          </p>
        ) : null}

        {canEdit ? (
          <PlacePracticalInfoDialog
            focus="opening_hours"
            trigger={
              <Button type="button" variant="outline" size="sm" className="min-h-11 w-full">
                {openingHours ? (
                  <>
                    <Pencil className="h-3.5 w-3.5" /> Ändra öppettider
                  </>
                ) : (
                  <>
                    <Plus className="h-4 w-4" /> Lägg till öppettider
                  </>
                )}
              </Button>
            }
          />
        ) : null}

        {contentError ? (
          <div
            role="status"
            className="flex flex-wrap items-center gap-x-3 text-xs leading-relaxed text-muted-foreground"
          >
            <span className="min-w-0">{contentError}</span>
            {practicalInfoError ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="min-h-11"
                onClick={() => void loadPracticalInfo()}
              >
                Försök igen
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    </details>
  );
}

/**
 * Källhänvisning för extern platsdata. Bor i platsdetaljens fot tillsammans med
 * rapporteringen, som också handlar om datans ursprung.
 */
export function PlacePracticalInfoAttribution() {
  const { hasExternalSource } = usePlacePracticalInfo();
  const { mode } = useSession();
  if (mode !== "live" || !hasExternalSource) return null;
  return (
    <p className="px-1">
      Platsdata: <PlaceDataAttribution />
    </p>
  );
}

export function PlacePracticalInfoPanel() {
  const { effectivePlace, hasExternalSource } = usePlacePracticalInfo();
  const unverifiedLocation =
    effectivePlace.origin === "manual" &&
    (!Number.isFinite(effectivePlace.lat) || !Number.isFinite(effectivePlace.lng));
  const locationLabel =
    [effectivePlace.address, effectivePlace.city].filter(Boolean).join(", ") || "Plats saknas";

  return (
    <div
      data-testid="place-practical-info"
      className="relative -mx-1 mt-4 rounded-2xl bg-background/70"
    >
      <div
        data-testid="place-address-row"
        className={cn(
          // Samma vänsterkant som webbplatsraden: symboler och text linjerar.
          "relative flex min-h-11 items-center pl-2",
          hasExternalSource ? "pr-14" : "pr-3",
        )}
      >
        {unverifiedLocation ? (
          <div className="flex min-w-0 flex-1 items-start gap-1 py-2 text-sm">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="min-w-0">
              <span className="block truncate">{locationLabel}</span>
              <span className="block text-[11px] leading-tight text-muted-foreground">
                Plats ej verifierad
              </span>
            </span>
          </div>
        ) : (
          <PlaceExternalLink
            href={googleMapsUrl(effectivePlace)}
            target="_blank"
            rel="noreferrer"
            icon={MapPin}
            prefix={`${effectivePlace.address}, `}
            tail={effectivePlace.city}
            className="min-w-0 flex-1 gap-1"
            aria-label={`Öppna ${effectivePlace.name} i Google Maps`}
          />
        )}
        {hasExternalSource ? (
          <div className="absolute inset-y-0 right-1 flex items-center">
            <PlaceLocationRefresh />
          </div>
        ) : null}
      </div>

      <div
        data-testid="place-practical-links"
        className="grid min-w-0 grid-cols-2 border-t border-border/60"
      >
        <div className="min-w-0 border-r border-border/60">
          <PlaceWebsiteInfo compact />
        </div>
        <PlaceOpeningHoursInfo compact />
      </div>
    </div>
  );
}
