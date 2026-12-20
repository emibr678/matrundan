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
import type {
  PracticalInfoField,
  PracticalInfoSaveOutcome,
  PracticalInfoSaveResult,
} from "@/lib/matrundan/practical-info";
import { sameOpeningHours } from "@/lib/matrundan/practical-info-resolution";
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

const OUTCOME_PRIORITY: PracticalInfoSaveOutcome[] = [
  "local_conflict",
  "local_insufficient",
  "shared",
  "already_known",
  "local",
  "cleared",
  "unchanged",
];

/** En tydlig återkoppling per sparning, med det viktigaste utfallet först. */
function practicalInfoSaveMessage(
  result: PracticalInfoSaveResult,
  options: { canShare: boolean },
): { title: string; description?: string } {
  const outcome =
    OUTCOME_PRIORITY.find(
      (candidate) => result.website === candidate || result.openingHours === candidate,
    ) ?? "unchanged";
  switch (outcome) {
    case "shared":
      return {
        title: "Sparat och delat",
        description:
          "Andra grupper med samma ställe kan nu se uppgiften. Inget om er grupp följer med.",
      };
    case "already_known":
      return { title: "Sparat", description: "Uppgiften fanns redan för stället." };
    case "local_conflict":
      return {
        title: "Sparat för gruppen",
        description:
          "Uppgiften skiljer sig från den som redan finns för stället och delas inte förrän den har kontrollerats.",
      };
    case "local_insufficient":
      return {
        title: "Sparat för gruppen",
        description: "Uppgiften kunde inte delas. Det behövs en säker, publik länk till källan.",
      };
    case "cleared":
      return { title: "Sparat", description: "Gruppen använder nu den gemensamma uppgiften." };
    case "local":
      return {
        title: "Sparat för gruppen",
        description: options.canShare
          ? undefined
          : "I det här läget sparas ändringen bara i webbläsaren.",
      };
    default:
      return { title: "Inga ändringar att spara." };
  }
}

function ShareChoice({
  share,
  onChange,
  groupName,
}: {
  share: boolean;
  onChange: (share: boolean) => void;
  groupName: string;
}) {
  const options = [
    {
      value: true,
      title: "Dela med andra grupper",
      body: "Uppgiften kan visas för samma ställe i andra grupper. Inget om er grupp följer med.",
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

/**
 * Ett gemensamt formulär för webbplats och öppettider. Gruppens ändring sparas
 * alltid; att dela med andra grupper är ett synligt val som servern prövar.
 */
export function PlacePracticalInfoDialog({
  focus,
  trigger,
}: {
  focus: PracticalInfoFocus;
  trigger: React.ReactNode;
}) {
  const { state } = useStore();
  const { place, practicalInfo, resolved, canEdit, canShare, savePracticalInfo } =
    usePlacePracticalInfo();
  const [open, setOpen] = React.useState(false);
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

  React.useEffect(() => {
    if (!open) return;
    setWebsite(resolved.website.value ?? "");
    setDayInputs(scheduleInputs(resolved.openingHours.value));
    setSourceUrl(practicalInfo.sourceUrl ?? "");
    setShare(true);
    setSourceError(null);
    // Endast när formuläret öppnas: pågående inmatning ska inte skrivas över.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const normalizedWebsite = normalizeWebsiteUrl(website) ?? null;
  let parsedHours: OpeningHoursSchedule | null = null;
  let hoursError: string | null = null;
  try {
    parsedHours = buildOpeningHoursScheduleFromInputs(dayInputs);
  } catch (error) {
    hoursError = error instanceof Error ? error.message : "Kontrollera öppettiderna.";
  }

  // Det gruppen skulle se utan eget val. Ett värde som redan stämmer med det
  // sparas inte som gruppens val.
  const baseWebsite = resolved.website.fallback;
  const baseHours = resolved.openingHours.fallback;
  const nextWebsiteOverride =
    normalizedWebsite && normalizedWebsite !== baseWebsite ? normalizedWebsite : null;
  const nextHoursOverride =
    parsedHours && !sameOpeningHours(parsedHours, baseHours) ? parsedHours : null;
  const websiteChanged = nextWebsiteOverride !== practicalInfo.websiteOverride;
  const hoursChanged = !sameOpeningHours(nextHoursOverride, practicalInfo.openingHoursOverride);
  const shareableFields: PracticalInfoField[] = [
    ...(websiteChanged && nextWebsiteOverride ? (["website"] as const) : []),
    ...(hoursChanged && nextHoursOverride ? (["opening_hours"] as const) : []),
  ];
  const showShareChoice = canShare && shareableFields.length > 0;
  const sharingHours = showShareChoice && share && shareableFields.includes("opening_hours");
  const sourceFallback = normalizedWebsite ?? resolved.website.value;

  async function save() {
    if (saving) return;
    if (hoursError) {
      toast.error(hoursError);
      return;
    }
    if (website.trim() && !normalizedWebsite) {
      toast.error("Ange en giltig webbplats.");
      websiteRef.current?.focus();
      return;
    }
    const normalizedSource = normalizeWebsiteUrl(sourceUrl) ?? null;
    if (sharingHours && sourceUrl.trim() && !normalizedSource) {
      setSourceError("Ange en giltig länk.");
      return;
    }
    if (sharingHours && !normalizedSource && !sourceFallback) {
      setSourceError("Lägg till en länk där tiderna står, eller välj Bara för gruppen.");
      return;
    }
    if (!websiteChanged && !hoursChanged && normalizedSource === practicalInfo.sourceUrl) {
      toast.info("Inga ändringar att spara.");
      setOpen(false);
      return;
    }

    const hasOverride = Boolean(nextWebsiteOverride || nextHoursOverride);
    setSaving(true);
    try {
      const result = await savePracticalInfo(
        {
          websiteOverride: nextWebsiteOverride,
          openingHoursOverride: nextHoursOverride,
          sourceUrl: hasOverride || sharingHours ? normalizedSource : null,
          sourceNote: hasOverride ? practicalInfo.sourceNote : null,
        },
        showShareChoice && share ? shareableFields : [],
      );
      const message = practicalInfoSaveMessage(result, { canShare });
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
    <Dialog open={open} onOpenChange={setOpen}>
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
            {hoursError ? (
              <p role="alert" className="text-xs text-destructive">
                {hoursError}
              </p>
            ) : null}
          </div>

          {showShareChoice ? (
            <ShareChoice share={share} onChange={setShare} groupName={state.group.name} />
          ) : null}

          {sharingHours ? (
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
                placeholder={sourceFallback ?? "Länk till ställets egen sida"}
                aria-invalid={Boolean(sourceError)}
                aria-describedby={`${idPrefix}-source-hint`}
              />
              <p
                id={`${idPrefix}-source-hint`}
                className={cn(
                  "text-xs leading-relaxed",
                  sourceError ? "text-destructive" : "text-muted-foreground",
                )}
              >
                {sourceError ??
                  (sourceFallback
                    ? "Lämna tomt om tiderna står på webbplatsen ovan."
                    : "En publik länk behövs för att andra grupper ska kunna se tiderna.")}
              </p>
            </div>
          ) : null}
        </div>

        <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
          <Button type="button" variant="ghost" disabled={saving} onClick={() => setOpen(false)}>
            Avbryt
          </Button>
          <Button type="button" disabled={saving} onClick={() => void save()}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Spara
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
