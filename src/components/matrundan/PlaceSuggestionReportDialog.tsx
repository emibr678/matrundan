import * as React from "react";
import { ArrowLeft, ChevronRight, CircleAlert, EyeOff, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogBody,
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
  createGroupPlaceSuggestionReport,
  createLocalPlaceSuggestionReport,
  PLACE_DATA_REPORT_CATEGORY_LABEL,
  PLACE_SUGGESTION_REPORT_CATEGORIES,
  type PlaceDataReportCategory,
  type ReportablePlaceSuggestion,
} from "@/lib/matrundan/place-data-reports";
import { useSession } from "@/lib/matrundan/session";
import { useStore } from "@/lib/matrundan/store";

interface PlaceSuggestionReportDialogProps {
  suggestion: ReportablePlaceSuggestion;
  canHide?: boolean;
  alreadyHidden?: boolean;
  disabled?: boolean;
  triggerLabel?: string;
  onHide?: () => Promise<void>;
  onHidden?: () => void;
  onReported?: () => void;
}

type DialogStep = "choices" | "report";

const DEFAULT_TRIGGER_LABEL = "Har stället stängt eller är något fel?";

function shouldSuggestHide(category: PlaceDataReportCategory): boolean {
  return category === "closed_or_replaced" || category === "duplicate";
}

export function PlaceSuggestionReportDialog({
  suggestion,
  canHide = false,
  alreadyHidden = false,
  disabled = false,
  triggerLabel = DEFAULT_TRIGGER_LABEL,
  onHide,
  onHidden,
  onReported,
}: PlaceSuggestionReportDialogProps) {
  const { mode, activeGroupId, exampleMode } = useSession();
  const { state, submitting } = useStore();
  const formId = React.useId();
  const canChooseHide = canHide && !alreadyHidden && Boolean(onHide);
  const showDefaultTriggerDescription = triggerLabel === DEFAULT_TRIGGER_LABEL;
  const initialStep: DialogStep = canChooseHide ? "choices" : "report";
  const [open, setOpen] = React.useState(false);
  const [step, setStep] = React.useState<DialogStep>(initialStep);
  const titleRef = React.useRef<HTMLHeadingElement>(null);
  const shownStep = React.useRef(step);
  // Båda stegen ligger i samma ruta. Ett nytt steg får fokus på sin rubrik (Issue #578).
  React.useEffect(() => {
    if (shownStep.current === step) return;
    shownStep.current = step;
    titleRef.current?.focus({ preventScroll: true });
  }, [step]);
  const [category, setCategory] = React.useState<PlaceDataReportCategory>("closed_or_replaced");
  const [description, setDescription] = React.useState("");
  const [hideAlso, setHideAlso] = React.useState(canChooseHide);
  const [saving, setSaving] = React.useState(false);
  const groupId = mode === "live" ? activeGroupId : state.group.id;
  const reporter = state.members.find((member) => member.id === state.currentUserId);
  const categories = PLACE_SUGGESTION_REPORT_CATEGORIES.filter(
    (value) => value !== "wrong_website" || Boolean(suggestion.website),
  );

  function reset() {
    setStep(canChooseHide ? "choices" : "report");
    setCategory("closed_or_replaced");
    setDescription("");
    setHideAlso(canChooseHide);
  }

  function changeCategory(value: PlaceDataReportCategory) {
    setCategory(value);
    if (canChooseHide) setHideAlso(shouldSuggestHide(value));
  }

  async function hideOnly() {
    if (!onHide || saving) return;
    setSaving(true);
    try {
      await onHide();
      setOpen(false);
      reset();
      onHidden?.();
      toast.success(`${suggestion.name} döljs från gruppens sökningar.`);
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Kunde inte dölja träffen från gruppens sökningar.",
      );
    } finally {
      setSaving(false);
    }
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
          ? await createGroupPlaceSuggestionReport(groupId, suggestion, { category, description })
          : createLocalPlaceSuggestionReport(
              groupId,
              suggestion,
              reporter,
              { category, description },
              exampleMode ? "session" : "local",
            );

      let hidden = alreadyHidden;
      let hideFailed = false;
      if (hideAlso && !alreadyHidden && onHide) {
        try {
          await onHide();
          hidden = true;
        } catch {
          hideFailed = true;
        }
      }

      window.dispatchEvent(new Event("matrundan:place-data-reports-changed"));
      onReported?.();
      setOpen(false);
      reset();

      if (hideFailed) {
        toast.warning("Rapporten är skickad, men träffen kunde inte döljas.");
      } else if (!result.created) {
        toast.info(
          hidden
            ? "Du har redan en öppen rapport av den här typen. Träffen är dold för gruppen."
            : "Du har redan en öppen rapport av den här typen.",
        );
      } else {
        toast.success(
          hidden
            ? "Tack! Rapporten går till Matrundans platsunderhåll. Träffen är dold för gruppen."
            : "Tack! Rapporten går till Matrundans platsunderhåll. Träffen visas fortfarande i sökningen.",
        );
      }
      if (hidden && !alreadyHidden && !hideFailed) onHidden?.();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Kunde inte skicka rapporten.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (nextOpen) setStep(canChooseHide ? "choices" : "report");
        else reset();
      }}
    >
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          className="h-auto min-h-11 w-full justify-start whitespace-normal px-3 py-2 text-left text-muted-foreground"
          disabled={disabled}
        >
          <CircleAlert className="h-4 w-4 shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium">{triggerLabel}</span>
            {showDefaultTriggerDescription ? (
              <span className="mt-0.5 block text-xs font-normal leading-relaxed text-muted-foreground/90">
                {canChooseHide
                  ? "Rapportera till Matrundans platsunderhåll eller dölj träffen för gruppen."
                  : "Rapportera till Matrundans platsunderhåll."}
              </span>
            ) : null}
          </span>
        </Button>
      </DialogTrigger>

      <DialogContent
        closeButtonDisabled={saving}
        aria-describedby={
          step === "choices" ? `${formId}-choices-description` : `${formId}-report-description`
        }
      >
        {step === "choices" ? (
          <>
            <DialogHeader>
              <DialogTitle ref={titleRef}>Har stället stängt eller är något fel?</DialogTitle>
              <DialogDescription id={`${formId}-choices-description`}>
                Välj vad du vill göra med uppgifterna om {suggestion.name}.
              </DialogDescription>
            </DialogHeader>

            <DialogBody key="choices" className="space-y-2">
              <Button
                type="button"
                variant="outline"
                className="h-auto min-h-16 w-full justify-start whitespace-normal p-3 text-left"
                disabled={saving || submitting}
                onClick={() => setStep("report")}
              >
                <CircleAlert className="h-5 w-5 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">Rapportera felaktiga uppgifter</span>
                  <span className="mt-1 block text-xs font-normal leading-relaxed text-muted-foreground">
                    Rapporten går till Matrundans platsunderhåll. Inget publiceras automatiskt till
                    OpenStreetMap.
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
              </Button>

              {canChooseHide ? (
                <Button
                  type="button"
                  variant="outline"
                  className="h-auto min-h-16 w-full justify-start whitespace-normal p-3 text-left"
                  disabled={saving || submitting}
                  onClick={() => void hideOnly()}
                >
                  {saving ? (
                    <Loader2 className="h-5 w-5 shrink-0 animate-spin" />
                  ) : (
                    <EyeOff className="h-5 w-5 shrink-0" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">Dölj från gruppens sökningar</span>
                    <span className="mt-1 block text-xs font-normal leading-relaxed text-muted-foreground">
                      Bara den här gruppen påverkas. Träffen kan återställas i gruppinställningarna.
                    </span>
                  </span>
                </Button>
              ) : null}
            </DialogBody>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle ref={titleRef}>Rapportera felaktiga uppgifter</DialogTitle>
              <DialogDescription id={`${formId}-report-description`}>
                Matrundans platsunderhåll får veta vilket ställe och vilken uppgift det gäller. Din
                beskrivning stannar i gruppen. Om felet finns i kartinformationen kan en anonym
                anteckning skickas till OpenStreetMap. Gruppens namn, ditt namn och privata
                uppgifter följer aldrig med.
              </DialogDescription>
            </DialogHeader>

            <form className="flex min-h-0 flex-1 flex-col" onSubmit={submit}>
              <DialogBody key="report" className="space-y-4">
                <div className="rounded-xl border border-border/70 bg-muted/20 p-3">
                  <div className="break-words text-sm font-medium">{suggestion.name}</div>
                  <div className="mt-0.5 break-words text-xs text-muted-foreground">
                    {[suggestion.address, suggestion.area, suggestion.city]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor={`${formId}-category`}>Vad verkar vara fel?</Label>
                  <select
                    id={`${formId}-category`}
                    value={category}
                    onChange={(event) =>
                      changeCategory(event.target.value as PlaceDataReportCategory)
                    }
                    className="flex min-h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  >
                    {categories.map((value) => (
                      <option key={value} value={value}>
                        {PLACE_DATA_REPORT_CATEGORY_LABEL[value]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor={`${formId}-description-input`}>Vad har du sett?</Label>
                  <Textarea
                    id={`${formId}-description-input`}
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                    minLength={10}
                    maxLength={1000}
                    required
                    rows={5}
                    className="min-h-28 resize-y"
                    placeholder="Exempel: Skylten visar att restaurangen har stängt permanent och en ny verksamhet finns på adressen."
                  />
                  <div className="flex items-start justify-between gap-3 text-[11px] leading-relaxed text-muted-foreground">
                    <p>
                      Beskriv vad du själv har sett eller hänvisa till verksamhetens officiella
                      information. Kopiera inte från andra karttjänster.
                    </p>
                    <span className="shrink-0">{description.length}/1000</span>
                  </div>
                </div>

                {canChooseHide ? (
                  <div className="rounded-xl border border-border/70 bg-muted/20 p-3">
                    <label className="flex cursor-pointer items-start gap-3">
                      <Checkbox
                        checked={hideAlso}
                        onCheckedChange={(checked) => setHideAlso(checked === true)}
                        disabled={saving}
                        aria-label="Dölj även träffen för gruppen"
                      />
                      <span className="text-sm">
                        Dölj även träffen för gruppen tills det är utrett
                        <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">
                          Bara den här gruppen påverkas. Träffen kan återställas i
                          gruppinställningarna.
                        </span>
                      </span>
                    </label>
                  </div>
                ) : alreadyHidden ? (
                  <p className="rounded-xl bg-muted/40 p-3 text-xs text-muted-foreground">
                    Träffen är redan dold för den här gruppen. Rapporten ändrar inte andra gruppers
                    sökningar.
                  </p>
                ) : null}
              </DialogBody>

              <DialogFooter>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => (canChooseHide ? setStep("choices") : setOpen(false))}
                  disabled={saving}
                >
                  {canChooseHide ? <ArrowLeft className="h-4 w-4" /> : null}
                  {canChooseHide ? "Tillbaka" : "Avbryt"}
                </Button>
                <Button
                  type="submit"
                  disabled={saving || submitting || description.trim().length < 10}
                >
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  Skicka rapport
                </Button>
              </DialogFooter>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
