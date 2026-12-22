import * as React from "react";
import { CircleAlert, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";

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
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  createGroupPlaceDataReport,
  createLocalPlaceDataReport,
  PLACE_DATA_REPORT_CATEGORIES,
  PLACE_DATA_REPORT_CATEGORY_LABEL,
  type PlaceDataReportCategory,
} from "@/lib/matrundan/place-data-reports";
import { useSession } from "@/lib/matrundan/session";
import { useStore } from "@/lib/matrundan/store";
import type { Place } from "@/lib/matrundan/types";

interface PlaceDataReportDialogProps {
  place: Place;
  disabled?: boolean;
  compact?: boolean;
  initialCategory?: PlaceDataReportCategory;
  triggerLabel?: string;
}

function canReportMissingInOsm(place: Place): boolean {
  return (
    Number.isFinite(place.lat) &&
    Number.isFinite(place.lng) &&
    !(place.sources ?? []).some(
      (source) => source.provider === "openstreetmap" && source.status === "active",
    )
  );
}

function defaultCategory(
  place: Place,
  preferred?: PlaceDataReportCategory,
): PlaceDataReportCategory {
  if (preferred && (preferred !== "missing_in_osm" || canReportMissingInOsm(place))) {
    return preferred;
  }
  return place.origin === "manual" && canReportMissingInOsm(place)
    ? "missing_in_osm"
    : "closed_or_replaced";
}

function placeholderForCategory(category: PlaceDataReportCategory): string {
  switch (category) {
    case "missing_in_osm":
      return "Till exempel: stället finns på adressen men saknas på kartan.";
    case "wrong_name":
      return "Till exempel: skylten säger ett annat namn.";
    case "wrong_address":
      return "Till exempel: entrén ligger runt hörnet, på Storgatan 3.";
    case "wrong_website":
      return "Till exempel: ställets egen sida är https://…";
    case "wrong_opening_hours":
      return "Till exempel: skylten på dörren visar 11–22 på helger.";
    case "duplicate":
      return "Till exempel: samma ställe finns två gånger i listan.";
    case "closed_or_replaced":
      return "Till exempel: lokalen är tom och skylten är nedtagen.";
    default:
      return "Berätta kort vad du har sett.";
  }
}

const MIN_DESCRIPTION = 10;
const MAX_DESCRIPTION = 1000;

export function PlaceDataReportDialog({
  place,
  disabled = false,
  compact = false,
  initialCategory,
  triggerLabel,
}: PlaceDataReportDialogProps) {
  const { mode, activeGroupId, exampleMode } = useSession();
  const { state, submitting } = useStore();
  const [open, setOpen] = React.useState(false);
  const [category, setCategory] = React.useState<PlaceDataReportCategory>(() =>
    defaultCategory(place, initialCategory),
  );
  const [description, setDescription] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const groupId = mode === "live" ? activeGroupId : state.group.id;
  const reporter = state.members.find((member) => member.id === state.currentUserId);
  const categories = PLACE_DATA_REPORT_CATEGORIES.filter(
    (value) => value !== "missing_in_osm" || canReportMissingInOsm(place),
  );

  const title = compact ? "Komplettera platsinformation" : "Rapportera felaktig information";
  const typed = description.trim().length;
  const descriptionReady = typed >= MIN_DESCRIPTION;
  // Kravet syns innan knappen kan kännas trasig; räknaren först nära gränsen.
  const descriptionHint =
    typed > 0 && !descriptionReady
      ? `Minst ${MIN_DESCRIPTION} tecken`
      : description.length > MAX_DESCRIPTION - 100
        ? `${description.length}/${MAX_DESCRIPTION}`
        : null;

  function reset() {
    setCategory(defaultCategory(place, initialCategory));
    setDescription("");
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!groupId || !reporter) {
      toast.error("Rapporten kunde inte kopplas till gruppen.");
      return;
    }

    setSaving(true);
    try {
      const result =
        mode === "live"
          ? await createGroupPlaceDataReport(groupId, place.id, { category, description })
          : createLocalPlaceDataReport(
              groupId,
              place,
              reporter,
              { category, description },
              exampleMode ? "session" : "local",
            );
      window.dispatchEvent(new Event("matrundan:place-data-reports-changed"));
      toast.success(
        result.created
          ? "Tack! Vi tittar på uppgiften."
          : "Du har redan rapporterat det här för stället.",
      );
      setOpen(false);
      reset();
    } catch (error) {
      // Tekniska fel visas inte rått; texten säger vad användaren kan göra.
      console.error("[Matrundan] kunde inte skicka platsrapport", error);
      toast.error("Rapporten kunde inte skickas just nu. Försök igen om en stund.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (!nextOpen) reset();
      }}
    >
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size={compact ? "sm" : "default"}
          className={
            compact
              ? "min-h-11 shrink-0 rounded-full px-2.5 text-primary hover:text-primary"
              : "min-h-11 w-full justify-start whitespace-normal px-3 text-left text-muted-foreground"
          }
          disabled={disabled}
        >
          {compact ? (
            <Plus className="h-4 w-4 shrink-0" />
          ) : (
            <CircleAlert className="h-4 w-4 shrink-0" />
          )}
          {triggerLabel ?? (compact ? "Komplettera" : "Rapportera felaktig information")}
        </Button>
      </DialogTrigger>
      {/* Samma skal som Ändra: fast rubrik och knappar, fälten scrollar och
          höjden följer den synliga ytan även med tangentbordet uppe. */}
      <DialogContent
        aria-describedby="place-data-report-description"
        className="flex max-h-[calc(100dvh-1rem)] w-[calc(100vw-1rem)] flex-col gap-0 overflow-hidden p-0 rounded-3xl sm:max-w-lg sm:rounded-3xl"
      >
        <DialogHeader className="shrink-0 border-b border-border/60 px-5 pb-3 pr-12 pt-5 text-left">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription id="place-data-report-description">
            Berätta vad som inte stämmer om {place.name}.
          </DialogDescription>
        </DialogHeader>

        <form className="flex min-h-0 flex-1 flex-col" onSubmit={submit}>
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
            <div className="space-y-1.5">
              <Label htmlFor="place-data-report-category">Vad gäller det?</Label>
              <select
                id="place-data-report-category"
                value={category}
                onChange={(event) => setCategory(event.target.value as PlaceDataReportCategory)}
                className="flex min-h-11 w-full cursor-pointer rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                {categories.map((value) => (
                  <option key={value} value={value}>
                    {PLACE_DATA_REPORT_CATEGORY_LABEL[value]}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="place-data-report-description-input">Vad har du sett?</Label>
              <Textarea
                id="place-data-report-description-input"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                minLength={MIN_DESCRIPTION}
                maxLength={MAX_DESCRIPTION}
                required
                rows={4}
                aria-describedby="place-data-report-description-help"
                className="min-h-24 resize-y"
                placeholder={placeholderForCategory(category)}
              />
              <div
                id="place-data-report-description-help"
                className="flex items-start justify-between gap-3 text-xs leading-relaxed text-muted-foreground"
              >
                <p>
                  Beskriv det du själv har sett, eller länka till ställets egen sida. Kopiera inte
                  från andra karttjänster.
                </p>
                {descriptionHint ? <span className="shrink-0">{descriptionHint}</span> : null}
              </div>
            </div>
          </div>

          <div className="shrink-0 space-y-3 border-t border-border/60 px-5 py-3">
            <p className="text-xs leading-relaxed text-muted-foreground">
              Den som rättar platsuppgifterna ser bara ställe och typ av fel – inte vem du är,
              gruppen eller det du skriver.
            </p>
            <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setOpen(false)}
                disabled={saving}
              >
                Avbryt
              </Button>
              <Button type="submit" disabled={saving || submitting || !descriptionReady}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Skicka rapport
              </Button>
            </DialogFooter>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
