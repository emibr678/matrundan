import * as React from "react";
import { PlaceDataAttribution } from "./PlaceDataAttribution";
import { ChevronDown, Clock3, Globe2, Loader2, MapPin, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";

import { PlacePracticalInfoDialog, type PracticalInfoFocus } from "./PlacePracticalInfoDialog";
import { PlacePracticalInfoProvider, usePlacePracticalInfo } from "./PlacePracticalInfoContext";
import { OpeningHoursQuestion, PlaceQuestionRow, useVisiblePlaceQuestion } from "./PlaceQuestion";
import { Button } from "@/components/ui/button";
import {
  openingHoursDaySummary,
  openingHoursForDate,
  type OpeningHoursSchedule,
} from "@/lib/matrundan/opening-hours";
import { practicalSourceLabel } from "@/lib/matrundan/practical-info-resolution";
import { googleMapsUrl } from "@/lib/matrundan/store";
import { useSession } from "@/lib/matrundan/session";
import type { Place } from "@/lib/matrundan/types";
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

const CELL =
  "flex min-h-11 min-w-0 flex-auto items-center justify-center gap-1 px-1.5 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring min-[390px]:gap-1.5 min-[390px]:px-2";
const LINK_CELL = cn(
  CELL,
  "text-[color:color-mix(in_srgb,var(--primary)_85%,black)] dark:text-primary hover:bg-background/60",
);

function MapCell() {
  const { effectivePlace } = usePlacePracticalInfo();
  return (
    <a
      href={googleMapsUrl(effectivePlace)}
      target="_blank"
      rel="noreferrer"
      aria-label={`Öppna ${effectivePlace.name} i Google Maps`}
      className={LINK_CELL}
    >
      <MapPin aria-hidden="true" className="h-4 w-4 shrink-0" />
      Karta
    </a>
  );
}

function WebsiteCell({ onOpened }: { onOpened: () => void }) {
  const { place, websiteUrl, canEdit, closed, websitePending } = usePlacePracticalInfo();

  if (websiteUrl) {
    return (
      <a
        href={websiteUrl}
        target="_blank"
        rel="noreferrer"
        aria-label={`Öppna webbplatsen för ${place.name}`}
        className={LINK_CELL}
        onClick={onOpened}
      >
        <Globe2 aria-hidden="true" className="h-4 w-4 shrink-0" />
        Webbplats
      </a>
    );
  }
  if (websitePending) {
    return (
      <span className={cn(CELL, "text-muted-foreground")}>
        <Loader2 aria-hidden="true" className="h-4 w-4 shrink-0 animate-spin" />
        <span className="sr-only">Hämtar </span>Webbplats
      </span>
    );
  }
  if (closed) return null;
  if (canEdit) {
    return (
      <PlacePracticalInfoDialog
        focus="website"
        trigger={
          <button type="button" aria-label="Lägg till webbplats" className={LINK_CELL}>
            <Plus aria-hidden="true" className="h-4 w-4 shrink-0" />
            Webbplats
          </button>
        }
      />
    );
  }
  return (
    <span className={cn(CELL, "font-normal text-muted-foreground")}>
      <span className="truncate">Webbplats saknas</span>
    </span>
  );
}

/** Dagens tid i raden. Ryms den inte läsbart står det Tider, och veckan fälls ut. */
function todayLabel(summary: string | null, confirmed: boolean): string[] {
  if (!summary || !confirmed) return ["Tider"];
  if (summary === "Stängt") return [summary];
  const intervals = summary.split(", ");
  return intervals.length <= 2 && intervals.every((part) => part.length <= 11)
    ? intervals
    : ["Tider"];
}

function HoursCell({
  expanded,
  asking,
  panelId,
  onToggle,
}: {
  expanded: boolean;
  /** Någon har lagt in andra tider och frågan väntar i den utfällda veckan. */
  asking: boolean;
  panelId: string;
  onToggle: () => void;
}) {
  const {
    openingHours,
    todaySummary,
    resolved,
    canEdit,
    loading,
    details,
    error,
    practicalInfoError,
    websitePending,
  } = usePlacePracticalInfo();
  const failed = Boolean(practicalInfoError || (error && !details));

  if (openingHours || failed) {
    const unconfirmed = Boolean(openingHours && resolved.openingHours.missingFromSource);
    const lines = todayLabel(todaySummary, !unconfirmed);
    const long = lines.length > 1 || lines[0].length > 6;
    return (
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={panelId}
        aria-label={`Öppettider: ${todaySummary ?? (openingHours ? "Ingen uppgift i dag" : "Kunde inte kontrollera")}${
          unconfirmed ? ", inte längre bekräftade i källan" : ""
        }${asking ? ". Ny uppgift att svara på" : ""}`}
        onClick={onToggle}
        className={cn(CELL, "hover:bg-background/60")}
      >
        {/* Klockan får ge plats på smala skärmar när tiden är lång. */}
        <Clock3
          aria-hidden="true"
          className={cn("h-4 w-4 shrink-0 text-muted-foreground", long && "max-[429px]:hidden")}
        />
        <span
          className={cn(
            "flex flex-col text-left tabular-nums",
            long && "text-[13px]",
            lines.length > 1 && "leading-tight",
          )}
        >
          {lines.map((line) => (
            <span key={line}>{line}</span>
          ))}
        </span>
        {asking && !expanded ? (
          <span
            aria-hidden="true"
            data-testid="opening-hours-news"
            className="h-2 w-2 shrink-0 rounded-full bg-primary"
          />
        ) : null}
        <ChevronDown
          aria-hidden="true"
          className={cn(
            "h-4 w-4 shrink-0 text-muted-foreground transition-transform",
            expanded && "rotate-180",
          )}
        />
      </button>
    );
  }
  if (loading || websitePending) {
    return (
      <span className={cn(CELL, "text-muted-foreground")}>
        <Loader2 aria-hidden="true" className="h-4 w-4 shrink-0 animate-spin" />
        <span className="sr-only">Hämtar </span>Tider
      </span>
    );
  }
  if (canEdit) {
    return (
      <PlacePracticalInfoDialog
        focus="opening_hours"
        trigger={
          <button type="button" aria-label="Lägg till öppettider" className={LINK_CELL}>
            <Plus aria-hidden="true" className="h-4 w-4 shrink-0" />
            Tider
          </button>
        }
      />
    );
  }
  return (
    <span className={cn(CELL, "font-normal text-muted-foreground")}>
      <span className="truncate">Tider saknas</span>
    </span>
  );
}

function OpeningHoursPanel({
  id,
  asking,
  onEdit,
}: {
  id: string;
  asking: boolean;
  onEdit: (focus: PracticalInfoFocus) => void;
}) {
  const { details, openingHours, canEdit, error, practicalInfoError, loadPracticalInfo } =
    usePlacePracticalInfo();
  const contentError = practicalInfoError ?? (error && !details ? error : null);

  return (
    <div
      id={id}
      data-testid="place-opening-hours"
      className="space-y-3 border-t border-border/60 p-3"
    >
      {asking ? <OpeningHoursQuestion onEdit={onEdit} /> : null}
      {openingHours ? (
        <OpeningHoursScheduleList schedule={openingHours} timezone={details?.timezone ?? null} />
      ) : null}
      <PracticalInfoProvenance />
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
      {!openingHours && canEdit ? (
        <PlacePracticalInfoDialog
          focus="opening_hours"
          trigger={
            <Button type="button" variant="outline" size="sm" className="min-h-11 w-full">
              <Plus className="h-4 w-4" /> Lägg till öppettider
            </Button>
          }
        />
      ) : null}
    </div>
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

/** Ställets adress och hur säker den är. Ligger längst ner; vägen dit nås med Karta. */
export function PlaceAddressLine() {
  const { effectivePlace } = usePlacePracticalInfo();
  const address = [effectivePlace.address, effectivePlace.city].filter(Boolean).join(", ");
  return (
    <p data-testid="place-address" className="px-1 [overflow-wrap:anywhere]">
      {address || "Adress saknas"}
      {hasVerifiedLocation(effectivePlace) ? null : " · Plats ej verifierad"}
    </p>
  );
}

function hasVerifiedLocation(place: Place): boolean {
  return place.origin !== "manual" || (Number.isFinite(place.lat) && Number.isFinite(place.lng));
}

/** Under länkarna på ett stängt ställe: minnena finns kvar och det går att ångra. */
function ClosedLine({ hasVisits }: { hasVisits: boolean }) {
  const { canEdit, setClosed } = usePlacePracticalInfo();
  const [saving, setSaving] = React.useState(false);

  async function reopen() {
    setSaving(true);
    try {
      await setClosed(false);
      toast.success("Tack! Nu är stället öppet igen.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Det gick inte att spara. Försök igen.");
      setSaving(false);
    }
  }

  if (!hasVisits && !canEdit) return null;
  return (
    <div className="flex min-h-11 items-center gap-2 border-t border-border/60 py-1 pr-1.5 pl-3 text-sm">
      <p className="min-w-0 flex-1">
        {hasVisits ? "Era minnen finns kvar." : "Har stället öppnat igen?"}
      </p>
      {canEdit ? (
        <Button
          type="button"
          variant="outline"
          className="h-11 shrink-0 rounded-full bg-background"
          disabled={saving}
          onClick={() => void reopen()}
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Öppet igen
        </Button>
      ) : null}
    </div>
  );
}

/**
 * En rad med det man vill komma åt snabbt: karta, webbplats, dagens tid och en
 * penna som ändrar just de uppgifterna. Tiden fäller ut hela veckan under raden.
 * Behöver en uppgift kollas ligger högst en ja- och nej-fråga här, aldrig i vägen
 * för det man kom för.
 */
export function PlacePracticalInfoPanel({ hasVisits }: { hasVisits: boolean }) {
  const { effectivePlace, websiteUrl, openingHours, canEdit, closed } = usePlacePracticalInfo();
  const [hoursExpanded, setHoursExpanded] = React.useState(false);
  const [websiteOpened, setWebsiteOpened] = React.useState(false);
  const [editFocus, setEditFocus] = React.useState<PracticalInfoFocus | null>(null);
  const openedTimer = React.useRef<number | undefined>(undefined);
  const panelId = React.useId();
  const question = useVisiblePlaceQuestion(websiteOpened);
  const askHours = question === "openingHours";
  const showHours = hoursExpanded && !closed;

  React.useEffect(() => () => window.clearTimeout(openedTimer.current), []);

  return (
    <div
      data-testid="place-practical-info"
      className="relative -mx-1 mt-4 overflow-hidden rounded-2xl bg-background/70"
    >
      <div data-testid="place-practical-links" className="flex min-w-0 divide-x divide-border/60">
        {hasVerifiedLocation(effectivePlace) ? <MapCell /> : null}
        <WebsiteCell
          onOpened={() => {
            // Frågan ligger framme när man kommer tillbaka, inte medan sidan öppnas.
            window.clearTimeout(openedTimer.current);
            openedTimer.current = window.setTimeout(() => setWebsiteOpened(true), 1000);
          }}
        />
        {closed ? null : (
          <HoursCell
            expanded={hoursExpanded}
            asking={askHours}
            panelId={panelId}
            onToggle={() => setHoursExpanded((current) => !current)}
          />
        )}
        {/* Saknas båda uppgifterna leder "Lägg till" till samma ruta. */}
        {canEdit && !closed && (websiteUrl || openingHours) ? (
          <PlacePracticalInfoDialog
            focus={hoursExpanded ? "opening_hours" : undefined}
            trigger={
              <button
                type="button"
                aria-label="Ändra webbplats och öppettider"
                className={cn(
                  CELL,
                  "w-11 flex-none px-0 text-muted-foreground hover:bg-background/60 min-[390px]:px-0",
                )}
              >
                <Pencil aria-hidden="true" className="h-4 w-4" />
              </button>
            }
          />
        ) : null}
      </div>
      {showHours ? (
        <OpeningHoursPanel id={panelId} asking={askHours} onEdit={setEditFocus} />
      ) : null}
      {question && !askHours ? (
        <div className="border-t border-border/60">
          <PlaceQuestionRow visible={question} onEdit={setEditFocus} />
        </div>
      ) : closed ? (
        <ClosedLine hasVisits={hasVisits} />
      ) : null}
      {editFocus ? (
        <PlacePracticalInfoDialog focus={editFocus} onClosed={() => setEditFocus(null)} />
      ) : null}
    </div>
  );
}
