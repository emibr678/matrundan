import * as React from "react";
import { ChevronDown, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { usePlacePracticalInfo } from "./PlacePracticalInfoContext";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useVisualViewportDialog } from "@/hooks/use-visual-viewport-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  buildOpeningHoursScheduleFromInputs,
  OPENING_HOURS_DAY_CODES,
  OPENING_HOURS_DAY_LABEL,
  openingHoursDayInput,
  openingHoursWeekSummary,
  type OpeningHoursDayCode,
  type OpeningHoursSchedule,
} from "@/lib/matrundan/opening-hours";
import { normalizeWebsiteUrl } from "@/lib/matrundan/place-links";
import type { PracticalInfoField } from "@/lib/matrundan/practical-info";
import { practicalInfoSaveMessage } from "@/lib/matrundan/practical-info-save-message";
import { cn } from "@/lib/utils";

export type PracticalInfoFocus = "website" | "opening_hours";

function emptyDayInputs(): Record<OpeningHoursDayCode, string> {
  return OPENING_HOURS_DAY_CODES.reduce<Record<OpeningHoursDayCode, string>>(
    (result, code) => {
      result[code] = "";
      return result;
    },
    {} as Record<OpeningHoursDayCode, string>,
  );
}

function scheduleInputs(
  schedule: OpeningHoursSchedule | null,
): Record<OpeningHoursDayCode, string> {
  const result = emptyDayInputs();
  for (const day of schedule?.days ?? []) {
    if (day.known) result[day.code] = openingHoursDayInput(day);
  }
  return result;
}

interface OpeningState {
  groupId: string;
  placeId: string;
  /** Gruppens version när formuläret öppnades. */
  version: string | null;
  website: string;
  dayInputs: Record<OpeningHoursDayCode, string>;
  /** Webbplatsen från kartan, som visas när ingen har lagt in någon annan. */
  mapWebsite: string | null;
}

function sameDayInputs(
  left: Record<OpeningHoursDayCode, string>,
  right: Record<OpeningHoursDayCode, string>,
): boolean {
  return OPENING_HOURS_DAY_CODES.every((code) => left[code].trim() === right[code].trim());
}

function dayInputError(code: OpeningHoursDayCode, value: string): string | null {
  if (!value.trim()) return null;
  try {
    buildOpeningHoursScheduleFromInputs({ ...emptyDayInputs(), [code]: value });
    return null;
  } catch {
    // Dagen framgår redan av raden, så felet behöver bara visa hur det kan skrivas.
    return "Skriv till exempel 11–22, 11:30–14 eller Stängt.";
  }
}

// Stängknappen får samma tryckyta som i övriga mobila dialoger.
const closeButtonClass =
  "[&>button:last-child]:right-2 [&>button:last-child]:top-3 [&>button:last-child]:flex [&>button:last-child]:h-11 [&>button:last-child]:w-11 [&>button:last-child]:items-center [&>button:last-child]:justify-center sm:[&>button:last-child]:right-3 sm:[&>button:last-child]:top-4";

const warningClass =
  "rounded-xl border border-amber-300/70 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-100";

/**
 * Tiden som kan fyllas i för hela veckan: den enda som är inskriven medan andra
 * dagar är tomma. Stängt föreslås aldrig för alla dagar.
 */
function repeatableHours(
  inputs: Record<OpeningHoursDayCode, string>,
): { code: OpeningHoursDayCode; value: string } | null {
  const filled = OPENING_HOURS_DAY_CODES.filter((code) => inputs[code].trim());
  if (filled.length === 0 || filled.length === OPENING_HOURS_DAY_CODES.length) return null;
  const value = inputs[filled[0]].trim();
  if (filled.some((code) => inputs[code].trim() !== value)) return null;
  if (!/\d/.test(value) || dayInputError(filled[0], value)) return null;
  return { code: filled[filled.length - 1], value };
}

/**
 * Pennans ruta för webbplats och öppettider. Rutan är kort från början: veckans
 * dagar fälls ut vid behov och är framme direkt när ingången gällde tiderna.
 * Formuläret binds till grupp, ställe och version när det öppnas, och bara de
 * fält användaren faktiskt ändrar sparas.
 */
export function PlacePracticalInfoDialog({
  focus,
  trigger,
  onClosed,
}: {
  /** Uppgiften som ingången gällde. Utan den visas båda, med veckan hopfälld. */
  focus?: PracticalInfoFocus;
  /** Utan ingång öppnas rutan direkt, till exempel efter ett nej på en fråga. */
  trigger?: React.ReactNode;
  onClosed?: () => void;
}) {
  const {
    place,
    groupId,
    practicalInfo,
    resolved,
    canEdit,
    browserOnly,
    savePracticalInfo,
    checkWebsite,
  } = usePlacePracticalInfo();
  const [open, setOpen] = React.useState(false);
  const [opening, setOpening] = React.useState<OpeningState | null>(null);
  const [website, setWebsite] = React.useState("");
  const [dayInputs, setDayInputs] =
    React.useState<Record<OpeningHoursDayCode, string>>(emptyDayInputs);
  const [saving, setSaving] = React.useState(false);
  const [websiteError, setWebsiteError] = React.useState<string | null>(null);
  /** Länken som inte fungerade när den provades. Den går att spara ändå. */
  const [unreachableWebsite, setUnreachableWebsite] = React.useState<string | null>(null);
  const [touchedDays, setTouchedDays] = React.useState<ReadonlySet<OpeningHoursDayCode>>(
    () => new Set(),
  );
  const [showAllHourErrors, setShowAllHourErrors] = React.useState(false);
  const [hoursExpanded, setHoursExpanded] = React.useState(false);
  const contentRef = React.useRef<HTMLDivElement>(null);
  const websiteRef = React.useRef<HTMLInputElement>(null);
  const dayRefs = React.useRef<Partial<Record<OpeningHoursDayCode, HTMLInputElement | null>>>({});
  const idPrefix = `practical-${place.id}`;

  useVisualViewportDialog(() => contentRef.current, open, { keepFocusInView: true });

  function handleOpenChange(next: boolean) {
    if (next) {
      const initialWebsite = resolved.website.value ?? "";
      const initialDays = scheduleInputs(resolved.openingHours.value);
      setOpening({
        groupId,
        placeId: place.id,
        version: practicalInfo.updatedAt,
        website: initialWebsite,
        dayInputs: initialDays,
        mapWebsite: resolved.website.mapValue,
      });
      setWebsite(initialWebsite);
      setDayInputs(initialDays);
      setWebsiteError(null);
      setUnreachableWebsite(null);
      setTouchedDays(new Set());
      setShowAllHourErrors(false);
      setHoursExpanded(focus === "opening_hours");
    }
    setOpen(next);
    if (!next) onClosed?.();
  }

  const openDirectly = React.useEffectEvent(() => {
    if (!trigger) handleOpenChange(true);
  });
  React.useEffect(() => openDirectly(), []);

  // Byter användaren grupp eller ställe stängs formuläret: det hör till det
  // ställe och den grupp det öppnades för.
  React.useEffect(() => {
    if (!open || !opening) return;
    if (opening.groupId !== groupId || opening.placeId !== place.id) handleOpenChange(false);
  }, [groupId, open, opening, place.id]);

  const normalizedWebsite = normalizeWebsiteUrl(website) ?? null;
  let parsedHours: OpeningHoursSchedule | null = null;
  let hoursError: string | null = null;
  try {
    parsedHours = buildOpeningHoursScheduleFromInputs(dayInputs);
  } catch (error) {
    hoursError = error instanceof Error ? error.message : "Kontrollera öppettiderna.";
  }

  // Ändrat jämförs mot det som visades när formuläret öppnades, aldrig mot en
  // senare inläsning.
  const mapWebsite = opening?.mapWebsite ?? null;
  const websiteDirty = Boolean(opening && website.trim() !== opening.website.trim());
  const hoursDirty = Boolean(opening && !sameDayInputs(dayInputs, opening.dayInputs));
  const versionChanged = Boolean(opening && !saving && practicalInfo.updatedAt !== opening.version);
  const hasDraft = websiteDirty || hoursDirty;
  const websiteUnreachable =
    websiteDirty && normalizedWebsite !== null && normalizedWebsite === unreachableWebsite;

  const repeatable = repeatableHours(dayInputs);
  const hoursSummary = parsedHours ? openingHoursWeekSummary(parsedHours) : null;

  function visibleDayError(code: OpeningHoursDayCode): string | null {
    if (!showAllHourErrors && !touchedDays.has(code)) return null;
    return dayInputError(code, dayInputs[code]);
  }

  function focusNextAfterDay(index: number) {
    const next = OPENING_HOURS_DAY_CODES[index + 1];
    if (next) dayRefs.current[next]?.focus();
    // Sista dagen är klar: tangentbordet stängs och resten av formuläret syns.
    else (document.activeElement as HTMLElement | null)?.blur();
  }

  async function save() {
    if (saving || !opening) return;
    if (versionChanged) return;
    if (websiteDirty && website.trim() && !normalizedWebsite) {
      setWebsiteError("Ange en giltig webbadress, till exempel restaurangen.se.");
      websiteRef.current?.focus();
      return;
    }
    if (hoursDirty && hoursError) {
      setShowAllHourErrors(true);
      setHoursExpanded(true);
      const invalid = OPENING_HOURS_DAY_CODES.find((code) => dayInputError(code, dayInputs[code]));
      // Dagarna kan ha varit hopfällda; fältet finns först efter nästa rendering.
      if (invalid) window.requestAnimationFrame(() => dayRefs.current[invalid]?.focus());
      return;
    }
    const fields: PracticalInfoField[] = [
      ...(websiteDirty ? (["website"] as const) : []),
      ...(hoursDirty ? (["opening_hours"] as const) : []),
    ];
    if (fields.length === 0) {
      toast.info("Inga ändringar att spara.");
      handleOpenChange(false);
      return;
    }

    setSaving(true);
    try {
      if (websiteDirty && normalizedWebsite && !websiteUnreachable) {
        const status = await checkWebsite(normalizedWebsite);
        if (status === "broken") {
          setUnreachableWebsite(normalizedWebsite);
          // Fältet kan ligga ovanför veckans dagar; beskedet ska synas direkt.
          window.requestAnimationFrame(() =>
            websiteRef.current?.parentElement?.scrollIntoView({ block: "nearest" }),
          );
          return;
        }
      }
      const result = await savePracticalInfo(
        {
          website: websiteDirty ? normalizedWebsite : null,
          openingHours: hoursDirty ? parsedHours : null,
        },
        { fields, expectedUpdatedAt: opening.version, websiteUnreachable },
      );
      const message = practicalInfoSaveMessage(result, { browserOnly });
      toast.success(message.title, { description: message.description });
      handleOpenChange(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Uppgifterna kunde inte sparas.");
    } finally {
      setSaving(false);
    }
  }

  if (!canEdit) return null;

  const websiteSection = (
    <div className="space-y-1.5">
      <Label htmlFor={`${idPrefix}-website`}>Webbplats</Label>
      <Input
        ref={websiteRef}
        id={`${idPrefix}-website`}
        type="url"
        inputMode="url"
        autoComplete="url"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="done"
        className="h-11"
        value={website}
        onChange={(event) => {
          setWebsite(event.target.value);
          setWebsiteError(null);
        }}
        onKeyDown={(event) => {
          // Enter stänger tangentbordet så att val och Spara syns; det sparar inte.
          if (event.key === "Enter") {
            event.preventDefault();
            event.currentTarget.blur();
          }
        }}
        placeholder={mapWebsite ?? "https://…"}
        aria-invalid={Boolean(websiteError)}
        aria-describedby={
          websiteError || websiteUnreachable || (mapWebsite && website.trim() === "")
            ? `${idPrefix}-website-hint`
            : undefined
        }
      />
      {websiteError ? (
        <p id={`${idPrefix}-website-hint`} className="text-xs text-destructive">
          {websiteError}
        </p>
      ) : mapWebsite && website.trim() === "" ? (
        <p id={`${idPrefix}-website-hint`} className="text-xs text-muted-foreground">
          Lämna tomt för att visa webbplatsen från kartan.
        </p>
      ) : null}
      {websiteUnreachable ? (
        <p id={`${idPrefix}-website-hint`} role="alert" className={warningClass}>
          Länken verkar inte fungera. Kolla stavningen. Sparar du ändå visas den bara för gruppen.
        </p>
      ) : null}
      {normalizedWebsite && !websiteError ? (
        <a
          href={normalizedWebsite}
          target="_blank"
          rel="noreferrer"
          className="-mb-2 inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          Öppna och kolla länken
        </a>
      ) : null}
    </div>
  );

  const hoursSection = (
    <div className="space-y-2">
      <h3 id={`${idPrefix}-hours-label`} className="font-sans text-sm font-medium leading-none">
        Öppettider
      </h3>
      <p className="text-sm text-muted-foreground">
        Skriv till exempel 11–22, 11–14, 17–22 eller Stängt.
      </p>
      <div role="group" aria-labelledby={`${idPrefix}-hours-label`} className="grid gap-2">
        {OPENING_HOURS_DAY_CODES.map((code, index) => {
          const error = visibleDayError(code);
          const last = index === OPENING_HOURS_DAY_CODES.length - 1;
          return (
            <div key={code} className="grid grid-cols-[5.25rem_minmax(0,1fr)] items-center gap-x-3">
              <Label htmlFor={`${idPrefix}-hours-${code}`} className="text-sm font-normal">
                {OPENING_HOURS_DAY_LABEL[code]}
              </Label>
              <Input
                ref={(element) => {
                  dayRefs.current[code] = element;
                }}
                id={`${idPrefix}-hours-${code}`}
                className="h-11"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint={last ? "done" : "next"}
                value={dayInputs[code]}
                onChange={(event) =>
                  setDayInputs((current) => ({ ...current, [code]: event.target.value }))
                }
                onBlur={() =>
                  setTouchedDays((current) =>
                    current.has(code) ? current : new Set(current).add(code),
                  )
                }
                onKeyDown={(event) => {
                  if (event.key !== "Enter") return;
                  event.preventDefault();
                  focusNextAfterDay(index);
                }}
                aria-invalid={Boolean(error)}
                aria-describedby={error ? `${idPrefix}-hours-${code}-error` : undefined}
              />
              {error ? (
                <p
                  id={`${idPrefix}-hours-${code}-error`}
                  role="alert"
                  className="col-start-2 pt-1 text-xs leading-relaxed text-destructive"
                >
                  {error}
                </p>
              ) : null}
              {repeatable?.code === code ? (
                <button
                  type="button"
                  className="col-start-2 inline-flex min-h-11 items-center text-left text-sm font-medium text-primary underline-offset-4 hover:underline"
                  onClick={() =>
                    setDayInputs((current) =>
                      OPENING_HOURS_DAY_CODES.reduce(
                        (next, day) => ({
                          ...next,
                          [day]: current[day].trim() ? current[day] : repeatable.value,
                        }),
                        current,
                      ),
                    )
                  }
                >
                  Använd {repeatable.value} alla dagar
                </button>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );

  const collapsedHours = (
    <div className="space-y-1.5">
      <h3 className="font-sans text-sm font-medium leading-none">Öppettider</h3>
      <button
        type="button"
        aria-expanded={false}
        aria-label={`Öppettider: ${hoursSummary ?? "saknas"}. ${hoursSummary ? "Ändra" : "Lägg till"}`}
        className="flex min-h-11 w-full items-center gap-2 rounded-md border border-input bg-transparent px-3 py-2 text-left text-base shadow-sm transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring md:text-sm"
        onClick={() => setHoursExpanded(true)}
      >
        <span className={cn("min-w-0 flex-1", !hoursSummary && "text-muted-foreground")}>
          {hoursSummary
            ? // Raden får bara brytas efter ett komma, aldrig mitt i en tid.
              hoursSummary.split(", ").map((part, index, parts) => (
                <React.Fragment key={index}>
                  <span className="whitespace-nowrap">
                    {part}
                    {index < parts.length - 1 ? "," : ""}
                  </span>{" "}
                </React.Fragment>
              ))
            : "Lägg till öppettider"}
        </span>
        <ChevronDown aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground" />
      </button>
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      {trigger ? <DialogTrigger asChild>{trigger}</DialogTrigger> : null}
      <DialogContent
        ref={contentRef}
        data-testid="practical-info-dialog"
        closeButtonDisabled={saving}
        className={cn(
          "flex max-h-[calc(100dvh-1rem)] w-[calc(100vw-1rem)] flex-col gap-0 overflow-hidden rounded-2xl p-0 transition-none focus:outline-none max-lg:top-2 max-lg:translate-y-0 sm:max-w-md sm:rounded-2xl sm:p-0",
          closeButtonClass,
        )}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          // Den som lägger till en webbplats vill skriva direkt. Annars visas hela
          // rutan först, så att tangentbordet inte täcker det man kom för att ändra.
          if (focus === "website") websiteRef.current?.focus();
          else contentRef.current?.focus();
        }}
        onInteractOutside={(event) => {
          // Ett tryck utanför för att dölja tangentbordet får inte slänga ett utkast.
          if (!hasDraft && !saving) return;
          event.preventDefault();
          (document.activeElement as HTMLElement | null)?.blur();
        }}
        onEscapeKeyDown={(event) => {
          if (saving) event.preventDefault();
        }}
      >
        <DialogHeader className="shrink-0 gap-1 space-y-0 px-4 pb-3 pr-14 pt-5 text-left sm:px-6 sm:pr-16 sm:pt-6 sm:text-left">
          <DialogTitle className="font-display text-xl min-[390px]:text-2xl">
            Webbplats och öppettider
          </DialogTitle>
          <DialogDescription className="break-words">{place.name}</DialogDescription>
          {versionChanged ? (
            <p role="alert" className={cn("mt-2", warningClass)}>
              Någon i gruppen har just ändrat uppgifterna. Stäng och öppna igen för att utgå från
              det senaste.
            </p>
          ) : null}
        </DialogHeader>

        <div
          data-testid="practical-info-scroll"
          className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overflow-x-hidden overscroll-contain px-4 pb-5 pt-1 sm:px-6"
        >
          {websiteSection}
          {hoursExpanded ? hoursSection : collapsedHours}

          {websiteUnreachable && !hoursDirty ? null : (
            <p className="text-sm leading-relaxed text-muted-foreground">
              {browserOnly
                ? "I det här läget sparas ändringen bara i webbläsaren."
                : "Ändringen hjälper alla som har stället, utan att visa vem den kom från."}
            </p>
          )}
        </div>

        <DialogFooter className="shrink-0 flex-row items-center justify-end gap-2 border-t border-border/60 bg-background px-4 py-3 sm:space-x-0 sm:px-6">
          <Button
            type="button"
            variant="ghost"
            className="min-h-11"
            disabled={saving}
            onClick={() => handleOpenChange(false)}
          >
            Avbryt
          </Button>
          <Button
            type="button"
            className="min-h-11 min-w-28"
            disabled={saving || versionChanged}
            onClick={() => void save()}
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {websiteUnreachable ? "Spara ändå" : "Spara"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
