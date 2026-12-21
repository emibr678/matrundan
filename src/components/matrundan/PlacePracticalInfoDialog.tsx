import * as React from "react";
import { Loader2 } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  buildOpeningHoursScheduleFromInputs,
  OPENING_HOURS_DAY_CODES,
  OPENING_HOURS_DAY_LABEL,
  openingHoursDayInput,
  type OpeningHoursDayCode,
  type OpeningHoursSchedule,
} from "@/lib/matrundan/opening-hours";
import { normalizeWebsiteUrl } from "@/lib/matrundan/place-links";
import type { PracticalInfoField, PracticalInfoWriteField } from "@/lib/matrundan/practical-info";
import { sameOpeningHours } from "@/lib/matrundan/practical-info-resolution";
import { practicalInfoSaveMessage } from "@/lib/matrundan/practical-info-save-message";
import { useStore } from "@/lib/matrundan/store";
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

function formatTimestamp(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("sv-SE", { dateStyle: "medium" }).format(date);
}

function ShareChoice({
  share,
  onChange,
  groupName,
  fields,
}: {
  share: boolean;
  onChange: (share: boolean) => void;
  groupName: string;
  fields: PracticalInfoField[];
}) {
  const what =
    fields.length === 2
      ? "Webbplatsen och öppettiderna"
      : fields[0] === "website"
        ? "Webbplatsen"
        : "Öppettiderna";
  const options = [
    {
      value: true,
      title: "Dela med andra grupper",
      body: `${what} kan visas för samma ställe i andra grupper. Inget om er grupp följer med.`,
    },
    {
      value: false,
      title: "Bara för gruppen",
      body: `Syns bara för ${groupName}.`,
    },
  ];
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">Vem ska se ändringen?</legend>
      <div role="radiogroup" aria-label="Vem ska se ändringen?" className="grid gap-2">
        {options.map((option) => {
          const selected = option.value === share;
          return (
            <button
              key={option.title}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(option.value)}
              className={cn(
                "flex min-h-11 w-full items-start gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                selected ? "border-primary bg-primary/5" : "border-border/70 hover:bg-muted/40",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border",
                  selected ? "border-primary" : "border-muted-foreground/60",
                )}
              >
                {selected ? <span className="h-2 w-2 rounded-full bg-primary" /> : null}
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-medium">{option.title}</span>
                <span className="block text-xs leading-relaxed text-muted-foreground">
                  {option.body}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

interface OpeningState {
  groupId: string;
  placeId: string;
  /** Gruppens version när formuläret öppnades. */
  version: string | null;
  website: string;
  dayInputs: Record<OpeningHoursDayCode, string>;
  websiteOverride: string | null;
  hoursOverride: OpeningHoursSchedule | null;
  baseWebsite: string | null;
  baseHours: OpeningHoursSchedule | null;
}

function sameDayInputs(
  left: Record<OpeningHoursDayCode, string>,
  right: Record<OpeningHoursDayCode, string>,
): boolean {
  return OPENING_HOURS_DAY_CODES.every((code) => left[code].trim() === right[code].trim());
}

/**
 * Ett gemensamt formulär för webbplats och öppettider. Formuläret binds till
 * grupp, ställe och version när det öppnas, och bara de fält användaren
 * faktiskt ändrar sparas. Att dela med andra grupper är ett synligt val; för
 * öppettider krävs en uttryckligen angiven offentlig länk.
 */
export function PlacePracticalInfoDialog({
  focus,
  trigger,
}: {
  focus: PracticalInfoFocus;
  trigger: React.ReactNode;
}) {
  const { state } = useStore();
  const { place, groupId, practicalInfo, resolved, canEdit, canShare, savePracticalInfo } =
    usePlacePracticalInfo();
  const [open, setOpen] = React.useState(false);
  const [opening, setOpening] = React.useState<OpeningState | null>(null);
  const [website, setWebsite] = React.useState("");
  const [dayInputs, setDayInputs] =
    React.useState<Record<OpeningHoursDayCode, string>>(emptyDayInputs);
  const [sourceUrl, setSourceUrl] = React.useState("");
  const [share, setShare] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [sourceError, setSourceError] = React.useState<string | null>(null);
  const websiteRef = React.useRef<HTMLInputElement>(null);
  const firstDayRef = React.useRef<HTMLInputElement>(null);
  const idPrefix = `practical-${place.id}`;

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
        websiteOverride: practicalInfo.websiteOverride,
        hoursOverride: practicalInfo.openingHoursOverride,
        baseWebsite: resolved.website.fallback,
        baseHours: resolved.openingHours.fallback,
      });
      setWebsite(initialWebsite);
      setDayInputs(initialDays);
      // En tidigare privat källa föreslås aldrig som delningskälla.
      setSourceUrl("");
      setShare(true);
      setSourceError(null);
    }
    setOpen(next);
  }

  // Byter användaren grupp eller ställe stängs formuläret: det hör till det
  // ställe och den grupp det öppnades för.
  React.useEffect(() => {
    if (!open || !opening) return;
    if (opening.groupId !== groupId || opening.placeId !== place.id) setOpen(false);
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
  // senare inläsning. Ett värde som stämmer med det gruppen annars ser sparas
  // inte som gruppens eget val.
  const baseWebsite = opening?.baseWebsite ?? null;
  const baseHours = opening?.baseHours ?? null;
  const websiteDirty = Boolean(opening && website.trim() !== opening.website.trim());
  const hoursDirty = Boolean(opening && !sameDayInputs(dayInputs, opening.dayInputs));
  const nextWebsiteOverride =
    normalizedWebsite && normalizedWebsite !== baseWebsite ? normalizedWebsite : null;
  const nextHoursOverride =
    parsedHours && !sameOpeningHours(parsedHours, baseHours) ? parsedHours : null;
  const websiteChanged = websiteDirty && nextWebsiteOverride !== (opening?.websiteOverride ?? null);
  const hoursChanged =
    hoursDirty && !sameOpeningHours(nextHoursOverride, opening?.hoursOverride ?? null);
  const shareableFields: PracticalInfoField[] = [
    ...(websiteChanged && nextWebsiteOverride ? (["website"] as const) : []),
    ...(hoursChanged && nextHoursOverride ? (["opening_hours"] as const) : []),
  ];
  const showShareChoice = canShare && shareableFields.length > 0;
  const sharingHours = showShareChoice && share && shareableFields.includes("opening_hours");
  const sharingWebsite = showShareChoice && share && shareableFields.includes("website");
  const showSourceInput = hoursChanged && Boolean(nextHoursOverride);
  const suggestedSource = normalizedWebsite ?? resolved.website.value;
  const normalizedSource = normalizeWebsiteUrl(sourceUrl) ?? null;
  const versionChanged = Boolean(opening && !saving && practicalInfo.updatedAt !== opening.version);

  async function save() {
    if (saving || !opening) return;
    if (versionChanged) return;
    if (websiteDirty && website.trim() && !normalizedWebsite) {
      toast.error("Ange en giltig webbplats.");
      websiteRef.current?.focus();
      return;
    }
    if (hoursDirty && hoursError) {
      toast.error(hoursError);
      return;
    }
    if (showSourceInput && sourceUrl.trim() && !normalizedSource) {
      setSourceError("Ange en giltig länk, eller lämna fältet tomt.");
      return;
    }
    const fields: PracticalInfoWriteField[] = [
      ...(websiteChanged ? (["website"] as const) : []),
      // Källan hör till öppettiderna och ersätts när tiderna ändras.
      ...(hoursChanged ? (["opening_hours", "source"] as const) : []),
    ];
    if (fields.length === 0) {
      toast.info("Inga ändringar att spara.");
      setOpen(false);
      return;
    }

    setSaving(true);
    try {
      const result = await savePracticalInfo(
        {
          websiteOverride: nextWebsiteOverride,
          openingHoursOverride: nextHoursOverride,
          sourceUrl: showSourceInput ? normalizedSource : null,
          sourceNote: null,
        },
        {
          fields,
          shareFields: showShareChoice && share ? shareableFields : [],
          shareSourceUrl: sharingHours ? normalizedSource : null,
          expectedUpdatedAt: opening.version,
        },
      );
      const message = practicalInfoSaveMessage(result, {
        canShare,
        websiteFallback: Boolean(baseWebsite),
        openingHoursFallback: Boolean(baseHours),
      });
      toast.success(message.title, { description: message.description });
      setOpen(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Uppgifterna kunde inte sparas.");
    } finally {
      setSaving(false);
    }
  }

  if (!canEdit) return null;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent
        className="max-h-[92vh] w-[calc(100vw-1rem)] overflow-y-auto sm:max-w-lg"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          (focus === "website" ? websiteRef : firstDayRef).current?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>Webbplats och öppettider</DialogTitle>
          <DialogDescription>
            Ändringen syns direkt för {state.group.name}.
            {practicalInfo.updatedAt
              ? ` Senast ändrad ${formatTimestamp(practicalInfo.updatedAt)}${
                  practicalInfo.updatedByName ? ` av ${practicalInfo.updatedByName}` : ""
                }.`
              : ""}
          </DialogDescription>
        </DialogHeader>

        {versionChanged ? (
          <p
            role="alert"
            className="rounded-xl border border-amber-300/70 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-100"
          >
            Någon i gruppen har just ändrat uppgifterna. Stäng och öppna igen för att utgå från det
            senaste.
          </p>
        ) : null}

        <div className="space-y-5">
          <div className="space-y-1.5">
            <Label htmlFor={`${idPrefix}-website`}>Webbplats</Label>
            <Input
              ref={websiteRef}
              id={`${idPrefix}-website`}
              inputMode="url"
              autoComplete="url"
              value={website}
              onChange={(event) => setWebsite(event.target.value)}
              placeholder={baseWebsite ?? "https://…"}
            />
            {baseWebsite && website.trim() === "" ? (
              <p className="text-xs text-muted-foreground">
                Tomt fält visar den gemensamma uppgiften.
              </p>
            ) : null}
          </div>

          <div className="space-y-2">
            <div>
              <p id={`${idPrefix}-hours-label`} className="text-sm font-medium leading-none">
                Öppettider
              </p>
              <p className="text-xs text-muted-foreground">
                Till exempel 11–22, 11–14, 17–22 eller Stängt.
              </p>
            </div>
            <div
              role="group"
              aria-labelledby={`${idPrefix}-hours-label`}
              className="grid gap-2 rounded-xl border border-border/70 p-3"
            >
              {OPENING_HOURS_DAY_CODES.map((code, index) => (
                <div
                  key={code}
                  className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-2"
                >
                  <Label htmlFor={`${idPrefix}-hours-${code}`} className="text-sm font-normal">
                    {OPENING_HOURS_DAY_LABEL[code]}
                  </Label>
                  <Input
                    ref={index === 0 ? firstDayRef : undefined}
                    id={`${idPrefix}-hours-${code}`}
                    value={dayInputs[code]}
                    onChange={(event) =>
                      setDayInputs((current) => ({ ...current, [code]: event.target.value }))
                    }
                    placeholder="11–22"
                  />
                </div>
              ))}
            </div>
            {hoursDirty && hoursError ? (
              <p role="alert" className="text-xs text-destructive">
                {hoursError}
              </p>
            ) : null}
          </div>

          {showShareChoice ? (
            <ShareChoice
              share={share}
              onChange={setShare}
              groupName={state.group.name}
              fields={shareableFields}
            />
          ) : null}
          {sharingWebsite && nextWebsiteOverride ? (
            <p className="-mt-3 text-xs leading-relaxed text-muted-foreground">
              Webbplatsen som delas: {nextWebsiteOverride}
            </p>
          ) : null}
          {showSourceInput ? (
            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-source`}>Var står tiderna?</Label>
              <Input
                id={`${idPrefix}-source`}
                inputMode="url"
                value={sourceUrl}
                onChange={(event) => {
                  setSourceUrl(event.target.value);
                  setSourceError(null);
                }}
                placeholder="Länk till ställets egen sida"
                aria-invalid={Boolean(sourceError)}
                aria-describedby={`${idPrefix}-source-hint`}
              />
              {suggestedSource && normalizedSource !== suggestedSource ? (
                <button
                  type="button"
                  className="inline-flex min-h-11 items-center text-left text-xs font-medium text-primary underline-offset-4 hover:underline"
                  onClick={() => {
                    setSourceUrl(suggestedSource);
                    setSourceError(null);
                  }}
                >
                  Tiderna står på {suggestedSource.replace(/^https?:\/\//, "").replace(/\/$/, "")}
                </button>
              ) : null}
              <p
                id={`${idPrefix}-source-hint`}
                className={cn(
                  "text-xs leading-relaxed",
                  sourceError ? "text-destructive" : "text-muted-foreground",
                )}
              >
                {sourceError ??
                  (sharingHours
                    ? normalizedSource
                      ? `Andra grupper ser att tiderna kommer från ${normalizedSource}.`
                      : "Utan länk sparas öppettiderna bara för gruppen."
                    : "Valfritt. Hjälper gruppen att se var tiderna kommer ifrån.")}
              </p>
            </div>
          ) : null}
        </div>

        <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
          <Button type="button" variant="ghost" disabled={saving} onClick={() => setOpen(false)}>
            Avbryt
          </Button>
          <Button type="button" disabled={saving || versionChanged} onClick={() => void save()}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Spara
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
